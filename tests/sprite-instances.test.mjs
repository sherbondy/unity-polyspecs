import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {pkg,polyScene,polyMath} from '../tools/runtime.mjs';

const read=file=>readFileSync(join(pkg,'Runtime~',file+'.js'),'utf8');
const lens=read('lens');
const pool=lens.slice(lens.indexOf('function polyDrawPool()'),lens.indexOf('// Real Lens Studio backend.'));
const {batch,present}=runInNewContext(read('spriteInstances')+'\n'+pool+
    '\n;({batch:polySpriteRun,present:polyDrawPool})');
const M=polyMath();
function setup(){
    const s=polyScene({v:1,dt:.02,values:true,commands:true,spriteAPI:true,targets:true,pixels:true,
        types:{$factory:{SpriteRenderer:'native'}},nodes:[{id:1,name:'Origin'}]},[]);
    const tex=s.call('Texture2D','.ctor',null,[8,8,4,false]);
    const sprite=s.call('Sprite','Create',null,[tex,{x:0,y:0,width:8,height:8},{x:.5,y:.5},10]);
    const renderer=s.call('GameObject','AddComponent',s.map[1].components.GameObject,[],'SpriteRenderer');
    const material=s.call('Renderer','get_sharedMaterial',renderer,[]);
    material.instanced=true;
    const sp=s.call('SpriteParams','.ctor',null,[sprite,M.color(.5,1,.5,1),0]);
    const rp=s.call('RenderParams','.ctor',null,[material]);
    const array=a=>s.call('Graphics','RenderSpriteInstanced',null,[rp,sp,0,a]);
    const single=m=>s.call('Graphics','RenderSprite',null,[rp,sp,0,m]);
    const pose=(x=0)=>s.values.call('Matrix4x4','Translate',null,[M.v(x,1,2)]);
    return {s,array,single,pose,sprite,draws:s.commands.draws};
}

// A triangle with a nonzero Z catches a missing reflection on either
// side of an object matrix. Deliberately share indices across instances.
const readMesh=()=>({vertices:[1,2,-3,0,0,1,.5,1, 0,0,0,0,0,1,0,0, 2,0,0,0,0,1,1,0],indices:[0,2,1]});
test('Sprite runs preserve arbitrary affine matrices, order, HDR tints and immutable call arguments',()=>{
    const {s,array,draws,pose}=setup(),a=pose(7),b=pose(4);
    a.m00=-2;a.m01=.25;a.m12=2;a.m21=5;
    const color=M.color(4,.25,.5,.125);
    array([{objectToWorld:a,spriteColor:color},{objectToWorld:b}]);
    a.m00=0;b.m03=111;color.r=10;
    const r=batch(draws,0,s.doc,readMesh);
    assert.equal(r.spriteCount,2);
    const p=r.parts[0].picture;
    assert.deepEqual(Array.from(p.indices),[0,2,1,3,5,4]);
    assert.deepEqual(Array.from(p.vertices.slice(0,3)),[5.5,9,-15]);
    assert.deepEqual(Array.from(p.vertices.slice(6,12)),[.5,1,2,.25,.25,.125]);
    assert.deepEqual(Array.from(p.vertices.slice(36,39)),[5,3,-5]);
    assert(p.vertices.every(Number.isFinite));
    assert.equal(draws.length,2);
    assert.equal(batch(draws,1,s.doc,readMesh),null);
});
test('Stencil, material, camera, geometry and visibility boundaries keep per-instance draws',()=>{
    const {s,array,draws,pose}=setup();
    array([pose(2),pose(1)]);
    const d=draws[1],run=()=>batch(draws,0,s.doc,readMesh);
    assert(run());
    for(const [key,value]of Object.entries({maskInteraction:1,stencilRead:4,block:{},stateBlock:{},onlyCamera:{},shaderUser:1,
        graphDraw:true,culled:true,visible:false,flipX:true,drawOrder:5,order:999,renderingLayerMask:8,layer:6})){
        const old=d[key];d[key]=value;assert.equal(run(),null,key);d[key]=old;
    }
    d.spriteMatrix.m32=.2;assert.equal(run(),null);d.spriteMatrix.m32=0;
    assert.equal(batch(draws,0,s.doc,()=>({vertices:{length:32768*8},indices:[1]})),null);
    d.paint.view.shader='custom';assert.equal(run(),null);
});
test('Instancing pools retain one visual per call and retire all stale aliases on frame changes',()=>{
    const {s,array,single,draws,pose}=setup();
    let created=0;
    const show=present(),entries={},seen=[];
    const create=()=>({id:++created,obj:{enabled:true},last:[]});
    const frame=(read=readMesh)=>show(draws,entries,create,s.doc,(e,n)=>{seen.push([e.id,n.spriteCount||1]);e.obj.enabled=true},read);
    array([pose(7),pose(3)]);array([pose(9),pose(8)]);single(pose(1));
    assert.deepEqual({...frame()},{combined:4,submissions:2});
    assert.deepEqual(seen,[[1,2],[2,2],[3,1]]);
    assert.equal(entries[-1000000],entries[-1000001]);
    const a=entries[-1000000],b=entries[-1000002];
    s.commands.begin();single(pose());
    assert.equal(draws[0].spriteRun,null);
    assert.equal(draws[0].spriteMatrix,null);
    frame();
    assert.equal(a.obj.enabled,false);assert.equal(b.obj.enabled,false);
    assert.deepEqual(Object.keys(entries),['-1000000']);
    s.commands.begin();array([pose(3),pose(17)]);
    assert.deepEqual({...frame(null)},{combined:0,submissions:0});
    assert.notEqual(entries[-1000000],entries[-1000001]);
    s.commands.begin();array([pose(1),pose(2)]);frame();
    assert.equal(entries[-1000000],a);assert(a.obj.enabled);
});
