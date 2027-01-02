import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const p=(x=0,y=0,z=0)=>({x,y,z});
const t=(x=0,y=0)=>({x,y});
const rgba=(r=255,g=255,b=255,a=255)=>({r,g,b,a});
const bits=(x=0,y=0,z=0,w=1)=>({x,y,z,w});
// The simulator modules run in a distinct JavaScript realm.
const equal=(a,b)=>assert.deepEqual(structuredClone(a),structuredClone(b));

function setup(imported=null){
    const s=polyScene({v:1,dt:.02,types:{},spriteAPI:true,spriteStreams:true,buffers:true,pixels:true,
        sprites:imported?[imported]:[],nodes:[{id:1,active:true,name:'living',kind:'SpriteRenderer',sprite:-1,
        parts:[{color:[1,1,1,1]}],p:[0,0,0],q:[0,0,0,1],s:[1,1,1]}]},[]);
    const n=s.map[1],image=s.component(n,'SpriteRenderer');
    const sprite=(x,name,...args)=>s.call('Sprite',name,x,args);
    const tex=s.call('Texture2D','.ctor',null,[16,16,4,false]);
    const sp=imported?s.visual.sprites[0]:sprite(null,'Create',tex,{x:0,y:0,width:16,height:16},t(.5,.5),8,0,0);
    const data=(x,method,args=[],generic)=>s.call('U2D.SpriteDataAccessExtensions',method,null,[x,...args],generic);
    const attr=(key,type,x=sp)=>data(x,'GetVertexAttribute',[key],type);
    const set=(key,type,rows,x=sp)=>data(x,'SetVertexAttribute',[key,buf(rows)],type);
    const r=(name,...args)=>s.call('U2D.SpriteRendererDataAccessExtensions',name,null,[image,...args]);
    const B=s.buffers;
    const buf=x=>B.borrow(x,1);
    const bind=()=>s.call('SpriteRenderer','set_sprite',image,[sp]);
    const raw=()=>s.doc.meshes[sp.mesh]?.runtime;
    return {s,sp,n,image,data,sprite,B,buf,set,attr,r,bind,raw};
}

test('Sprite streams follow native view lifetimes, channel checks and read-only boundaries',()=>{
    const {sp,data,B,sprite,attr,set,buf,s}=setup();
    const v=attr(0,'Vector3'),i=data(sp,'GetIndices');
    assert.equal(v.$type,'Unity.Collections.NativeSlice`1');
    assert.equal(v.block.stride,12);
    equal(B.get(v,0),p(-1,1));
    equal(B.toArray(i),[0,1,2,2,1,3]);
    assert.throws(()=>B.put(v,0,p()),/read-only/);
    assert.throws(()=>B.put(i,1,2),/read-only/);
    assert.equal(data(sp,'HasVertexAttribute',[1]),0);
    assert.throws(()=>attr(1,'Vector3'),/HasVertexAttribute/);
    assert.throws(()=>attr(0,'Vector2'),/does not accept/);
    assert.throws(()=>attr(13,'BoneWeight'),/does not accept/);
    assert.equal(sprite(sp,'get_vertices')[0].x,-1);
    assert.equal(B.get(v,0).x,-1);
    const uv=attr(4,'Vector2');
    assert.throws(()=>B.get(v,0),/replaced/);
    assert.throws(()=>B.get(i,0),/replaced/);
    const vv=attr(0,'Vector3');
    equal(B.get(uv,0),t(0,1));
    equal(sprite(sp,'get_uv')[3],t(1,0));
    equal(B.get(vv,3),p(1,-1));
    const vv2=attr(0,'Vector3');
    B.dispose(vv2);
    assert.equal(B.get(vv,3).x,1);
    data(sp,'SetBones',[[s.zero('U2D.SpriteBone')]]);
    assert.equal(B.get(vv,3).x,1);
    const poses=data(sp,'GetBindPoses');
    data(sp,'SetBindPoses',[buf([s.zero('Matrix4x4')])]);
    assert.throws(()=>B.get(vv,3),/replaced/);
    assert.throws(()=>B.check(poses),/replaced/);
    const src=[p(0,0),p(3,5,1),p(-1,-1),p(1,-1)];
    set(0,'Vector3',src);
    const pos=attr(0,'Vector3');
    src[1].x=9;
    equal(B.get(pos,1),p(3,5,1));
    equal(sprite(sp,'get_vertices')[1],t(3,5));
    equal(sprite(sp,'get_uv')[1],t(2,3));
    assert.throws(()=>B.check(pos),/replaced/);
    const idx=data(sp,'GetIndices');
    set(4,'Vector2',new Array(4).fill(t(.25,.76)));
    assert.throws(()=>B.get(idx,0),/replaced/);
    set(0,'Vector3',src);
    equal(sprite(sp,'get_uv')[1],t(.25,.76));
    const last=attr(4,'Vector2');
    sprite(sp,'OverrideGeometry',[t(0,0),t(0,16),t(16,0)],[0,1,2]);
    assert.throws(()=>B.get(last,1),/replaced/);
    assert.equal(data(sp,'GetVertexCount'),3);
    const after=data(sp,'GetIndices');
    s.spriteAssets.dispose(sp);
    assert.throws(()=>B.check(after),/replaced/);
});

