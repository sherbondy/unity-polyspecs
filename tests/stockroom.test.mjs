import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyStockroom} from '../tools/stockroom-evidence.mjs';

test('the compiled local catalog supports enumerated, computed and repeated keys with independent lifetimes',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/stockroom.json'));
    assert.equal(verifyStockroom(proof),0);
    for(const edit of [q=>q.catalog.assets++,q=>q.catalog.routes--,q=>q.catalog.source='changed',
        q=>q.comparison.checks--,q=>q.catalog.version='2.7.6',q=>q.diagnostics=[],
        q=>q.comparison.sources={},q=>q.comparison.simulator=q.comparison.simulator.slice(4),
        q=>{
            const b=Buffer.from(q.comparison.reference,'base64');
            b.writeFloatLE(0,12*4);
            q.comparison.reference=q.comparison.simulator=b.toString('base64');
        }]){
        const sample=structuredClone(proof);
        edit(sample);
        assert.throws(()=>verifyStockroom(sample));
    }
});
