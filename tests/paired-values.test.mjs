import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {probeSources,pairedValues,pace,paceLines} from '../tools/paired-values.mjs';

const probes=JSON.parse(readFileSync('Validation/Players/probes.json'));
const root='Validation';

test('staged C# recorders, source-checked Lens traces and Player flags agree in every paired lab',()=>{
    const generated=JSON.parse(execFileSync('python3',['-B','-c',`
import json, runpy
m=runpy.run_path('tools/stage-player.py')
src=m['probe_source']
print(json.dumps({n:{'trace':src(n,n+'Trace.js').decode(),
                    'capture':src(n,n+'Capture.cs').decode(),
                    'script':m['input_bytes'](n,'Editor',n+'Export.cs').decode()} for n in m['PROBES']}))
`],{maxBuffer:8*1024*1024}));
    assert.deepEqual(Object.keys(generated),Object.keys(probes));
    for(const [name,p] of Object.entries(probes)){
        const {trace,capture}=probeSources(root,name,p.sections);
        const script=generated[name].script;
        assert.deepEqual(generated[name],{trace,capture,script},name);
        const template=readFileSync(root+'/Players/'+name+'/Editor/'+name+'Export.cs','utf8');
        if(!p.recordClock)assert.equal(script,template);
        else{
            assert.equal(template.split('// @RecordClock@').length,2);
            assert(!script.includes('@RecordClock@')&&script.includes('Playback.js'));
            assert.equal(script.includes('display.bin'),!!p.recordDisplay);
        }
        const gate='POLYSPECS_'+name.toUpperCase()+'_PLAYER';
        assert(script.includes('"'+gate+'"')&&capture.includes('#if '+gate+' '),name);
        assert(capture.includes('GetComponent<'+name+'Trial>'),name);
        assert(!/@[a-z]+@/i.test(trace+capture),name);
        assert.throws(()=>probeSources(root,name,p.sections+1),/section count/);
    }
});

test('all probes wait for the 60-frame checkpoint, send ordered bytes once and leave late scores intact',()=>{
    for(const [name,p] of Object.entries(probes)){
        const log=[],buttons=[];
        const {trace}=probeSources(root,name,p.sections);
        let time=0;
        const stamps=Array.from({length:30},(_,i)=>(i+1)/p.hz);
        const replay=p.recordClock?trace.replace('const timestamps=null;','const timestamps='+JSON.stringify(stamps)+';'):trace;
        const tick=vm.runInNewContext(replay+'\npolyExtension.beforeTick',{
            getRealTimeNanos:()=>time+=25000000,print:msg=>log.push(msg),Base64:{encode:b=>Buffer.from(b).toString('base64')}
        });
        const total=209,t={count:total,checks:1,stage:p.sections,age:2,firing:true,
            complete:false,sections:[total],samples:Array.from({length:total},(_,i)=>i/4)};
        const modes=[];
        const scene={adapter:{},call:(...args)=>modes.push(JSON.stringify(args)),find:()=>({scripts:[t]}),apiUsage:{emit:()=>log.push('coverage')},
            legacy:{setKeys:keys=>buttons.push(Array.from(keys))}};
        if(p.replay==='Markers'){
            scene.adapter={environment:{images:{open:()=>({read(){},close(){}})}}};
        }
        for(let frame=1;frame<=64;frame++){
            if(frame===30)t.complete=true;
            const expected=p.recordClock&&frame<=stamps.length?stamps[frame-1]-(stamps[frame-2]||0):1/p.hz;
            assert.equal(tick(scene).frameDelta,expected);
        }
        assert.deepEqual(modes,p.recordClock?[JSON.stringify(['Time','set_captureFramerate',null,[p.hz]])]:[]);
        assert.deepEqual(log,[],name);
        tick(scene);
        assert.equal(log[0],'coverage');
        if(p.timing)assert.equal(log.splice(1,1)[0],'[PolySpecs] '+name+' intervals 0 '+JSON.stringify(Array(29).fill(25000)));
        const chunks=log.slice(2,-1).map((l,i)=>{
            const [key,data,index,value]=l.split(' ').slice(1);
            assert.deepEqual([key,data,Number(index)],[name,'data',i*384]);
            return Buffer.from(value,'base64');
        });
        const payload=Buffer.concat(chunks);
        assert.equal(payload.length,4*total);
        t.samples.forEach((v,i)=>assert.equal(payload.readFloatLE(4*i),v));
        const length=log.length;
        for(let i=0;i<12;i++)tick(scene);
        assert.equal(log.length,length);
        assert.equal(buttons.length,p.controls?65:0);
    }
});