test('Vertex layouts preserve custom UVs, normal, color, tangent and per-instance render meshes',()=>{
    const {s,sp,n,sprite,data,B,bind,raw,attr,set,buf}=setup();
    bind();
    const original=n.parts[0].mesh,previous=sp.size;
    const clone=s.spriteAssets.clone(sp);
    set(1,'Vector3',Array(4).fill(p(.2,-.6,-1)));
    set(2,'Vector4',Array(4).fill(bits(1,0,.5,-1)));
    set(3,'Color32',Array(4).fill(rgba(12,13,14,15)));
    for(let ch=4;ch<12;ch++)set(ch,'Vector2',Array(4).fill(t(ch/16,ch/32)));
    assert.equal(attr(0,'Vector3').block.stride,40);
    assert.equal(attr(3,'Color32').block.stride,68);
    equal(B.get(attr(11,'Vector2'),2),t(11/16,11/32));
    assert.equal(data(clone,'HasVertexAttribute',[1]),0);
    assert.notEqual(n.parts[0].mesh,original);
    assert(!s.doc.meshes[original]);
    equal(raw().color32.slice(0,4),[12,13,14,15]);
    equal(raw().tangent.slice(0,4),[1,0,-.5,1]);
    equal(raw().vertices.slice(3,8),[.2,-.6,1,.25,.125]);
    const second=s.spriteAssets.clone(sp),hold=attr(0,'Vector3',second);
    const v=attr(0,'Vector3');
    data(sp,'SetVertexCount',[4]);
    assert.throws(()=>B.check(v),/replaced/);
    equal(B.get(hold,0),p(-1,1));
    equal(B.get(attr(0,'Vector3'),1),p());
    equal(B.get(attr(3,'Color32'),1),rgba());
    equal(B.get(attr(4,'Vector2'),1),t());
    equal(B.get(attr(2,'Vector4'),1),bits(0,0,0,0));
    equal(B.get(attr(3,'Color32',second),1),rgba(12,13,14,15));
    data(sp,'SetVertexCount',[3]);
    assert.equal(data(sp,'GetVertexCount'),3);
    assert.equal(sp.incomplete,true);
    equal(sprite(sp,'get_triangles'),[0,1,2,2,1,3]);
    assert.throws(()=>data(sp,'SetIndices',[buf([0,1,3])]),/range/);
    data(sp,'SetIndices',[buf([1,2,0])]);
    assert.equal(sp.incomplete,undefined);
    equal(raw().indices,[1,2,0]);
    assert.equal(raw().vertices.length,24);
    equal(sp.size,previous);
    assert.equal(n.parts[0].mesh,sp.mesh);
    data(sp,'SetVertexCount',[0]);
    assert.equal(sp.incomplete,true);
    assert.equal(attr(0,'Vector3').size,0);
    assert.throws(()=>data(sp,'SetVertexCount',[65536]),/count/);
    assert.throws(()=>set(0,'Vector3',[p()]),/length/);
});

