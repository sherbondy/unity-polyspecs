import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifySamples} from '../tools/player-measures.mjs';

const read=label=>JSON.parse(readFileSync('Validation/simulator/'+label+'.json'));
function edit(result,key,index,value){
    const stream=Buffer.from(result[key],'base64');
    stream.writeFloatLE(value,index*4);
    result[key]=stream.toString('base64');
}
for(const [label,checks,count] of [['queryarrays',168,564],['polygonpaths',41,1223],['tileedits',719,5268]]){
    test(label+' uses a pinned Unity player stream, complete phases and identical sources',()=>{
        const stats=verifySamples(read(label));
        assert.equal(stats.checks,checks);
        assert.equal(stats.count,count);
        assert(stats.worst<=1e-5);
        assert(stats.exact>count*.95);
        if(label!=='queryarrays')assert.equal(stats.orderDifferences,0);
        for(const mutate of [
            q=>q.phases.pop(),
            q=>q.phases[1][1]++,
            q=>delete q.sources['Runtime/CellCapture.cs'],
            q=>q.player='Editor',
            q=>q.listReference=[],
            q=>edit(q,'simulator',50,NaN),
            q=>edit(q,'simulator',count-1,102030),
            q=>{for(const k of ['reference','simulator'])edit(q,k,1,-979)},
            q=>{for(const k of ['reference','simulator'])edit(q,k,count-1,-717)}
        ]){
            const result=read(label);
            mutate(result.comparison);
            assert.throws(()=>verifySamples(result));
        }
    });
}
test('Attachment membership, multiplicity and the order shared by both APIs are required',()=>{
    for(const pair of [[1,1],[2,2],[1,3],[0,2],[1.000001,2]]){
        const evidence=read('queryarrays');
        for(const offset of [251,254])pair.forEach((v,i)=>edit(evidence.comparison,'simulator',i+offset,v));
        assert.throws(()=>verifySamples(evidence));
    }
    const result=read('queryarrays'),q=result.comparison;
    const control=Buffer.from(q.reference,'base64');
    const reversed=[252,251].map(i=>control.readFloatLE(i*4));
    reversed.forEach((v,i)=>edit(q,'simulator',251+i,v));
    [254,255].forEach(i=>edit(q,'simulator',i,control.readFloatLE(i*4)));
    assert.throws(()=>verifySamples(result));
    reversed.forEach((v,i)=>edit(q,'simulator',254+i,v));
    assert.equal(verifySamples(result).orderDifferences,4);
});