test('a failed or incomplete client never produces a measurement block',()=>{
    const {trace}=probeSources(root,'Waterline',probes.Waterline.sections);
    const tick=vm.runInNewContext(trace+'\npolyExtension.beforeTick',{print:assert.fail});
    for(let i=0;i<900;i++)tick({find:()=>null});
    assert.throws(()=>tick({find:()=>null}),/interrupted/);
    assert.throws(()=>pairedValues({title:'Ghost',stages:[['empty',0]],checks:1,methods:1,
        sources:['Runtime/Ghost.cs'],accept:()=>true}));
});

// The Player and Lens have separate transports. A correct marker alone cannot pass.
test('completion is independent of byte comparison, stage ordering and signed source',t=>{
    const title='Flare',n=probes[title].sections;
    const stages=Array.from({length:n},(_,i)=>['group '+i,24]);
    const {capture,verify,inspect}=pairedValues({title,stages,checks:2,methods:1,
        sources:['Players/Flare/Runtime/FlareTrial.cs'],accept:(a,b)=>a===b});
    const home=mkdtempSync(join(tmpdir(),'paired-'));
    t.after(()=>rmSync(home,{recursive:true,force:true}));
    const expected=24*n;
    const marker='Flare | 2 checks, '+expected+' measurements PASS';
    const bounds=stages.map((_,i)=>(i+1)*24),header=8+4*n;
    const data=Buffer.alloc(header+4*expected);
    data.writeUInt32LE(n);data.writeUInt32LE(2,4);
    bounds.forEach((v,i)=>data.writeUInt32LE(v,8+4*i));
    for(let i=0;i<expected;i++)data.writeFloatLE(i+.25,header+4*i);
    const lines=raw=>{
        const r=['Flare stages '+JSON.stringify(bounds)];
        for(let start=0;start<4*expected;start+=384){
            const payload=raw.subarray(header+start,header+start+384).toString('base64');
            r.push('Flare data '+start+' '+payload);
        }
        return [...r,marker];
    };
    const record=()=>({label:'flare',usage:{entered:1},runner:'Lens Studio Simulator',mode:'Standalone',
        unity:'6000.7.1f1',packageId:'dev.polyspecs.tests.flare',signatureVerified:true,packageBytes:1,
        warnings:0,warningCount:0,errors:0,checkpoints:['60 frames | mock',marker]});
    mkdirSync(join(home,'Project/Assets'),{recursive:true});
    writeFileSync(join(home,'flare.values'),data);
    writeFileSync(join(home,'capture.log'),'Flare measurements 2 '+expected+' True');
    const bridge=join(home,'Project/Assets/Bridge.js');
    writeFileSync(bridge,'');
    assert.throws(()=>capture(lines(data),record(),home),/signed trace/);
    writeFileSync(bridge,probeSources(root,title,n).trace);
    const ok=record();
    capture(lines(data),ok,home);
    // A script can use its own project name in Debug.Log. Only consume
    // observer records, including malformed, duplicate and failed ones.
    const chatty=record();
    capture(['Flare frames',...lines(data),'Flare 7'],chatty,home);
    assert.deepEqual(chatty,ok);
    for(const invalid of ['Flare stages []','Flare intervals 0 [0]','Flare data !','Flare | FAIL',marker]){
        assert.throws(()=>capture([invalid,...lines(data)],record(),home));
        assert.throws(()=>capture([...lines(data),invalid],record(),home));
    }
    assert(verify(ok).every(s=>s.missed===0&&s.equal===24));
    const validated=pairedValues({title,stages,checks:2,methods:2,calls:3,
        sources:['Players/Flare/Runtime/FlareTrial.cs'],accept:(a,b)=>a===b});
    const coverage=structuredClone(ok);
    const bitmap=(...bytes)=>Buffer.from(bytes).toString('base64');
    coverage.usage={slots:5,methods:6,bits:bitmap(0x35,0x04),reached:3,entered:2};
    validated.verify(coverage);
    const rejects=(fields,message)=>assert.throws(
        ()=>validated.verify({...coverage,usage:{...coverage.usage,...fields}}),message);
    rejects({bits:bitmap(0x35,0x84)},/padding/);
    rejects({bits:bitmap(0x35)},/length/);
    rejects({reached:4},/declaration count/);
    rejects({entered:3},/entries differ/);
    rejects({reached:2,bits:bitmap(0x34,0x04)},/reached 2 declarations/);
    rejects({entered:1,bits:bitmap(0x35,0)},/entered 1 methods/);
    const strictOptions={title,stages,checks:2,methods:2,calls:3,completeExcept:['Widget::B','Widget::D'],
        sources:['Players/Flare/Runtime/FlareTrial.cs'],accept:(a,b)=>a===b};
    const strict=pairedValues(strictOptions);
    const exact={...record(),packageSha256:'c'.repeat(64),usage:{...coverage.usage,
        id:'a'.repeat(64),entered:6,bits:bitmap(0xf5,7)}};
    const map={sha256:exact.packageSha256,apiUsageId:exact.usage.id,methods:6,
        apiUsageSlots:['Widget::A','Widget::B','Widget::C','Widget::D','Widget::E']};
    const report=join(home,'report.json');
    writeFileSync(report,JSON.stringify(map));
    strict.capture(lines(data),exact,home);
    assert.deepEqual(exact.flare.unreached,[[1,'Widget::B'],[3,'Widget::D']]);
    strict.verify(exact);
    assert.throws(()=>strict.verify({...exact,usage:{...exact.usage,entered:5,bits:bitmap(0xf5,3)}}),/every emitted/);
    assert.throws(()=>strict.verify({...exact,usage:{...exact.usage,bits:bitmap(0xf3,7)}}),/declaration gaps/);
    assert.throws(()=>pairedValues({...strictOptions,completeExcept:['X::Y','X::Y']}),/Repeated coverage/);
    writeFileSync(report,JSON.stringify({...map,apiUsageId:'b'.repeat(64)}));
    assert.throws(()=>strict.capture(lines(data),structuredClone(exact),home),/Different declaration map/);
    writeFileSync(report,JSON.stringify({...map,apiUsageSlots:map.apiUsageSlots.slice().reverse().map(x=>x.replace('B','F'))}));
    assert.throws(()=>strict.capture(lines(data),structuredClone(exact),home),/Unexpected untouched/);
    const reordered=lines(data);
    [reordered[1],reordered[2]]=[reordered[2],reordered[1]];
    assert.throws(()=>capture(reordered,record(),home),/expected next byte/);
    const incorrect=Buffer.from(data);
    incorrect.writeFloatLE(2,header+4*27);
    const mismatch=record();
    assert.throws(()=>capture(lines(incorrect),mismatch,home),/group 1 at index 3/);
    const diff=inspect(mismatch);
    assert.deepEqual(diff[1].first,{offset:3,player:27.25,lens:2});
    assert.equal(diff.reduce((sum,d)=>sum+d.missed,0),1);
    assert.throws(()=>verify(mismatch),/out of range/);
    assert.throws(()=>inspect({...mismatch,signatureVerified:false}));
    assert.throws(()=>inspect({...mismatch,warningCount:1}));
    const altered=structuredClone(mismatch);
    altered.flare.summary[1].missed=0;
    assert.throws(()=>inspect(altered));
    assert.throws(()=>inspect({...mismatch,flare:ok.flare,checkpoints:[]}));
    assert.throws(()=>inspect({...mismatch,flare:{...mismatch.flare,lens:ok.flare.lens}}));
    const duplicate=record();
    duplicate.checkpoints.push(marker);
    assert.throws(()=>capture(lines(data),duplicate,home));
    const copy=structuredClone(ok);
    copy.flare.source.splice(0,1);
    assert.throws(()=>verify(copy));
    ok.flare.summary[0].count-=1;
    assert.throws(()=>verify(ok));
});

