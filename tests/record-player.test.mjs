import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,realpathSync,readFileSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {comparisons} from '../tools/probe-comparisons.mjs';
import {checkRecordedClock,checkRecordedDisplay,checkProfile,measurements,playerFolder,playerFlags,recordPlayer} from '../tools/record-player.mjs';

const profiles=JSON.parse(readFileSync(new URL('../Validation/Players/probes.json',import.meta.url)));
const hash=b=>createHash('sha256').update(b).digest('hex');
test('Desktop preflight checks per-stage limits, including valid files captured with a different layout',async()=>{
    for(const name of Object.keys(profiles)){
        const key=name.toLowerCase();
        // Every probe has an independent desktop control, including the
        // comparisons whose Lens result is still different.
        const open=comparisons.open.some(entry=>entry.id===key);
        const dir=open?'observations':'simulator';
        const raw=JSON.parse(readFileSync(new URL('../Validation/'+dir+'/'+key+'.json',import.meta.url)));
        assert.equal(raw.label,key);
        assert.equal(raw.status==='different',open,key);
        const bytes=Buffer.from(raw[key].desktop,'base64');
        assert.equal(hash(bytes),raw[key].desktopSha256,key);
        await checkProfile(name,bytes);
        const changed=Buffer.from(bytes);
        changed.writeUInt32LE(bytes.readUInt32LE(4)+1,4);
        await assert.rejects(checkProfile(name,changed),/check count/);
        changed.writeUInt32LE(bytes.readUInt32LE(4),4);
        changed.writeUInt32LE(bytes.readUInt32LE(8)+1,8);
        await assert.rejects(checkProfile(name,changed),/section 0 end/);
        await assert.rejects(checkProfile(name,bytes.subarray(4)),/byte count/);
    }
    await assert.rejects(checkProfile('../other',Buffer.alloc(0)),/Unknown player/);
});

function series(n){
    const b=Buffer.alloc(8+n*8);
    b.writeUInt32LE(n);b.writeUInt32LE(11,4);
    for(let i=0;i<n;i++){
        b.writeUInt32LE(i+1,8+i*4);
        b.writeFloatLE(i+.125,8+(n+i)*4);
    }
    return b;
}

test('every player uses muted output and a complete independent capture',()=>{
    for(const [name,{sections}] of Object.entries(profiles)){
        const flags=playerFlags(name);
        assert(flags.includes('-noaudio')&&!flags.includes('-nographics'));
        const log=name+' measurements 11 '+sections+' True ';
        const bytes=series(sections);
        assert.equal(measurements(name,bytes,log),name+' | 11 checks, '+sections+' measurements PASS');
        for(const text of [log+'\nException:',log+'\n'+log,log.replace('True','False'),log.replace('11 ','1 ')]){
            assert.throws(()=>measurements(name,bytes,text));
        }
        for(const bad of [bytes.subarray(2),Buffer.concat([bytes,Buffer.alloc(4)]),bytes.subarray(0,-1)])
            assert.throws(()=>measurements(name,bad,log));
        bytes.writeFloatLE(Infinity,bytes.length-4);
        assert.throws(()=>measurements(name,bytes,log),/Non-finite/);
        bytes.writeUInt32LE(0,8);
        assert.throws(()=>measurements(name,bytes,log),/Missing data/);
    }
    assert.equal(playerFlags('Alloy')[0],'-batchmode');
    assert.equal(playerFlags('Ridgeline')[0],'-batchmode');
    assert.equal(playerFlags('Overlook')[0],'-polyOverlookReference');
    assert.deepEqual(playerFlags('Printshop').slice(1,5),['-screen-width','640','-screen-height','360']);
    for(const name of ['..','__proto__','constructor','Alloy/'])assert.throws(()=>playerFlags(name));
});

test('a verified run stays inside its lab and cannot replace an earlier recording',t=>{
    const home=realpathSync(mkdtempSync(join(tmpdir(),'lab-')));
    t.after(()=>rmSync(home,{force:true,recursive:true}));
    const name='Printshop',n=profiles[name].sections;
    const base=join(home,'.work/Unity67',name,'Builds');
    const client=join(base,name+'-'+'c'.repeat(32)),pointer=join(base,'latest-printshop.txt');
    mkdirSync(client,{recursive:true});
    const put=(file,x)=>writeFileSync(join(client,file),x);
    const id=client+'/report.json';
    const report={unity:'6000.7.1f1',mode:'Standalone',accepted:true,signatureVerified:true,playerTarget:'StandaloneOSX',
        packageId:'dev.polyspecs.tests.printshop',sha256:hash('abc'),packageBytes:3};
    writeFileSync(pointer,client);
    put('PolySpecs.spk','abc');
    put('printshop.values',series(n));
    put('capture.log','Printshop measurements 11 '+n+' True');
    for(const wrong of [{sha256:hash('xyz')},{packageId:'dev.polyspecs.tests.alloy'},
        {mode:'Live'},{signatureVerified:false},{packageBytes:9}]){
        writeFileSync(id,JSON.stringify({...report,...wrong}));
        assert.throws(()=>playerFolder(home,name));
    }
    writeFileSync(id,JSON.stringify(report));
    const result=recordPlayer(home,name);
    assert.equal(result.desktopSha256,hash(series(n)));
    assert.equal(result.directory,client);
    assert.throws(()=>recordPlayer(home,name,true),/Existing recording|Use macOS/);
    writeFileSync(pointer,client+'/../new');
    assert.throws(()=>playerFolder(home,name));
    const other=join(base,name+'-'+'a'.repeat(32));
    symlinkSync(client,other);
    writeFileSync(pointer,other);
    assert.throws(()=>playerFolder(home,name),/symbolic link/);
});

