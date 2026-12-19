import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyShelf} from '../tools/shelf-evidence.mjs';

test('the installed Addressables package and the signed Lens agree on labels, callback contents and lease lifetime',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/shelf.json'));
    assert.equal(verifyShelf(proof),0);
    for(const edit of [q=>q.catalog.assets++,q=>q.catalog.routes--,q=>q.catalog.source='changed',
        q=>q.comparison.checks--,q=>q.catalog.version='2.7.6',q=>q.diagnostics.push('PS199'),
        q=>q.comparison.sources={},q=>q.comparison.simulator=q.comparison.simulator.slice(4),
        q=>{
            const b=Buffer.from(q.comparison.reference,'base64');
            b.writeFloatLE(0,21*4);
            q.comparison.reference=q.comparison.simulator=b.toString('base64');
        }]){
        const sample=structuredClone(proof);
        edit(sample);
        assert.throws(()=>verifyShelf(sample));
    }
});