test('frame times use the complete interval sequence including the slowest frame',()=>{
    const values=Array.from({length:150},(_,i)=>i===0?250000:i<14?40000:20000);
    const expected={frames:150,micros:3490000,fps:150e6/3490000,p95:40,worst:250,late:14};
    const bounds=[150,150];
    const rows=[0,48,96,144].map(i=>'Drive intervals '+i+' '+JSON.stringify(values.slice(i,i+48)));
    const copy=rows.concat('Drive stages [24]');
    assert.deepEqual(paceLines(copy,'Drive',bounds),{intervals:values,summary:expected});
    assert.deepEqual(copy,['Drive stages [24]']);
    assert.throws(()=>paceLines(rows.slice(1),'Drive',bounds),/batch/);
    assert.throws(()=>paceLines([rows[0],...rows],'Drive',bounds),/batch/);
    assert.throws(()=>paceLines(rows.slice(0,3),'Drive',bounds),/Incomplete/);
    for(const invalid of [0,-1,NaN,Infinity,2.3,'5',2**32]){
        const changed=values.slice();changed[12]=invalid;
        assert.throws(()=>pace(changed,bounds),/Invalid/);
    }
    assert.throws(()=>pace(values,[150,999]));
});

test('the measured interval ends when gameplay completes, independent of the fixed step and trace reporting',()=>{
    const name='Crosswire';
    const {trace}=probeSources(root,name,probes[name].sections);
    const log=[];
    let clock=0;
    const tick=vm.runInNewContext(trace+'\npolyExtension.beforeTick',{
        getRealTimeNanos:()=>clock,print:s=>log.push(s.slice(12)),
        Base64:{encode:bytes=>Buffer.from(bytes).toString('base64')}
    });
    const trial={count:1,checks:1,stage:probes[name].sections,sections:[1],samples:[1]};
    const scene={find:()=>({scripts:[trial]}),apiUsage:{emit:()=>{}},legacy:{setKeys(){}}};
    for(let n=0;n<150;n++){
        assert.equal(tick(scene).frameDelta,1/60);
        clock+=n===16?200000000:25000000;
    }
    trial.complete=true;
    tick(scene);
    const result=paceLines(log,name,[150,150]);
    assert.equal(result.summary.micros,3925000);
    assert.equal(result.summary.late,1);
    assert.equal(result.summary.p95,25);
    assert.equal(result.summary.worst,200);
    assert.equal(log.shift(),'Crosswire stages [1]');
});

