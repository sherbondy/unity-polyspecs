import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyRemapping,verifyInputValues} from '../tools/remapping.mjs';

test('Original Input System game matches Unity from menu navigation through remapping, reset and play',()=>{
    const proof=verifyRemapping(),{original,scene,observed,play}=proof.comparison;
    assert.equal(original.files,77);
    assert.equal(observed.frames.length,25);
    assert.equal(scene.litParts,54);
    assert.equal(play.count,155);
    for(const change of [
        c=>c.observed.frames.find(x=>x.step==='nav-value').sliderValue=1000,
        c=>c.observed.frames.find(x=>x.step==='shot').shot=false,
        c=>c.observed.frames.find(x=>x.step==='reset').resetRefreshes--,
        c=>c.original.files--,
        c=>c.scene.litParts--,
        c=>c.play.meetsP95=!c.play.meetsP95,
        c=>c.entries.pop()
    ]){
        const copy=structuredClone(proof);
        change(copy.comparison);
        assert.throws(()=>verifyRemapping(copy));
    }
});

test('Unity and the signed parameter survey agree on types, data, binding scope and processor output',()=>{
    const proof=verifyInputValues(),c=proof.comparison;
    assert.equal(c.observed.checks,70);
    assert.equal(c.play.count,141);
    const copy=structuredClone(proof);
    copy.comparison.observed.values=copy.comparison.observed.values.slice(1);
    assert.throws(()=>verifyInputValues(copy));
});
