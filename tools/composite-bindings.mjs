import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Check every gamepad input and both outputs. Each of the sixteen chords
// occurs once before the final release, and only one binding changes gain.
export const {verify:verifyCompositeBindings,capture:captureCompositeBindings}=componentEvidence({
    name:'CompositeBindings',id:'compositebindings',test:'DriveControls',count:153,checks:134,tolerance:0,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const data of [reference,actual]){
            const states=new Set();
            for(let i=0;i<=16;i++){
                const start=i*9;
                const [mask,left,right,x,y,rx,ry,phase,rphase]=data.slice(start,start+9);
                assert.equal(mask,i===16?0:i^(i>>1));
                assert.equal(left,mask&1?mask&4?1:.75:0);
                assert.equal(right,mask&2?mask&8 ? .625:1:0);
                const active=(mask&11)!==0;
                const high=Math.max(left,right),low=Math.min(left,right);
                const power=high*(mask&4?2:1)-(mask&8 ? .5:0);
                const selected=active?low+2+(right>left?1:0)+(left<=right?2:0)+4*high:0;
                assert.equal(phase,active?2:1);
                assert.equal(phase,rphase);
                assert.equal(x,power*(i<8?1.5:.75));
                assert.equal(rx,power===0?0:-2*power);
                assert.equal(y,selected);
                assert.equal(ry,selected);
                states.add(mask);
            }
            assert.equal(states.size,16);
        }
    }
});
