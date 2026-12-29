import {readFileSync,realpathSync,mkdtempSync,writeFileSync,readdirSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySamples} from '../tools/player-measures.mjs';
import {verifyStation,stationInputs,stationCallbacks} from '../tools/station-measures.mjs';

test('live XR exports require all six generated replay scripts to be absent',t=>{
    const lab=mkdtempSync(join(realpathSync(tmpdir()),'ps-stations-'));
    t.after(()=>rmSync(lab,{recursive:true,force:true}));
    const folder=join(lab,'Inputs'),list=()=>readdirSync(folder).sort();
    stationInputs(lab,'--prepare');
    const prepared=list();
    assert.equal(prepared.length,7);
    assert.throws(()=>stationInputs(lab,'--live'),/Replay installed/);
    assert.deepEqual(list(),prepared);
    stationInputs(lab,'--clear-inputs');
    stationInputs(lab,'--live');
    assert.deepEqual(list(),['Stations.txt']);
    assert.equal(readFileSync(join(folder,'Stations.txt'),'utf8'),'01 02 03 04 08 09\n');
    const trace=join(folder,'Station09.js');
    symlinkSync('missing-input',trace);
    assert.throws(()=>stationInputs(lab,'--live'),/Unrelated file/);
    rmSync(trace);
    writeFileSync(trace,'private capture');
    for(const mode of ['--prepare','--clear-inputs','--live']){
        assert.throws(()=>stationInputs(lab,mode),/Unrelated file/);
        assert.deepEqual(list(),['Station09.js','Stations.txt']);
        assert.equal(readFileSync(trace,'utf8'),'private capture');
    }
});

const read=name=>JSON.parse(readFileSync('Validation/simulator/'+name+'.json','utf8'));
function refuse(proof,verify,edits){
    for(const edit of edits){
        const item=structuredClone(proof);
        edit(item,item.comparison);
        assert.throws(()=>verify(item),String(edit));
    }
}

test('XRI selects on a Unity player and in a signed Lens with identical inputs',()=>{
    const r=read('xr-selection');
    const {checks,count,peak}=verifySamples(r);
    assert.deepEqual([checks,count],[193,1427]);
    assert(peak<=.00005);
    function alter(c,name,i,value){
        const bytes=Buffer.from(c[name],'base64');
        bytes.writeFloatLE(value,i*4);
        c[name]=bytes.toString('base64');
    }
    refuse(r,verifySamples,[
        p=>p.signatureVerified=false,p=>p.methods--,p=>p.usage.entered=0,p=>p.packageId='dev.polyspecs.tests.deformation',
        (_,q)=>q.count--,(_,q)=>q.sources={},(_,q)=>q.reference=q.reference.slice(4),
        (_,q)=>q.player='Editor',(_,q)=>alter(q,'reference',1018,Infinity),(_,q)=>alter(q,'simulator',1381,2),
        (_,q)=>{for(const k of ['reference','simulator'])alter(q,k,1268,1)},
        (_,q)=>{for(const k of ['reference','simulator'])alter(q,k,1334,.26)},
        (_,q)=>{for(const k of ['reference','simulator'])alter(q,k,1399,1)},
        (_,q)=>{for(const k of ['reference','simulator'])alter(q,k,1422,1)},
        (_,q)=>alter(q,'simulator',1412,1e-6)
    ]);
});

test('XR station callback verification rejects stripped or misdirected movement',()=>{
    const type='XR.Interaction.Toolkit.Samples.StarterAssets.DynamicMoveProvider';
    const key=type+'.ComputeDesiredMove',scene={types:{[type]:{}},symbols:[key]};
    assert.throws(()=>stationCallbacks(scene,'02'),/Missing station callback .*ComputeDesiredMove/);
    scene.types[type].$ComputeDesiredMove=0;
    scene.symbols[0]='Wrong.Method';
    assert.throws(()=>stationCallbacks(scene,'02'),/Unexpected implementation .*ComputeDesiredMove/);
});

