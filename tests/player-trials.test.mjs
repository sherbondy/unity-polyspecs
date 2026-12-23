import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {indexTrials,playerTrial,verifyTrial} from '../tools/player-trials.mjs';

const catalog=JSON.parse(readFileSync(new URL('../Validation/players67.json',import.meta.url)));
const read=name=>readFileSync(new URL('../Validation/'+name,import.meta.url));

test('A player trial has a unique code path and a local report folder',()=>{
    const sample=mutate=>{
        const x=structuredClone(catalog);
        mutate(x.groups,x.groups[0]);
        assert.throws(()=>indexTrials(x));
    };
    sample((list,g)=>list.push(g));
    sample((_,g)=>g.module='../missing');
    sample((_,g)=>g.format='unchecked');
    sample((_,g)=>g.clients={x:'../paste'});
    sample((_,g)=>g.clients={});
    sample((_,g)=>g.reader='invalid');
    assert.equal(playerTrial('__proto__'),undefined);
});

test('Signed player comparisons can be checked without their source games',async()=>{
    const all=indexTrials(catalog);
    assert.equal(all.size,40);
    for(const [label,t] of all){
        const record=JSON.parse(read('simulator/'+label+'.json'));
        assert.equal(record.label,label);
        assert.equal(record.signatureVerified,true);
        assert.equal(record.errors,0);
        const pair=t.format==='binary'?read(label+'.bin.gz'):undefined;
        await verifyTrial(record,pair);
        await assert.rejects(verifyTrial({...record,packageId:'dev.polyspecs.tests.substitution'},pair));
        if(t.checkpoint)await assert.rejects(verifyTrial({...record,checkpoints:[]},pair));
        if(pair)await assert.rejects(verifyTrial(record,pair.subarray(0,8)));
        else await assert.rejects(verifyTrial(record,Buffer.of(1)));
    }
});
