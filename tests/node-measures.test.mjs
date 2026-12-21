import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyTrackedNodes} from '../tools/node-measures.mjs';

const load=()=>JSON.parse(readFileSync('Validation/simulator/trackednodes.json','utf8'));
test('XR devices follow generated poses through acquisition, loss and re-entry',()=>{
    assert.deepEqual(verifyTrackedNodes(load()),{frames:48,checks:9420,acquired:4,lost:4,bones:1560});
});

test('Changes to the tracking window, sample values or event counts invalidate the run',()=>{
    for(const mutate of [
        q=>q.input='SPECS',
        q=>q.rate=60,
        q=>q.rows.splice(10,1),
        q=>q.rows[0][3]=1,
        q=>q.rows[3][4]^=1,
        q=>q.rows[19][6]++,
        q=>q.rows[9][7]=q.rows[9][8],
        q=>q.rows[17][8]*=-1,
        q=>q.rows[21][9]|=1,
        q=>q.rows[25][10]+=.01,
        q=>q.rows[14][12]--,
        q=>q.rows[32][14]--,
        q=>q.rows[35][15]--,
        q=>q.rows[47][16]--,
        q=>delete q.sources['Interop/NodeTrace.js']
    ]){
        const p=load();
        mutate(p.comparison);
        assert.throws(()=>verifyTrackedNodes(p));
    }
});

test('Reject an incomplete or multiply initialized XR session',()=>{
    for(const mutate of [
        p=>p.signatureVerified=false,
        p=>p.checkpoints=p.checkpoints.filter(s=>!s.startsWith('60 frames |')),
        p=>p.checkpoints.push(p.checkpoints.find(s=>s.includes(' ready |')&&s.includes(' objects |'))),
        p=>p.checkpoints=p.checkpoints.filter(s=>!s.startsWith('Tracked devices |')),
        p=>p.warningCount++
    ]){
        const p=load();
        mutate(p);
        assert.throws(()=>verifyTrackedNodes(p));
    }
});
