import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareSlope,verifySlope} from '../tools/slope-traces.mjs';

test('three distinct Avatars retain both legs during independent incline and phase changes',()=>{
    const refs=new Set(),observations=new Set();
    for(const id of ['dummy','pilot','teddy']){
        const data=JSON.parse(readFileSync('Validation/simulator/slope-'+id+'.json'));
        assert.equal(data.label,'slope-'+id);
        verifySlope(data);
        const {stats,reference,observed}=data.slope;
        refs.add(reference);
        observations.add(observed);
        for(const group of Object.values(stats))assert.equal(group.within,group.tested,id);
        assert.throws(()=>verifySlope({...data,slope:{...data.slope,phase:.5}}));
        stats.foot.within--;
        assert.throws(()=>verifySlope(data));
    }
    assert.equal(refs.size,3);
    assert.equal(observations.size,3);
});

test('the six joint comparison separates a twist, a displaced foot and an invalid rotation',()=>{
    const row=[0,...Array(6).fill([0,0,0,0,0,0,1]).flat()];
    const a=Array(48).fill(row).flat(),b=a.slice();
    b[7]=-1;
    const g=1+3*7;
    b[g+4]=Math.sin(.15*Math.PI/180);
    b[g+6]=Math.cos(.15*Math.PI/180);
    b[24*43+1+4*7]=.0011;
    const {stats}=compareSlope(a,b);
    assert.equal(stats.idle.within,143);
    assert.equal(stats.stride.within,143);
    assert.equal(stats.thigh.within,96);
    assert.equal(stats.foot.within,95);
    assert.equal(stats.calf.within,95);
    assert(Math.abs(stats.calf.degrees-.3)<1e-8);
    assert.throws(()=>compareSlope(a,b.slice(0,-1)));
    b[7]=.5;a[7]=2;
    assert.throws(()=>compareSlope(a,b));
});