test('a mobile managed build cannot silently switch to desktop player assemblies',t=>{
    const home=realpathSync(mkdtempSync(join(tmpdir(),'player-target-')));
    t.after(()=>rmSync(home,{force:true,recursive:true}));
    const mobile=Object.keys(profiles).filter(k=>profiles[k].scriptTarget==='Android');
    assert(mobile.length);
    for(const name of mobile){
        const id=name.toLowerCase(),project=profiles[name].project;
        const base=join(home,'.work/Unity67',project||name,'Builds');
        const folder=join(base,name+'-'+'e'.repeat(32));
        mkdirSync(folder,{recursive:true});
        writeFileSync(join(base,'latest-'+id+'.txt'),folder);
        writeFileSync(join(folder,'PolySpecs.spk'),'signed');
        const report={unity:'6000.7.1f1',mode:'Standalone',accepted:true,signatureVerified:true,
            packageId:'dev.polyspecs.tests.'+id,sha256:hash('signed'),packageBytes:6};
        for(const target of ['StandaloneOSX','iOS',null,'Android']){
            writeFileSync(join(folder,'report.json'),JSON.stringify({...report,playerTarget:target}));
            if(target==='Android')assert.equal(playerFolder(home,name,!!project),folder);
            else assert.throws(()=>playerFolder(home,name,!!project),/Wrong Unity player assemblies/);
        }
    }
});

test('timed exports replay only monotonic timestamps captured by the same reference player',()=>{
    const template='function example(){\n    const timestamps=null;\n}';
    const playback=values=>template.replace('=null;','='+values+';');
    const bytes=Buffer.alloc(24);
    bytes.writeDoubleLE(.037,0);bytes.writeDoubleLE(.037,8);bytes.writeDoubleLE(.053,16);
    const valid=playback('[0.037,0.037,5.3E-2]');
    assert.deepEqual(checkRecordedClock(template,valid,bytes),[.037,.037,.053]);
    for(const text of ['[]','[0.037]','[0.037,0.037,0.054]','[0.037,0.03,0.053]',
                        '[0.037,0.037,1e99]','[0.037,0.037,0.053];foo()','[0.037,0.037,0.053,9]'])
        assert.throws(()=>checkRecordedClock(template,playback(text),bytes));
    assert.throws(()=>checkRecordedClock(template,valid+'// extra',bytes));
    assert.throws(()=>checkRecordedClock(template+template,valid,bytes));
    assert.throws(()=>checkRecordedClock(template,valid,bytes.subarray(0,23)));
});
test('logical viewports follow the measured display even when batch mode ignores the requested window',()=>{
    const record=Buffer.alloc(12);
    record.writeInt32LE(1024);
    record.writeInt32LE(768,4);
    const scene={viewportWidth:1024,aspect:1.33333337};
    checkRecordedDisplay(record,scene);
    record.writeFloatLE(254.75,8);
    assert.throws(()=>checkRecordedDisplay(record,scene),/density/);
    scene.viewportDpi=254.75;
    checkRecordedDisplay(record,scene);
    assert.throws(()=>checkRecordedDisplay(record,{...scene,aspect:1}),/aspect/);
    assert.throws(()=>checkRecordedDisplay(record,{...scene,viewportWidth:1280}),/width/);
    assert.throws(()=>checkRecordedDisplay(record.subarray(0,8),scene),/record/);
    for(const dpi of [NaN,-.1,Infinity]){
        record.writeFloatLE(dpi,8);
        assert.throws(()=>checkRecordedDisplay(record,scene),/Invalid/);
    }
});

import {readReferenceInputs,verifyReferenceInputs} from '../tools/reference-clock.mjs';
test('the replay binds the exact signed trace, reference clock and logical display',t=>{
    const folder=realpathSync(mkdtempSync(join(tmpdir(),'clocked-reference-')));
    t.after(()=>rmSync(folder,{recursive:true,force:true}));
    const path=(...parts)=>join(folder,...parts);
    mkdirSync(path('Project','Assets'),{recursive:true});
    const template='function clock(){\n    const timestamps=null;\n}';
    const playback=template.replace('=null;','=[0,5.25E-2];');
    const script=path('Project','Assets','Bridge.js');
    const frames=Buffer.alloc(16);frames.writeDoubleLE(.0525,8);
    const display=Buffer.alloc(12);
    display.writeInt32LE(960);display.writeInt32LE(540,4);display.writeFloatLE(120,8);
    writeFileSync(path('frames.bin'),frames);writeFileSync(path('display.bin'),display);
    writeFileSync(path('scene.json'),JSON.stringify({viewportWidth:960,aspect:16/9,viewportDpi:120}));
    writeFileSync(path('Playback.js'),playback);
    writeFileSync(script,template);
    assert.throws(()=>readReferenceInputs(folder,template,true),/clock/);
    writeFileSync(script,playback);
    const data=readReferenceInputs(folder,template,true);
    verifyReferenceInputs(template,data,true);
    assert.throws(()=>verifyReferenceInputs(template,data,false));
    assert.throws(()=>verifyReferenceInputs(template,{...data,timestamps:'[0,0.0525]'},true),/inputs/);
    assert.throws(()=>verifyReferenceInputs(template,{...data,display:{...data.display,dpi:110}},true),/inputs/);
    assert.throws(()=>verifyReferenceInputs(template,{...data,timestamps:'[1,0]'},true),/elapsed/);
    writeFileSync(path('frames.bin'),Buffer.alloc(16));
    assert.throws(()=>readReferenceInputs(folder,template,true),/time changed/);
});
