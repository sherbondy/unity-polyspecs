import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparisons} from '../tools/probe-comparisons.mjs';
import {inspectDifference} from '../tools/check-differences.mjs';
import {readdirSync,existsSync} from 'node:fs';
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

test('Every signed player has a verified match or a reproducible difference',async()=>{
    const all=indexTrials(catalog);
    assert.equal(all.size,138);
    const open=new Map(comparisons.open.map(e=>[e.id,e]));
    const dir=new URL('../Validation/observations/',import.meta.url);
    const files=existsSync(dir)?readdirSync(dir).filter(x=>x.endsWith('.json')).sort():[];
    assert.deepEqual(files,[...open.keys()].map(k=>k+'.json').sort());
    for(const id of open.keys())assert.equal(all.get(id)?.module,'paired-probes');
    for(const [label,t] of all){
        const entry=open.get(label);
        const record=JSON.parse(read((entry?'observations/':'simulator/')+label+'.json'));
        assert.equal(record.label,label);
        assert.equal(record.signatureVerified,true);
        assert.equal(record.errors,0);
        const pair=t.format==='binary'?read(label+'.bin.gz'):undefined;
        if(entry){
            assert.equal(existsSync(new URL('../Validation/simulator/'+label+'.json',import.meta.url)),false);
            const summary=await inspectDifference(record,entry);
            assert.equal(summary.missed,entry.missed,label+' changed, review all stages');
            await assert.rejects(inspectDifference({...record,status:'passed'},entry));
        }else await verifyTrial(record,pair);
        await assert.rejects(verifyTrial({...record,packageId:'dev.polyspecs.tests.substitution'},pair));
        if(t.checkpoint)await assert.rejects(verifyTrial({...record,checkpoints:[]},pair));
        if(pair)await assert.rejects(verifyTrial(record,pair.subarray(0,8)));
        else await assert.rejects(verifyTrial(record,Buffer.of(1)));
    }
});
