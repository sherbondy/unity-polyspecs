import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const expected=[
    160,90,60,30,2,1,1,160,90,0,1,2,   // first URL and render target
    45,1.5,                             // frame and playback time after seeking
    128,96,48,24,2,1,1,128,96,1,1,4,   // replacement URL and API texture
    2,48000,.25,                        // stereo with a muted direct track
    2,1,1,                              // prepare, loop, seek callbacks
    160,90,60,30,2,1,1,160,90,0,1,4,   // StreamingAssets
    160,90,60,30,2,1,1,160,90,0,1,4,   // cached file URI
    4,1,2                               // direct non-looping Play seeks on StreamingAssets
];
const native='Projector native render target and muted API texture PASS';
const projector=componentEvidence({
    name:'Projector',id:'projector',test:'PlayUrls',count:59,checks:28,tolerance:0,localBuild:true,
    clientDir:'FilmLab',testsDir:'FilmTests',
    assets:['Runtime/PolySpecs.FilmLab.asmdef','PlayMode/PolySpecs.FilmTests.asmdef'],
    assetDirs:['FilmLab','FilmTests'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert.equal(proof.checkpoints.filter(c=>c===native).length,1);
        assert.equal(proof.checkpoints.filter(c=>c==='Projector native StreamingAssets and cache PASS').length,1);
        assert.equal(proof.checkpoints.filter(c=>c==='Projector native 160x144 fitted color and border pixels PASS').length,1);
        for(const values of [reference,simulator])assert.deepEqual(values,expected);
    }
});
export const verifyProjector=projector.verify;
export const captureProjector=projector.capture;