test('Runtime skinning uploads normalised weights, a collapsed joint and reflected bind poses',()=>{
    const {s,sp,n,B,attr,buf,data,set,bind,raw,r}=setup();
    const a={...s.zero('BoneWeight'),boneIndex0:1,weight0:3,weight1:1};
    const z=s.zero('BoneWeight');
    const bones=[{...s.zero('U2D.SpriteBone'),name:'Palm',parentId:-1},{...s.zero('U2D.SpriteBone'),name:'Digit',parentId:0,position:p(0,1,0)}];
    const mat=s.values.decode('Matrix4x4',[1,0,0,0,0,1,0,0,0,0,1,0,2,-1,3,1]);
    const poses=[mat,mat];
    const rig='U2D.Animation.SpriteSkin';
    n.spriteRig={bones:[42,41],root:42};
    s.attach(n,rig).$enabled=true;
    bind();
    set(12,'BoneWeight',[a,a,z,a]);
    assert(!raw().skin);
    data(sp,'SetBones',[bones]);
    data(sp,'SetBindPoses',[buf(poses)]);
    assert.equal(data(sp,'HasVertexAttribute',[13]),1);
    assert.deepEqual(Array.from(raw().skin.inverse[1].slice(12)),[2,-1,-3,1]);
    equal(raw().skin.collapsed,[2]);
    assert.equal(raw().skin.inverse.length,3);
    equal(raw().skin.weights.slice(4,12),[.75,.25,0,0,1,0,0,0]);
    equal(raw().skin.bones.slice(4,12),[1,0,0,0,2,0,0,0]);
    equal(n.skin.bones,[42,41,n.id]);
    assert.equal(B.get(attr(12,'BoneWeight'),1).weight0,3);
    const b=data(sp,'GetBones');
    bones[0].name='Other';
    b[1].position.y=9;
    assert.equal(data(sp,'GetBones')[1].position.y,1);
    assert.equal(data(sp,'GetBones')[0].name,'Palm');
    const handle=data(sp,'GetBindPoses');
    mat.m23=8;
    assert.equal(B.get(handle,0).m23,3);
    assert.throws(()=>B.put(handle,1,mat),/read-only/);
    r('SetShaderUserValue',-1);
    assert.equal(r('GetShaderUserValue'),4294967295);
    r('DeactivateDeformableBuffer');
    assert.equal(n.skin,null);
    s.visual.bindSprite(n);
    assert.equal(n.skin.bones[2],n.id);
    set(12,'BoneWeight',[a,a,{...a,boneIndex0:7},a]);
    assert(!raw().skin);
    assert.equal(n.skin,null);
    assert.throws(()=>B.get(handle,0),/replaced/);
    data(sp,'SetVertexCount',[4]);
    assert.equal(data(sp,'GetBones').length,2);
    assert.equal(B.count(data(sp,'GetBindPoses')),2);
});

test('BoneWeight combines float bits and distinguishes exact and approximate equality like Unity 6.7',()=>{
    const {s}=setup();
    const w=props=>({...s.zero('BoneWeight'),...props});
    const a=w({weight0:1}),b=w({weight0:Math.fround(1+1e-6)});
    const prop=(method,x,...args)=>s.call('BoneWeight',method,x,args);
    assert.equal(prop('Equals',a,b),0);
    assert.equal(prop('op_Equality',null,a,b),1);
    assert.equal(prop('op_Inequality',null,a,b),0);
    assert.equal(prop('op_Equality',null,a,w({weight0:1,boneIndex3:1})),0);
    assert.equal(prop('GetHashCode',w({weight0:.625,weight1:.375,boneIndex0:1})),134217729);
    assert.equal(prop('GetHashCode',w({boneIndex0:1234,boneIndex1:4321,boneIndex2:75,boneIndex3:321,
        weight0:.1234,weight1:1,weight2:-1,weight3:.12345})),-1143932657);
    prop('set_weight2',b,.5);
    prop('set_boneIndex2',b,4);
    assert.equal(prop('get_weight2',b),.5);
    assert.equal(prop('get_boneIndex2',b),4);
    assert.equal(prop('Equals',a,a),1);
});

