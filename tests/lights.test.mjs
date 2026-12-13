import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';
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

test('Directional buffers follow only normal-aware lamps on the selected sorting layers',()=>{
    const {state:s,doc}=play('../Validation/Fixtures/normals');
    assert.equal(doc.normal2D,true);
    assert.deepEqual(doc.lightStyles,[[0,1,0,true]]);
    assert.equal(new Set(doc.sprites.map(s=>s.normal)).size,4);
    assert(doc.sprites.every(s=>s.normal&&doc.textures[s.normal]));
    const plan=()=>s.light2D.plan(new Set([0,1]));
    const lights=plan();
    assert.deepEqual(Array.from(lights.directions),[true]);
    for(let i=0;i<4;i++){
        const c=s.find('Light '+i).light2D,flat=s.find('Flat '+i).light2D;
        assert.equal(c.$direction,c.$mask);assert(c.$mask);
        assert.equal(s.call(c.$type,'get_normalMapDistance',c,[]),.65);
        assert.equal(flat.$direction,0);
        assert.equal(s.call(flat.$type,'get_normalMapQuality',flat,[]),2);
        s.call('Behaviour','set_enabled',c,[0]);
    }
    const disabled=plan();
    assert.equal(disabled.directions[0],false);
    assert.equal(disabled.lights.length,4);
    assert.notEqual(disabled,lights);
    s.call('Behaviour','set_enabled',s.find('Light 2').light2D,[1]);
    assert.equal(plan().directions[0],true);
});

for(const [fixture,label] of [['lights','lighting'],['normals','normals'],['shadows','shadows']])
test('Recorded Lens Studio RGB samples agree with the Unity-generated '+fixture+' chart',()=>{
    const expected=JSON.parse(readFileSync('Validation/Fixtures/'+fixture+'/reference.json','utf8'));
    const report=JSON.parse(readFileSync('Validation/'+label+'.json','utf8'));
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

test('An offscreen portrait uses its own camera, light mask and pose even on the same sorting layer',()=>{
    const light2D={lightType:4,blendStyleIndex:0,intensity:1,color:[1,1,1,1]};
    const sprite={kind:'SpriteRenderer',parts:[],layer:6,lit2D:true};
    const s=polyScene({v:1,camera:1,light2D:true,nodes:[
        {id:1,camera:true,p:[0,0,-10],projection:{ortho:true}},
        {id:2,camera:true,p:[-100,-100,-10],projection:{ortho:true,mask:64,target:'portrait'}},
        {id:3,...sprite},{id:4,...sprite,p:[-99,-100,0]},
        {id:5,layer:0,light2D},{id:6,layer:6,light2D},
    ]},[]);
    const [main,secondary,board,face]=[1,2,3,4].map(id=>s.map[id]);
    const plan=()=>s.light2D.plan(s.light2D.projectLevels(main));
    const initial=plan();
    assert.equal(initial.groups.length,2);
    const group=(p,n)=>p.slots.get(n.lightingKey)[0];
    assert.equal(initial.cameras[group(initial,board)],main);
    assert.equal(initial.cameras[group(initial,face)],secondary);
    assert.equal(initial.groups[group(initial,face)].length,1);
    assert.equal(initial.groups[group(initial,board)].length,2);
    s.move(secondary,M.v(-99,-98,-10));
    assert.equal(initial,plan(),'camera motion reuses allocations');
    secondary.projection.mask=-1;
    const both=plan();
    assert.equal(both.groups[group(both,face)].length,2);
    assert.notEqual(group(both,face),group(both,board));
    s.map[6].layer=1;
    assert.notEqual(plan(),both,'light layer change invalidates routing');
    s.move(secondary,M.v(0,0,-10));
    assert.equal(plan().groups.length,1);
    s.move(secondary,M.v(-99,-98,-10));
    secondary.components.Camera.$enabled=false;
    assert.equal(plan().groups.length,1);
    assert.equal(face.lightingKey,board.lightingKey);
});
