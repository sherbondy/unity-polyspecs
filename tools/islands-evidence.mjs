import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

export const {verify:verifyIslands,capture:captureIslands}=componentEvidence({
    name:'Islands',id:'islands',probe:'PhysicsWorlds',label:'physicsworlds',test:'IndependentPhysicsScenes',count:258,checks:66,tolerance:.00001,
    validate(expected){
        // The Rigidbody pose changes in Run. Publication moves the Transform.
        assert.deepEqual([24,27,30,33,36,39].map(i=>expected[i]),[0,0,1/32,0,1/32,1/32]);
        for(let i=0;i<18;i++){
            const k=42+i*12;
            assert.equal(expected[k],(2+i)/32);
            assert.equal(expected[k+3],-(1+Math.floor(i/3))/32);
            assert.equal(expected[k+7],Math.floor((i+1)/2)/32);
            assert(Math.abs(expected[k+9]-expected[k]+.5)<1e-5);
        }
    }
});