test('Imported streams retain full source precision, nonzero Z and independent bone data',()=>{
    const streams={channels:{0:[[-.12345,0,.54321],[0,1,.125],[.5,.5,.33333]],4:[[.5,.25],[.5,.5],[1,0]],
        3:[[1,2,3,4],[5,6,7,8],[2,4,6,7]],12:Array(3).fill([.75,0,0,0,0,0,0,0])},
        poses:[[1,0,0,0,0,1,0,0,0,0,1,0,.125,.25,.375,1]],
        bones:[{name:'Shoulder',guid:'abc',position:[.12345,0,.5],rotation:[0,0,0,1],color:[1,2,3,255],length:.12345,parentId:-1}],
        indices:[0,1,2]};
    const imported={name:'Suit',texture:'source',mesh:'m',rect:[0,0,128,256],pivot:[0,0],ppu:128,streams};
    const {s,sp,B,data,attr,sprite,set}=setup(imported);
    const v=attr(0,'Vector3');
    assert.equal(B.get(v,0).z,Math.fround(.54321));
    assert.equal(sprite(sp,'get_uv')[0].x,.5);
    assert.equal(B.get(v,0).x,Math.fround(-.12345));
    assert.equal(B.get(data(sp,'GetBindPoses'),0).m23,.375);
    assert.equal(data(sp,'GetBones')[0].color.a,255);
    assert.equal(B.get(attr(12,'BoneWeight'),2).weight0,.75);
    const clone=s.spriteAssets.clone(sp);
    set(0,'Vector3',[p(),p(),p()],clone);
    equal(sprite(clone,'get_uv')[0],t(.5,.25));
    equal(s.doc.meshes[clone.mesh].runtime.skin.weights.slice(0,4),[1,0,0,0]);
    assert.equal(B.get(v,0).z,Math.fround(.54321));
    assert.deepEqual(streams.channels[0][0],[-.12345,0,.54321]);
    const live=attr(0,'Vector3',clone);
    assert.throws(()=>set(0,'Vector3',[p(),p(),p(Infinity)],clone),/Non-finite/);
    equal(B.get(live,2),p());
});

test('geometry without an atlas keeps zero UVs until the first authored stream',()=>{
    const {s,sprite,set}=setup();
    const rect={x:2,y:3,width:16,height:13};
    const sp=s.call('Sprite','Create',null,[rect,t(.125,.75),8],'','Rect');
    const uv=()=>Array.from(sprite(sp,'get_uv'),v=>[v.x,v.y]);
    assert.deepEqual(uv(),Array(4).fill([0,0]));
    sprite(sp,'OverrideGeometry',[t(3,0),t(0,10),t(16,3)],[0,1,2]);
    assert.deepEqual(uv(),Array(3).fill([0,0]));
    const points=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:0}];
    set(0,'Vector3',points,sp);
    assert.deepEqual(uv(),Array(3).fill([0,0]));
    const authored=[t(.125,.5),t(1,0),t(0,1)];
    set(4,'Vector2',authored,sp);
    set(0,'Vector3',[...points].reverse(),sp);
    assert.deepEqual(uv(),[[.125,.5],[1,0],[0,1]]);
    sprite(sp,'OverrideGeometry',[t(1,2),t(3,5),t(9,8)],[2,1,0]);
    assert.deepEqual(uv(),Array(3).fill([0,0]));
});
