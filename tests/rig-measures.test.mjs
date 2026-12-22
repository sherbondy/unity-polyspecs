import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hallControls,verifySamples} from '../tools/player-measures.mjs';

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
    ['afterglow',216,216,197,0.003921568859368563,'Hall'],
    ['badges',7,567,482,0.00000858306884765625,'Hall'],
    ['beacon',71,54,54,0,'Hall'],
    ['billboard',36,540,540,0,'Hall'],
    ['caption',57,1244,1244,0,'Hall'],
    ['carddrag',8,785,773,1.1920928955078125e-7,'Hall'],
    ['cargolist',23,118,118,0,'Hall'],
    ['counterplay',135,1270,1270,0,'Hall'],
    ['cursor',90,61,61,0,'Hall'],
    ['dashboard',27,626,626,0,'Hall'],
    ['directpad',93,842,664,2.384185791015625e-7,'Hall'],
    ['dyes',57,528,528,0,'Hall'],
    ['emotes',113,80,80,0,'Hall'],
    ['faders',30,189,189,0,'Hall'],
    ['flux',16,199,188,8.344650268554688e-7,'Hall'],
    ['insignia',18,180,180,0,'Hall'],
    ['interlock',28,50,50,0,'Hall'],
    ['loadout',20,292,289,2.384185791015625e-7,'Hall'],
    ['mappedpad',93,842,664,2.384185791015625e-7,'Hall'],
    ['menupointer',34,219,219,0,'Hall'],
    ['meters',46,265,265,0,'Hall'],
    ['packets',27,26,20,2.9802322387695312e-8,'Hall'],
    ['placard',27,145,145,0,'Hall'],
    ['playerpad',93,842,664,2.384185791015625e-7,'Hall'],
    ['properties',15,52,52,0,'Hall'],
    ['reach',21,893,891,9.25193077705444e-9,'Hall'],
    ['readpad',93,842,664,2.384185791015625e-7,'Hall'],
    ['reassign',30,44,44,0,'Hall'],
    ['resets',13,165,165,0,'Hall'],
    ['shutters',51,109,109,0,'Hall'],
    ['skyburst',32,104,104,0,'Hall'],
    ['tactile',15,39,38,3.552713678800501e-15,'Hall'],
    ['teamlist',26,97,97,0,'Hall'],
    ['tempo',42,924,924,0,'Hall'],
    ['theme',42,186,186,0,'Hall'],
    ['wayfinding',58,1073,1071,2.9802322387695312e-8,'Hall'],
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

test('the Built-in image check permits one adjacent RGB byte and requires exact alpha',()=>{
    function change(i,n,partial=false){
        const proof=read('afterglow'),q=proof.comparison;
        const x=Math.round(Buffer.from(q.reference,'base64').readFloatLE(i*4)*255);
        const y=(x+(x>127?-n:n))/255;
        edit(q,'simulator',i,partial?y+0.000001:y);
        return proof;
    }
    for(const i of [0,1,2,212,213,214]){
        assert.doesNotThrow(()=>verifySamples(change(i,1)));
        assert.throws(()=>verifySamples(change(i,2)));
        assert.throws(()=>verifySamples(change(i,1,true)));
    }
    assert.throws(()=>verifySamples(change(3,1)));
    assert.throws(()=>verifySamples(change(215,0,true)));
    const proof=read('dyes');
    edit(proof.comparison,'simulator',0,Buffer.from(proof.comparison.reference,'base64').readFloatLE(0)+1/255);
    assert.throws(()=>verifySamples(proof));
});

test('input files and original sample sources belong to the same comparison',()=>{
    const controls=hallControls('showroom');
    assert.deepEqual(Object.keys(hallControls('builtin')),['afterglow']);
    assert.equal(Object.keys(controls).length,35);
    assert.equal(Object.keys(hallControls()).length,13);
    assert.throws(()=>hallControls('all'));
    controls.reach.phases[0][0]++;
    assert.notDeepEqual(controls.reach,hallControls('showroom').reach);
    for(const key of ['reach','menupointer','playerpad','directpad','mappedpad','readpad']){
        for(const name of ['Fixtures/showroom-inputs.json','Editor/ShowroomTrials.cs']){
            const proof=read(key);
            const {sources}=proof.comparison;
            assert.match(sources[name],/^[0-9a-f]{64}$/);
            delete sources[name];
            assert.throws(()=>verifySamples(proof));
        }
    }
});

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
