import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';
const M=polyMath();

test('URP blend styles route lights independently and invalidate only membership changes',()=>{
    const {state:s,doc}=play('../Validation/Fixtures/lights');
    const layer=new Set([0,1]);
    const rig=s.light2D,plan=rig.plan(layer);
    assert.deepEqual(doc.lightStyles,[[0,1,0],[3,0,1]]);
    assert(doc.textures[doc.sprites[0].mask]);
    assert.equal(plan.masked,true);assert.equal(plan.groups.length,2);
    assert.deepEqual(Array.from(plan.slots.get(0)),[0,1]);
    assert.deepEqual(Array.from(plan.slots.get(1)),[-1,-1]);
    const ambient=s.find('Ambient').light2D,rim=s.find('Secondary red channel').light2D;
    assert.equal(plan.groups[0][0],ambient);assert.equal(plan.groups[1][0],rim);
    const point=s.find('Tint 0').light2D;
    s.call(point.$type,'set_intensity',point,[.73]);
    assert.equal(rig.plan(layer),plan);
    assert.equal(point.$mask,1);
    s.call(point.$type,'set_blendStyleIndex',point,[3]);
    assert.notEqual(rig.plan(layer),plan);
    assert.equal(point.$mask,2);
    assert(rig.plan(layer,1).overflow);
    s.call('Behaviour','set_enabled',rim,[0]);
    assert(!rig.plan(layer).lights.includes(rim));
    s.dispose(ambient.$node);
    assert(!rig.entries.has(ambient));
});

test('Spot falloff, freeform concavity, feather, empty and hard lights keep finite buffers',()=>{
    const {state:s}=play('../Validation/Fixtures/lights');
    const rig=s.light2D,c=s.find('Soft 0').light2D;
    const shape=(empty=false)=>{
        const {vertices,indices}=rig.geometry(c);
        assert.equal(!indices.length,empty);
        assert(vertices.every(Number.isFinite));
        assert(indices.every(index=>index>=0&&index<vertices.length/12));
        for(let k=11;k<vertices.length;k+=12)assert(vertices[k]>=0&&vertices[k]<=1);
        return vertices;
    };
    assert(Math.abs(rig.falloff(c)(.5)-.214041)<.00001);
    c.pointLightInnerAngle=45;c.pointLightOuterAngle=60;
    const vertices=shape();
    assert(vertices.some((a,i)=>i%12===11&&a===1));
    assert(vertices.some((a,i)=>i%12===11&&a===0));
    c.pointLightInnerRadius=c.pointLightOuterRadius;shape();
    s.call(c.$type,'set_lightType',c,[1]);shape(true);
    const path=[[0,0],[0,2],[1,1],[2,2],[2,0]].map(([x,y])=>M.v(x,y,0));
    s.call(c.$type,'SetShapePath',c,[path]);
    path[0].x=300;assert.equal(c.shapePath[0].x,0);
    shape();c.shapePath.reverse();shape();
});

test('Recorded Lens Studio RGB samples agree with the Unity-generated chart',()=>{
    const expected=JSON.parse(readFileSync('Validation/Fixtures/lights/reference.json','utf8'));
    const report=JSON.parse(readFileSync('Validation/lighting.json','utf8'));
    assert.equal(expected.length,48);assert.equal(report.rows.length,48);
    const errors=[];
    for(const [i,row] of report.rows.entries()){
        const {x,y,r,g,b}=expected[i];
        assert.deepEqual([row.x,row.y,...row.unity],[x,y,r,g,b]);
        assert.equal(row.simulator.length,3);
        for(let j=0;j<3;j++)errors.push(Math.abs(row.simulator[j]-row.unity[j]));
    }
    assert.equal(errors.length,report.channels);
    const avg=errors.reduce((a,b)=>a+b)/errors.length;
    assert.equal(avg,report.meanAbsoluteChannelError);
    assert.equal(Math.max(...errors),report.maxChannelError);
    assert(avg<2&&report.maxChannelError<=6);
});
