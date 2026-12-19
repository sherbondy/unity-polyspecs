import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyLifeline} from '../tools/lifeline-evidence.mjs';
import {verifyLookout} from '../tools/lookout-evidence.mjs';
import {verifyLandfall} from '../tools/landfall-evidence.mjs';

for(const [name,verify,topic,extra] of [
    ['landfall',verifyLandfall,'activation, root ownership and nine scene round trips',[
        q=>q.levels.local.push('port/Unused'),q=>q.levels.setup='other',q=>q.levels.version='4.0.0']],
    ['lifeline',verifyLifeline,'named and nested coroutines, resets, cancellation and timeouts',[]],
    ['lookout',verifyLookout,'visibility, distances and the 56 callback transitions',[]]
]){
    test(name+' has matching Unity and signed Simulator traces for '+topic,()=>{
        const proof=JSON.parse(readFileSync('Validation/simulator/'+name+'.json'));
        assert.equal(verify(proof),0);
        for(const edit of [q=>q.comparison.sources={},q=>q.comparison.count--,q=>q.comparison.checks--,
            q=>q.signatureVerified=false,q=>q.comparison.reference=q.comparison.reference.slice(4),
            q=>q.checkpoints=q.checkpoints.filter(s=>!s.startsWith('60 frames |')),
            q=>q.checkpoints=q.checkpoints.filter(s=>!s.endsWith(' PASS')),
            q=>q.comparison.simulator=q.comparison.simulator.slice(4),
            q=>{
                const b=Buffer.from(q.comparison.reference,'base64');
                b.writeFloatLE(-11,6*4);
                q.comparison.reference=q.comparison.simulator=b.toString('base64');
            },...extra]){
            const sample=structuredClone(proof);
            edit(sample);
            assert.throws(()=>verify(sample));
        }
    });
}
