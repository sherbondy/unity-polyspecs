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
// Bounds from the independent desktop execution of the exported program
// against the same Unity player data. In addition to per-field tolerances,
// require at least as many exact values and no larger peak error.
const clients=[
    ['daylight',749,555,494,5.960464477539063e-8,'Hall'],
    ['folio',7,1642,1642,0,'Hall'],
    ['inversion',40,160,160,0,'Hall'],
    ['luma',12,44,44,0,'Hall'],
    ['occlusion',90,360,360,0,'Hall'],
    ['piers',130,109,77,4.76837158203125e-7,'Hall'],
    ['plates',263,1043,1043,0,'Hall'],
    ['reframe',63,722,722,0,'Hall'],
    ['signal',95,119,119,0,'Hall'],
    ['soundstage',70,278,278,0,'Hall'],
    ['stash',43,660,660,0,'Hall'],
    ['swatch',14,198,198,0,'Hall'],
    ['theatre',163,304,304,0,'Hall'],
    ['acoustics',84,666,651,5.960464477539063e-8],
    ['batchqueries',262,781,781,0],
    ['devices',132,566,562,2.9802322387695312e-8],
    ['filters',79,1069,1069,0],
    ['formation',666,3138,2959,4.76837158203125e-7],
    ['geometry',296,3189,3113,5.960464477539063e-8],
    ['savegraph',299,1198,1150,5.960464477539063e-8],
    ['sheetgui',61,254,233,0.00004291534423828125],
    ['valley',204,1167,1140,4.76837158203125e-7]
];
for(const [label,checks,count,minExact,maxError,suite='Rig'] of clients){
    test(label+' uses a pinned Unity player stream, complete phases and identical sources',()=>{
        const stats=verifySamples(read(label));
        assert.equal(stats.checks,checks);
        assert.equal(stats.count,count);
        assert(stats.worst<=maxError);
        assert(stats.exact>=minExact);
        assert.equal(stats.orderDifferences,0);
        for(const mutate of [
            q=>q.phases.pop(),
            q=>q.phases[1][1]++,
            q=>delete q.sources['Runtime/'+suite+'Capture.cs'],
            q=>q.player='Editor',
            q=>q.listReference=[],
            q=>edit(q,'simulator',Math.min(50,count-1),NaN),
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

test('Only projected screen positions allow a 0.0001 pixel discrepancy',()=>{
    const change=(index,delta)=>{
        const row=read('sheetgui'),data=row.comparison;
        const x=Buffer.from(data.reference,'base64').readFloatLE(index*4);
        edit(data,'simulator',index,x+delta);
        return row;
    };
    assert.doesNotThrow(()=>verifySamples(change(1,.00008)));
    assert.throws(()=>verifySamples(change(1,.00014)));
    assert.throws(()=>verifySamples(change(7,.00008))); // rectangle width
    assert.throws(()=>verifySamples(change(13,.00008))); // matrix
    assert.throws(()=>verifySamples(change(0,.00008))); // serial counter
    assert.throws(()=>verifySamples(change(230,.00008))); // scroll offset
    assert.throws(()=>verifySamples(change(253,.00008))); // slider
});
