// The package sample stays in the developer's own Unity installation.
// Hashes pin the exact version, scene, script and managed assembly.
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const input=JSON.parse(readFileSync('Validation/input-recorder.json','utf8'));
function pin(folder,id,proof){
    const root=join(folder,'../../..'),assets=join(root,'Assets/Recorder');
    const mtime=statSync(join(root,'Builds',id+'.values')).mtimeMs;
    const sources={};
    for(const name of readdirSync(assets).sort()){
        const file=join(assets,name);
        if(!statSync(file).isFile())continue;
        assert(statSync(file).mtimeMs<=mtime,'Sample changed since the Unity run');
        sources[name]=createHash('sha256').update(readFileSync(file)).digest('hex');
    }
    assert.deepEqual(sources,input.files);
    proof.inputRecorder={...input,files:sources};
}
function checkSource(proof){
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(input.package,'com.unity.inputsystem');
    assert.equal(input.version,'6.7.0');
    assert.equal(input.folder,'Samples~/InputRecorder');
    assert.equal(Object.keys(input.files).length,12);
    for(const file of ['InputRecorder.cs','InputRecorderSample.unity','Unity.InputSystem.Recorder.asmdef'])
        assert.match(input.files[file],/^[a-f0-9]{64}$/);
    assert.deepEqual(proof.inputRecorder,input);
    assert(proof.usage.reached>0&&proof.usage.entered>0);
}
const shared={
    localBuild:true,testsDir:'EventTests',
    assets:['Runtime/PolySpecs.EventLab.asmdef','PlayMode/PolySpecs.EventTests.asmdef'],
    assetDirs:['EventLab','EventTests']
};
// Each row follows an InputSystem.Update. Capture, event count, byte
// count, replay, cursor, A, R and P are observed by the outside client.
const buttons=[
    [1,0,0,0,0,0,1,0],
    [1,2,60,0,0,0,0,0],
    [1,4,120,0,0,1,0,0],
    [1,5,140,0,0,1,0,0],
    [1,7,200,0,0,0,0,0],
    [0,8,220,0,0,0,1,0],
    [0,8,220,0,0,0,0,0],
    [0,8,220,1,0,0,0,1],
    [0,8,220,1,2,0,0,0],
    [0,8,220,1,4,1,0,0],
    [0,8,220,1,5,1,0,0],
    [0,8,220,1,7,0,0,0],
    [0,8,220,0,0,0,0,0],
    [0,8,220,0,0,0,0,0]
];
const recorder=componentEvidence({
    ...shared,name:'Recorder',id:'recorder',test:'OriginalScene',clientDir:null,
    checks:11,count:112,tolerance:0,
    validate(a,b,proof){
        checkSource(proof);
        assert.deepEqual(a,buttons.flat());
        assert.deepEqual(b,buttons.flat());
    }
});
// Playback uses a separate scene with a custom recorder configuration.
// Keep checkpoints independent of the captured buffers. A change to the
// same position in both traces must fail the test too.
const playback=componentEvidence({
    ...shared,name:'Playback',id:'playback',test:'RecordAndReplay',clientDir:'EventLab',
    checks:119,count:130,tolerance:1e-6,
    validate(a,b,proof){
        checkSource(proof);
        const expected=[
            3,1,1,1,1,1,1,0,4,5,140,5,2,1,2,3,2,6,0,11,206,1,
            .4,-.502989233,.25,130,3,1,0,8,336,384,384,16,28,49,
            20,40,1,52,.25,54,20,40,0,52,0,54,438,430,
            40,52,54,40,52,54,40,52,54,40,52,54,
            0,1,1,0,120,1,0,.75,18,21,20,5,5,
            0,.5,0,.25,1,.875,18,1,0,0,5,4,3,4,1,40,1,1,1,0,0,3,1,4,2,2,937,
            0.375,0.8,-0.4,0.875,20,0.5,24,55356,57137,2,1,1,1,240,0.75,-0.1875,-0.5,312,216,1,0.25,0.125,-0.5,-1.125,0.625,1,0.5,0.25
        ];
        for(const values of [a,b]){
            assert.equal(values.length,expected.length);
            expected.forEach((value,i)=>{
                if(Number.isInteger(value))assert.equal(values[i],value,'measurement '+i);
                else assert(Math.abs(values[i]-value)<=1e-6,'measurement '+i);
            });
        }
    }
});
export const verifyRecorder=recorder.verify;
export const verifyPlayback=playback.verify;
export function captureInput(lines,proof,folder){
    assert(['recorder','playback'].includes(proof.label));
    pin(folder,proof.label,proof);
    const client=proof.label==='recorder'?recorder:playback;
    client.capture(lines,proof,folder);
}