test('image replay waits for both reference assets and polls their native handles',()=>{
    const text=probeSources(root,'Marquee',probes.Marquee.sections).trace;
    const run=()=>vm.runInNewContext(text+'\npolyExtension.beforeTick');
    const t={sections:[],stage:0};
    const scene={find:()=>({scripts:[t]}),adapter:{}};
    assert.throws(()=>run()(scene),/Missing Lens image provider/);
    const calls=[];
    const images={open({ref:{m_Name:name}}){
        calls.push('open '+name);
        if(name==='missing')return null;
        return {read(){calls.push('read '+name)},close(){calls.push('close '+name)}};
    }};
    scene.adapter.environment={images};
    const tick=run();
    const open=m_Name=>images.open({ref:{m_Name}});
    tick(scene);
    assert.equal(open('missing'),null);
    const left=open('Copper');
    t.stage=2;
    tick(scene);
    assert.equal(t.ready,undefined);
    assert.equal(left.read().position.x,-10/32);
    const right=open('Jade');
    assert.equal(right.read(),null);
    t.stage=7;
    tick(scene);
    assert.equal(t.ready,true);
    assert.equal(left.read(),null);
    assert.equal(right.read().position.y,.25);
    left.close();
    right.close();
    assert.deepEqual(calls,['open missing','open Copper','read Copper','open Jade','read Jade',
        'read Copper','read Jade','close Copper','close Jade']);
});
