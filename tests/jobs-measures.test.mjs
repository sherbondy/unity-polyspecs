import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyJobs} from '../tools/jobs-measures.mjs';
import {readClock} from '../tools/jobs-setup.mjs';
import {assetName} from '../tools/jobs-sources.mjs';

function receipt(label){
    return JSON.parse(readFileSync('Validation/simulator/'+label+'.json','utf8'));
}
function changed(patch){
    const proof=receipt('seek3');
    patch(proof);
    assert.throws(()=>verifyJobs(proof));
}
function floats(proof,side,mutate){
    const b=Buffer.from(proof.comparison[side],'base64');
    mutate(b);
    proof.comparison[side]=b.toString('base64');
}
test('Jobs101 covers all four implementations, including updating target positions in view',()=>{
    const ids=new Set();
    for(let i=1;i<=4;i++){
        const proof=receipt('seek'+i);
        const seen=[];
        const run=verifyJobs(proof,({frame,actors,inputs,output})=>{
            seen.push(frame);
            for(const a of actors)assert.equal(a.length,56);
            if(i>1){
                for(const q of inputs)assert.equal(q.length,56);
                for(const c of output)assert.equal(c.length,20);
            }else{
                assert.equal(inputs,undefined);
                assert.equal(output,undefined);
            }
        });
        ids.add(proof.packageSha256);
        assert.deepEqual(seen,[1,2,3,30,60,90,120,150,180]);
        assert.equal(run.points,i===1?504:4608);
        assert.equal(run.changed,56);
        assert.equal(run.choices,i===1?0:3600);
        assert.equal(run.frames,180);
        assert(run.fps>0&&run.p95Microseconds<=run.peakMicroseconds);
    }
    assert.equal(ids.size,4);
});
test('Motion receipts require distinct clocks, a matching workload and the original driver',()=>{
    changed(p=>p.signatureVerified=false);
    changed(p=>p.label='seek1');
    changed(p=>p.usage.entered=p.methods+1);
    changed(p=>p.usage.reached=0);
    changed(p=>p.comparison.sources['jobs101.json']='absent');
    changed(p=>delete p.comparison.sources['Interop/SeekTrace.js']);
    changed(p=>p.comparison.simulator=p.comparison.reference);
    changed(p=>p.comparison.reference=p.comparison.reference.slice(0,-4));
    changed(p=>floats(p,'simulator',b=>b.writeFloatLE(.01,8)));
    changed(p=>floats(p,'reference',b=>b.writeFloatLE(55,0)));
    changed(p=>floats(p,'simulator',b=>b.writeFloatLE(NaN,24)));
    changed(p=>floats(p,'simulator',b=>b.writeFloatLE(b.readFloatLE(16)+.01,16)));
    changed(p=>floats(p,'simulator',b=>b.writeFloatLE(b.readFloatLE(b.length-4)+.1,b.length-4)));
});
test('Even mutually matching queries have to choose an actual nearest point',()=>{
    for(const source of ['out of range','farther target']){
        const proof=receipt('seek4');
        for(const key of ['simulator','reference'])floats(proof,key,b=>{
            const point=off=>[0,4,8].map(i=>b.readFloatLE(i+off));
            const start=12+56*12,query=point(start),chosen=start+56*12;
            const candidates=Array.from({length:36},(_,i)=>point(start+12*(20+i)));
            const distance=t=>Math.hypot(...t.map((x,i)=>x-query[i]));
            const wrong=source==='out of range'?[1e4,0,0]:candidates.sort((x,y)=>distance(y)-distance(x))[0];
            wrong.forEach((v,i)=>b.writeFloatLE(v,chosen+4*i));
        });
        assert.throws(()=>verifyJobs(proof),source==='out of range'?/outside the target array/:/select a nearest target/);
    }
});
test('Streams retain every phase count, stamp and field in the Unity player comparison',()=>{
    const proof=receipt('stream'),q=proof.comparison;
    assert.deepEqual(verifyJobs(proof),{phases:30,checks:2185,values:5171});
    q.phases.at(-1)[1]--;
    assert.throws(()=>verifyJobs(proof));
    q.phases.at(-1)[1]++;
    floats(proof,'simulator',b=>b.writeFloatLE(b.readFloatLE(b.length-4)+1,b.length-4));
    assert.throws(()=>verifyJobs(proof),/Appended difference/);
});
test('The import recipe accepts only the pinned Unity source folders and file types',()=>{
    const manifest=JSON.parse(readFileSync('Validation/jobs101.json','utf8'));
    assert.equal(manifest.repository,'Unity-Technologies/EntityComponentSystemSamples');
    assert.equal(manifest.ref,'5f77d4d2ac20d9367506e2ec49bd5618cd21756c');
    assert.equal(new Set(Object.keys(manifest.files).map(assetName)).size,41);
    const root='Dots101/Jobs101/Assets/TargetsAndSeekers/';
    for(const x of ['Step 1/../Scene.unity','Step 5/Example.cs','Common/Test.dll','Step 1/Import.cs.rsp','/Library/Script.cs']){
        assert.throws(()=>assetName(root+x));
    }
});

test('The independent replay header contains only stage and frame step',()=>{
    const stride=(2+3*132)*4;
    const b=Buffer.alloc(16+stride*180);
    [2,20,36,180].forEach((v,i)=>b.writeInt32LE(v,4*i));
    for(let i=0;i<180;i++){
        b.writeInt32LE(i+1,16+stride*i);
        b.writeFloatLE(1/30,20+stride*i);
        b.writeFloatLE(8.1125,24+stride*i);
    }
    const dt=Math.fround(1/30);
    const header='const polySeek='+JSON.stringify({stage:2,first:dt,delta:dt})+';\n';
    assert.equal(readClock(b,2),header);
    b.writeFloatLE(-382,24);
    assert.equal(readClock(b,2),header);
    assert.throws(()=>readClock(b,1));
    assert.throws(()=>readClock(b.subarray(0,b.length-4),2));
    b.writeFloatLE(.033,20+stride*159);
    assert.throws(()=>readClock(b,2));
});
