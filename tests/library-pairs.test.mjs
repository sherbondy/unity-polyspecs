import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {verifyPairs,libraryPairs} from '../tools/library-pairs.mjs';
import {paceScenes} from '../tools/library-pace.mjs';

const load=file=>JSON.parse(readFileSync('Validation/'+file+'.json'));
const median=values=>values.sort((a,b)=>a-b)[1];
test('all 36 Simulator runs retain every interval and use the same fixed window',()=>{
    const comparisons=libraryPairs();
    assert.deepEqual(comparisons.map(x=>x.id),paceScenes);
    for(const {id,recordings,summary} of comparisons){
        assert.equal(recordings.length,3);
        assert.deepEqual(load('simulator/pace-'+id),recordings[0].measure);
        const changes=[];
        for(const [i,{control,measure}] of recordings.entries()){
            const pair=summary.pairs[i];
            for(const proof of [control,measure]){
                const {entries,summary:row}=proof.comparison;
                const ticks=entries.slice(60).map(e=>e[1]).sort((a,b)=>a-b);
                assert.equal(ticks.length,240);
                assert.equal(ticks[227]/1e6,row.tickMs.p95);
            }
            assert.deepEqual(pair.before,control.comparison.summary);
            assert.deepEqual(pair.after,measure.comparison.summary);
            changes.push(pair.after.tickMs.p95-pair.before.tickMs.p95);
        }
        assert.equal(summary.medianChange.tickP95Ms,median(changes));
        assert.equal(summary.meetsRate,recordings.every(r=>r.measure.comparison.summary.meetsRate));
        assert.equal(summary.meetsP95,recordings.every(r=>r.measure.comparison.summary.meetsP95));
    }
});

test('reject replayed intervals, changed exports, mismatched scene references and incomplete pairs',()=>{
    const rows=load('library-pairs').ccd;
    const ref=load('unity67-library/simulator/render-ccd');
    for(const alter of [
        r=>r.pop(),r=>r[0].control=r[1].control,r=>r[2].control=r[1].measure,
        r=>r[0].measure.packageBytes++,r=>r[0].measure.comparison.entries.shift(),
        r=>r[1].control.scriptSha256=r[1].measure.scriptSha256,
        r=>r[0].control.comparison.summary.skip--,r=>r[0].measure.signatureVerified=false,
        r=>r[1].control.comparison.preparedSha256='c'.repeat(64)
    ]){
        const sample=structuredClone(rows);
        alter(sample);
        assert.throws(()=>verifyPairs(sample,'ccd',ref),undefined,String(alter));
    }
    rows[0].control.comparison.sampled[1].running++;
    const {pairs}=verifyPairs(rows,'ccd',ref);
    assert.equal(pairs[0].matchingActivity,false);
});
