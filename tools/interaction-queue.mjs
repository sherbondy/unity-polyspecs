import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

// Sixteen actions share three controls. Inspect the transfer of ownership and
// both timeout stages independently of the pairwise numerical comparison.
export const {verify:verifyInteractionQueue,capture:captureInteractionQueue}=componentEvidence({
    name:'InteractionQueue',id:'interactionqueue',test:'ExerciseTimers',count:5184,checks:47,tolerance:.00001,
    localBuild:true,clientDir:'BridgeChecks/Runtime',testsDir:'BridgeChecks/PlayMode',
    validate(reference,actual){
        for(const data of [reference,actual]){
            const row=i=>data.slice(i*144,i*144+144);
            function phases(i){return [0,8,16,24,32].map(k=>row(i)[k]);}
            assert.deepEqual(phases(2),[1,1,1,1,1]);
            assert.deepEqual(phases(3),[2,2,2,1,2]);
            assert.deepEqual(phases(4),[1,1,1,1,1]);
            assert.deepEqual(phases(8),[2,2,2,2,2]);
            assert.deepEqual(phases(9),[2,3,2,2,2]);
            assert.deepEqual(phases(10),[3,3,3,1,3]);
            assert.deepEqual(phases(14),[1,1,1,1,1]);
            assert.equal(row(7)[43],2);
            assert.equal(row(8)[43],3);
            assert(row(7)[7]>.32&&row(7)[7]<.33);
            assert(row(8)[39]>.64&&row(8)[39]<.65);
            assert.equal(row(10)[7],1);
            assert.deepEqual(row(35).slice(40,45),[24,16,21,3,4]);
            assert.deepEqual(row(35).slice(93,96),[23,21,16]);
            // Only the first pair completes the multi-tap. The next pair
            // exceeds its final tap window. A slow tap can still complete.
            assert.equal(row(14)[72],1);
            assert.equal(row(32)[72],0);
            assert.equal(row(32)[80],1);
            for(const i of [8,25]){
                assert.equal(row(i)[87],0);
                assert.equal(row(i+1)[87],1);
                assert.equal(row(i+1)[90],1);
                // The .7 binding is pressed before the .8 control.
                assert.equal(row(i+1)[96],0);
            }
            assert.deepEqual(row(10).slice(96,100),[1,1,1,0]);
            assert.deepEqual(row(11).slice(96,100),[0,0,0,1]);
            // Sweep north, east, then north. The four toolkit sweep
            // policies have different reentry rules. A tap can win the
            // same stick on a quick press or yield to the sector.
            const sectors=i=>[100,108,116,124,132].map(k=>row(i)[k]);
            assert.deepEqual(sectors(3),[3,3,3,3,2]);
            assert.deepEqual(sectors(6),[3,1,1,1,1]);
            assert.deepEqual(sectors(8),[3,3,1,3,3]);
            assert.deepEqual(sectors(17),[1,1,1,3,3]);
            assert.equal(row(5)[136],1);
            assert.equal(row(24)[136],1);
            assert.deepEqual(row(35).slice(140),[20,18,28,58]);
            for(let i=0;i<36;i++){
                const sample=row(i);
                for(const k of [100,108,116,124,132]){
                    assert([1,2,3].includes(sample[k]));
                    assert(Math.hypot(sample[k+1],sample[k+2])<=1.000001);
                    for(let ix=3;ix<=7;ix++)assert([0,1].includes(sample[k+ix]));
                }
                for(const k of [0,8,16,24,32,45,53,61,69,77,85]){
                    assert([1,2,3].includes(sample[k]));
                    assert(sample[k+7]>=0&&sample[k+7]<=1);
                    for(let ix=2;ix<7;ix++)assert([0,1].includes(sample[k+ix]));
                }
            }
        }
    }
});
