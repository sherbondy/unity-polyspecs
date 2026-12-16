import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {verifyLayout} from '../tools/layout-evidence.mjs';
import {polyScene} from '../tools/runtime.mjs';

test('explicit layout interfaces and runtime groups match every Unity measurement, including row 65,535',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/layoutgroups.json'));
    assert.equal(verifyLayout(proof),0);
    for(const k of [5,9,11,58,446,465]){
        const copy=structuredClone(proof);
        const bytes=Buffer.from(copy.comparison.simulator,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(k*4)+1,k*4);
        copy.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verifyLayout(copy),/measurement/);
    }
    const truncated=structuredClone(proof);
    truncated.comparison.reference=truncated.comparison.reference.slice(4);
    assert.throws(()=>verifyLayout(truncated));
});

test('wall-clock replay accepts repeated readings, keeps game time fixed and fails on a missed frame',()=>{
    const wall=Array.from({length:60},(_,i)=>72.06+Math.floor(i/2)*.067);
    const source=readFileSync('Validation/Interop/ProjectTrace.js','utf8')
        .replace('[]/*UnityWall*/',JSON.stringify(wall));
    const replay=()=>runInNewContext(source+';polyExtension.beforeTick',{
        print:()=>{},Base64:{encode:x=>Buffer.from(x).toString('base64')}
    });
    const s=polyScene({v:1,nodes:[]},[],{}),next=replay();
    for(let i=0;i<19;i++){
        const {frameDelta}=next(s);
        s.tick(frameDelta);
        assert.equal(s.time.realtimeSinceStartup,wall[i]);
        assert(Math.abs(s.time.time-(i+1)/60)<1e-8);
    }
    s.tick(.1);
    assert.throws(()=>next(s),/Wall clock diverged/);
});
