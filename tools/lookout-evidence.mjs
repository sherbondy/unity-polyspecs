import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';

// Each callback stores the sphere index and both readings. The high bit
// denotes visibility. A survey then reads every sphere via the public API.
export function lookoutReadings(offsets={}){
    let previous=Array(13).fill(0),changes=0;
    const samples=[];
    function frame(current,name){
        for(let i=0;i<current.length;i++)if(previous[i]!==current[i]){
            samples.push(i,previous[i],current[i]);
            changes++;
        }
        if(name)offsets[name]=samples.length+1;
        samples.push(changes,...current);
        previous=current.slice();
    }
    frame(previous);
    const front=[...Array(11).fill(128),0,0];
    frame(front,'view');frame(front);frame(front);
    const bands=[128,128,129,129,129,130,130,130,130,130,3,3,1];
    frame(bands,'bands');
    samples.push(4,2,3,4,12,2,10,11,2,10,11,2,3,4);
    frame(bands);
    const moved=bands.slice();
    moved[2]=3;
    frame(moved);frame(moved);
    frame(moved.map(x=>x&127),'pan');
    samples.push(3,3,4,12);
    frame([1,1,3,2,2,2,2,2,3,3,3,3,0],'anchor');
    const far=[128,129,130,129,130,130,130,130,130,130,130,2,0];
    frame(far,'wide');
    previous.fill(0,8);
    frame(far);
    previous[0]=previous.pop();
    frame(previous);
    const perspective=previous.slice();
    perspective[1]=2;
    frame(perspective);
    assert.equal(changes,56);
    return samples;
}

const lookout=componentEvidence({
    name:'Lookout',id:'lookout',test:'MarkerVisibility',count:380,checks:368,tolerance:0,localBuild:true,
    clientDir:'AddressLab',testsDir:'AddressTests',
    assets:['Runtime/PolySpecs.AddressLab.asmdef','PlayMode/PolySpecs.AddressTests.asmdef'],
    assetDirs:['AddressLab','AddressTests'],
    validate(reference,simulator,proof){
        assert.equal(proof.unity,'6000.7.1f1');
        const readings=lookoutReadings();
        assert.deepEqual(reference,readings);
        assert.deepEqual(simulator,readings);
    }
});
export const verifyLookout=lookout.verify;
export function captureLookout(lines,proof,folder){
    const doc=JSON.parse(readFileSync(join(folder,'../scene.json')));
    assert.equal(doc.cullingGroups,true);
    assert.equal(doc.renderHooks,true);
    lookout.capture(lines,proof,folder);
}