test('Station movement follows both virtual slots in ContinuousMoveProvider.Update',()=>{
    const type='XR.Interaction.Toolkit.Samples.StarterAssets.DynamicMoveProvider';
    const base='XR.Interaction.Toolkit.Locomotion.Movement.ContinuousMoveProvider';
    const grab='XR.Interaction.Toolkit.Transformers.XRGeneralGrabTransformer';
    const exit='XR.Content.Animation.AnimationEventActionFinished';
    const symbol=type+'.ComputeDesiredMove';
    const scene={
        symbols:[base+'.Update',symbol,base+'.MoveRig'],
        nodes:[{active:true,scripts:[{type,enabled:true}]}],
        types:{[type]:{Update:0,$provider:{}},$bases:{[type]:[base]},$dispatch:[{[type]:1},{[type]:2}]}
    };
    for(const [owner,members] of [[grab,['get_registrationMode','OnLink','Process','OnGrab','OnGrabCountChanged']],[exit,['OnStateExit']]]){
        scene.types[owner]={};
        for(const member of members)scene.types[owner]['$'+member]=scene.symbols.push(owner+'.'+member)-1;
    }
    const lines=scene.symbols.map(()=>'function(R,a){return a[1]},');
    lines[0]='function(R,a){r1=R.run(R.method(0,r2),[r2,r1]);R.run(R.method(1,r2),[r2,r1]);},';
    const inspect=(s=scene,l=lines)=>stationCallbacks(s,'02',l.join('\n'));
    assert.equal(inspect()[symbol],1);
    for(const breakLink of [
        s=>delete s.types[type].Update,s=>s.types[type].Update=1,
        s=>s.nodes[0].scripts[0].enabled=false,s=>s.types.$bases[type]=[],
        s=>delete s.types.$dispatch[0][type],
        s=>s.types.$dispatch.reverse(),s=>s.types.$dispatch[1][type]=1,
        s=>s.symbols[1]=base+'.ComputeDesiredMove',s=>s.symbols[2]=type+'.MoveRig',
        (_,l)=>l[0]=l[0].replace('r1=R.run','R.run'),
        (_,l)=>l[0]=l[0].replace('0,r2','0,r7'),(_,l)=>l[1]='',(_,l)=>l.pop()
    ]){
        const copy=structuredClone(scene),program=lines.slice();
        copy.types[type].$ComputeDesiredMove=1;
        breakLink(copy,program);
        assert.throws(()=>inspect(copy,program));
    }
});

const sessions=[
    ['01',12,v=>v[2][4]=0],
    ['02',16,v=>v[2][4]=v[1][4]],
    ['03',9,v=>v[3][4]=1],
    ['04',10,v=>v[8][4]=v[3][4]],
    ['08',8,v=>v[5][4][1]=2],
    ['09',10,v=>v[5][4]=1]
];
for(const [id,n,wrongOutcome] of sessions){
    test('XR Examples '+id+' verifies every step, input source and time interval',()=>{
        const r=read('station'+id);
        const q=verifyStation(r);
        assert.equal(q.checks,n);
        if(id==='01')refuse(r,verifyStation,[
            (_,c)=>c.checks[0][4][0]=[],(_,c)=>c.checks[0][4][1]=[2],
            (_,c)=>c.checks[0][4][2]=[2],(_,c)=>c.checks[0][4][3]=[],
            (_,c)=>c.checks[3][4][1]=[2],(_,c)=>c.checks[4][4][3]=[1],
            (_,c)=>c.checks[8][4][2]=[],(_,c)=>c.checks[8][4][3]=[2],
            (_,c)=>c.checks[11][4][2]=1,(_,c)=>c.checks[11][4][0]=[],
            (_,c)=>c.checks[4][2]--
        ]);
        if(id==='03')refuse(r,verifyStation,[
            (_,c)=>c.checks[1][4]=0,(_,c)=>c.checks[4][4]=2,(_,c)=>c.checks[8][4]=1
        ]);
        assert(q.frames>=60&&q.fps>0&&q.p95Ms>0);
        refuse(r,verifyStation,[
            p=>p.packageId='dev.polyspecs.stations.s00',p=>p.unity='6000.2.1f1',p=>p.warningCount++,
            p=>p.signatureVerified=false,p=>p.nativeBytes=0,p=>p.usage.reached=0,
            p=>p.checkpoints=p.checkpoints.filter(s=>!s.endsWith(' PASS')),
            (_,c)=>c.sources={},(_,c)=>c.rate=60,(_,c)=>c.microseconds.length=59,
            (_,c)=>c.microseconds[1]=0,(_,c)=>c.microseconds[0]=Infinity,(_,c)=>c.microseconds[20]=.41,
            (_,c)=>c.input=[],(_,c)=>c.input[0][1]=3,(_,c)=>c.input.splice(1,0,c.input[0]),
            (_,c)=>c.input[0][6]=NaN,(_,c)=>c.input[0][2]=1e6,(_,c)=>c.input[1][5]=4,
            (_,c)=>delete c.callbacks,(_,c)=>delete c.callbacks[Object.keys(c.callbacks)[0]],
            (_,c)=>c.callbacks[Object.keys(c.callbacks)[0]]=-1,
            (p,c)=>c.callbacks[Object.keys(c.callbacks)[0]]=p.methods,
            (_,c)=>c.callbacks[Object.keys(c.callbacks)[1]]=Object.values(c.callbacks)[0],
            (_,c)=>c.checks.pop(),(_,c)=>c.checks[0][0]='00',(_,c)=>c.checks[1][1]=1,
            (_,c)=>c.checks[1][2]=-1,(_,c)=>c.checks[1][2]=c.microseconds.length,
            (_,c)=>c.checks[2][3]=c.checks[0][3],(_,c)=>wrongOutcome(c.checks)
        ]);
    });
}
