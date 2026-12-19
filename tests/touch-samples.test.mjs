import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {verifyContact,verifyDigitizer} from '../tools/touch-samples.mjs';

function replay(name,verify,maxError=0){
    const proof=JSON.parse(readFileSync('Validation/simulator/'+name+'.json'));
    assert(verify(proof)<=maxError);
    const reject=change=>{
        const copy=structuredClone(proof);
        change(copy);
        assert.throws(()=>verify(copy));
    };
    reject(p=>p.signatureVerified=false);
    reject(p=>p.warningCount++);
    reject(p=>p.comparison.count--);
    reject(p=>p.usage.entered=0);
    reject(p=>p.usage.reached=0);
    reject(p=>p.checkpoints=p.checkpoints.filter(s=>!s.includes('measurements PASS')));
    reject(p=>p.comparison.simulator=p.comparison.simulator.slice(4));
    reject(p=>delete p.comparison.sources[Object.keys(p.comparison.sources)[0]]);
    return reject;
}

// Also mutate matching pairs. A shared recording error can produce identical
// numbers in Play Mode and Simulator while violating the client contract.
function setSample(proof,index,value,sides=['reference','simulator']){
    for(const side of sides){
        const data=Buffer.from(proof.comparison[side],'base64');
        data.writeFloatLE(value,4*index);
        proof.comparison[side]=data.toString('base64');
    }
}

test('Touch Samples checks the source, all return paths, drawn pixels and five update windows',()=>{
    const reject=replay('contact',verifyContact,1e-5);
    reject(p=>p.origin='0'.repeat(64));
    reject(p=>p.stroke.changed=0);
    reject(p=>p.stroke.onPath=p.stroke.changed+1);
    reject(p=>p.stroke.onPath=Math.floor(.9*p.stroke.changed));
    reject(p=>p.cadence.splice(2,1));
    reject(p=>p.cadence.reverse());
    reject(p=>p.cadence[0].intervals=59);
    reject(p=>p.cadence[2].ms=0);
    reject(p=>p.cadence[3].p95=0);
    reject(p=>p.cadence[4].p95=Infinity);
    for(let i=0;i<39;i++)reject(p=>setSample(p,i,0));
});

test('Digitizer checks event snapshots, replayed state and all three finger callbacks',()=>{
    const reject=replay('digitizer',verifyDigitizer);
    for(const i of [0,9,29,39,67,96,157,185,197,225,253,284,344,345,346])
        reject(p=>setSample(p,i,0));
    // A matching packet size alone does not validate coordinates or buttons.
    for(const pair of [[1,97],[9,105],[158,285],[166,293]]){
        reject(p=>pair.forEach(i=>setSample(p,i,-1)));
    }
    for(let i=0;i<347;i++)reject(p=>setSample(p,i,NaN,['simulator']));
    reject(p=>setSample(p,23,123,['reference']));
});
