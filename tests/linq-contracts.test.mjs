import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyLinq} from '../tools/linq-evidence.mjs';

const receipt=()=>JSON.parse(readFileSync('Validation/simulator/linq.json'));

test('the installed profile and actual Simulator entries cover every public sequential LINQ overload',()=>{
    const proof=receipt();
    assert.equal(verifyLinq(proof),0);
    const rows=Object.entries(proof.overloads);
    const all=rows.flatMap(([,ids])=>ids);
    assert.equal(all.filter(([,n])=>n>0).length,183);
    assert.equal(all.reduce((a,[,n])=>a+n,0),328);
    for(const [key,ids] of rows){
        proof.overloads[key]=ids.map(([i])=>[i,0]);
        assert.throws(()=>verifyLinq(proof));
        proof.overloads[key]=ids;
    }
    const switched=structuredClone(proof);
    const bitmap=Buffer.from(switched.usage.bits,'base64');
    const start=switched.usage.slots;
    const first=start+all[0][0];
    let spare=start;
    while(spare<start+proof.methods&&(bitmap[spare>>3]&(1<<(spare&7))))spare++;
    assert(spare<start+proof.methods);
    for(const i of [first,spare])bitmap[i>>3]^=1<<(i&7);
    switched.usage.bits=bitmap.toString('base64');
    assert.throws(()=>verifyLinq(switched),/counter differ/);
    const [name,ids]=rows[0];
    delete proof.overloads[name];
    proof.overloads[name+'#duplicate']=ids;
    assert.throws(()=>verifyLinq(proof));
});

test('changing a query result or a source lifetime measurement fails the comparison',()=>{
    const proof=receipt(),original=proof.comparison.simulator;
    for(let i=0;i<422;i+=7){
        const bytes=Buffer.from(original,'base64');
        bytes.writeFloatLE(bytes.readFloatLE(i*4)+1,i*4);
        proof.comparison.simulator=bytes.toString('base64');
        assert.throws(()=>verifyLinq(proof));
    }
});

test('initobj can replace this during a nested value constructor without losing later writes',()=>{
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[],
        types:{$structs:{Value:true}}},[
        (r,[slot,n])=>{r.run(1,[slot,n]);r.set(r.get(slot),'count',n+1)},
        (r,[slot,n])=>{r.write(slot,r.zero('Value'));r.set(r.get(slot),'start',n)}
    ]);
    const a=s.make('Value',0,[19],-1),b=s.make('Value',0,[22],-1);
    assert.equal(a.start,19);
    assert.equal(a.count,20);
    assert.equal(b.start,22);
    assert.equal(b.count,23);
});
