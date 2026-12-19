import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const crossing=[160,90,30,60,2,1,1];
const echo=[128,96,24,48,2,1,1];
const waiting=[0,0,1,0,1];
const options=[1,1,0,0,0,1];  // wait, skip, skip control, layout, legacy source control and source
const expected=[
    ...crossing,1,0,...echo,1,1,2,48000,             // both assets and the stereo track
    ...crossing,0,0,0,0,3,0,0,...waiting,1,2,0,...options,   // material target, before Prepare
    ...crossing,0,0,0,0,3,0,0,1,1,1,1,1,1.25,2,0,1,1,1,0,0,1, // controls after Prepare
    160,90,13,30,Math.fround(13/30),14,30,1.5,       // two independent cursors
    .625,3,48000,2,64,.375,                         // camera and sound settings
    ...echo,1,1,0,1,0,0,0,...waiting,1.5,2,0,...options,  // new clip routed to an AudioSource
    2,1                                             // two prepare callbacks and one end
];

const native='Reel native material, independent seek, camera plane and muted track PASS';
const reel=componentEvidence({
    name:'Reel',id:'reel',test:'ChangeClips',count:120,checks:54,tolerance:0,localBuild:true,
    clientDir:'FilmLab',testsDir:'FilmTests',
    assets:['Runtime/PolySpecs.FilmLab.asmdef','PlayMode/PolySpecs.FilmTests.asmdef'],
    assetDirs:['FilmLab','FilmTests'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        assert(proof.nativeBytes>0);
        assert.equal(proof.checkpoints.filter(c=>c===native).length,1);
        for(const values of [reference,simulator])assert.deepEqual(values,expected);
    }
});
export const verifyReel=reel.verify;
export const captureReel=reel.capture;
