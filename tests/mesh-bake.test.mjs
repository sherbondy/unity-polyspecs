import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(null,67),{v,ar,euler}=M;
function sample(configure=()=>{}){
    const points=[[1,1,0],[0,1,-1],[1,-1,0],[-2,0,2]],indices=[2,0,1,2,3,0];
    const deltas=[[0,1,0],[0,2,1],[3,-1,0],[1,0,3]];
    const channel=points.concat(points.map(()=>[1/3,2/3,2/3]),points.map(()=>[0,Math.SQRT1_2,-Math.SQRT1_2,-1]),
        [[1,0,0,1],[0,1,0,1],[0,0,1,1],[0,1,1,1]],[[1,0],[0,1],[0,0],[1,1]]).flat();
    const storage=Buffer.alloc(4*(channel.length+indices.length));
    channel.forEach((x,i)=>storage.writeFloatLE(x,4*i));
    indices.forEach((x,i)=>storage.writeInt32LE(x,4*(i+channel.length)));
    const delta=Buffer.alloc(4*40);
    deltas.forEach((xyz,i)=>{
        delta.writeInt32LE(i,40*i);
        [...xyz,.3,0,.1,.25,0,0].forEach((x,j)=>delta.writeFloatLE(x,40*i+4*j+4));
    });
    const packed=Buffer.alloc(40);
    let at=0;
    for(const list of [[[0,1]],[[1,1]],[[1,.75],[0,.25]],[[0,.5],[1,.5]]]){
        packed[at++]=list.length;
        for(const [id,w] of list){packed.writeUInt16LE(id,at);packed.writeFloatLE(w,at+2);at+=6}
    }
    const poses=[-2,-4].map(y=>[1,0,0,0,0,1,0,0,0,0,1,0,3,y,1,1]);
    const asset={n:4,flags:15,format:0,parts:[[3,0],[3,0]],name:'Model',center:[1,.5,2],size:[6,5,6],
        bytes:storage.toString('base64'),deformation:{poses,influences:packed.toString('base64'),
            shapes:[{name:'Twist',frames:[[100,delta.toString('base64')]]}]}};
    const doc={v:1,mathVersion:67,buffers:true,compute:{shaders:{}},meshBuffers:true,skinSources:true,mutableMeshes:[asset],morphs:true,nodes:[
        {id:1},{id:2,parent:1,p:[2,0,1],kind:'SkinnedMeshRenderer',skinSource:0,skinQuality:4,
            skin:{bones:[3,4],root:3},bounds:{center:[4,-1.5,3],size:[6,5,6]},
            morph:{mesh:{name:'Model',vertexCount:4,names:['Twist'],frames:[[100]]},weights:[0]}},
        {id:3,parent:1,p:[-1,2,0]},{id:4,parent:3,p:[0,2,0]}]};
    configure(doc);
    const s=polyScene(doc,[],{bytes:text=>Buffer.from(text,'base64')});
    const target=s.component(s.map[2],'SkinnedMeshRenderer');
    const render=(method,...args)=>s.call('SkinnedMeshRenderer',method,target,args);
    const call=(mesh,method,...args)=>s.call('Mesh',method,mesh,args);
    const src=render('get_sharedMesh'),out=s.meshes.create('Baked');
    const bake=scale=>{render('BakeMesh',out,scale);return out};
    return {s,src,out,call,bake,render};
}
function rotate(s){
    s.map[3].q=euler(v(0,35,18));
    s.map[4].q=euler(v(-20,5,73));
    s.map[4].s=v(1.6,.8,1.25);
}
function near(value,expected,epsilon=.00001){
    assert.equal(value.length,expected.length);
    value.forEach((x,i)=>assert.ok(Math.abs(x-expected[i])<=epsilon,`${i}: ${x} vs ${expected[i]}`));
}
test('BakeMesh preserves source order, UVs, tangents and material ranges with and without scale compensation',()=>{
    const {s,src,bake,out,call,render}=sample();
    s.map[1].p=v(4,-1,7);s.map[1].s=v(1.5,2,3);s.map[2].s=v(2,.5,2);
    const first=bake(false);
    assert.equal(first,out);assert.equal(out.name,'Baked');
    near(ar(out.vertices[0]),[1.5,2,0]);
    near(ar(out.normals[0]),[.5,4/3,2]);
    near(ar(out.bounds.center),[1.5,1,6]);
    assert.equal(call(out,'get_subMeshCount'),2);
    assert.equal(call(out,'get_bindposeCount'),0);assert.equal(call(out,'get_blendShapeCount'),0);
    near(call(out,'get_triangles'),[2,0,1,2,3,0]);
    assert.equal(out.colors.length,4);near(ar(out.uv[3]),[1,1]);
    out.vertices[0].y=400;out.tangents[1].w=0;
    bake(true);
    near(ar(out.vertices[0]),[.5,2,0]);
    near(ar(out.normals[0]),[1/6,4/3,1/3]);
    assert.equal(out.tangents[1].w,-1);
    near(ar(src.vertices[0]),[1,1,0]);
    assert.equal(render('get_sharedMesh'),src);
});
test('baking uses full affine transforms, selected influence counts and the shape envelope',()=>{
    const {s,bake,render}=sample();
    s.map[1].p=v(4,-1,7);s.map[1].s=v(1.5,2,3);s.map[2].s=v(2,.5,2);
    rotate(s);
    s.map[2].q=euler(v(67,22,10));
    const check=(x,box)=>{const m=bake(false);near(ar(m.vertices[2]),x,.001);near(ar(m.bounds.center),box,.001)};
    // Selected samples from Unity 6000.7.1f1.
    const shear=[3.707,3.370,-14.021];
    check([2.816,-3.378,-18.478],shear);
    render('set_rootBone',null);
    render('set_quality',1);
    check([2.394,-2.110,-23.460],shear);
    render('set_quality',4);render('SetBlendShapeWeight',0,50);
    check([3.877,-4.431,-22.518],shear);
    s.map[1].s=v(-1,1,1);
    check([-1.408,-.259,-10.480],[-1.780,2.227,-6.670]);
    near(ar(bake(false).tangents[2]),[.720,-.534,-.353,-1],.001);
});
test('readable bind poses, weights and frame vertices are independent copies',()=>{
    const {src,call}=sample(),poses=[],weights=[];
    call(src,'GetBindposes',poses);call(src,'GetBoneWeights',weights);
    assert.equal(poses[1].m13,-4);
    assert.equal(weights[2].weight0,.75);
    poses[1].m13=11;weights[2].weight0=0;
    assert.equal(call(src,'get_bindposes')[1].m13,-4);
    assert.equal(call(src,'get_boneWeights')[2].boneIndex0,1);
    assert.equal(call(src,'get_boneWeights')[2].weight0,.75);
    const p=Array(4),t=Array(4);
    call(src,'GetBlendShapeFrameVertices',0,0,p,null,t);
    near(ar(p[3]),[1,0,3]);near(ar(t[3]),[.25,0,0]);
    assert.throws(()=>call(src,'GetBlendShapeFrameVertices',0,0,Array(2),null,null));
});
test('a replacement mesh uses the GPU palette, quality setting, new frame deltas and remapped joints',()=>{
    const {s,src,render,bake,call}=sample();
    const swap=s.meshes.clone(src);
    render('set_sharedMesh',swap);
    const node=s.map[2],draw=()=>s.meshes.draws(node);
    const first=draw();
    assert.equal(first.length,2);assert.equal(first[0].skin.inverse[0][14],-1);
    const values=s.meshes.interleaved(first[0]);
    assert.equal(values.length%16,0);
    assert.equal(draw(),first);
    render('set_quality',1);
    assert.equal(draw()[0].skin.cap,1);
    const clone=s.call('Object','Instantiate',null,[s.component(s.map[1],'GameObject')]).$node;
    const cloneSkin=s.nodes.find(n=>n.parent===clone.id&&n.kind==='SkinnedMeshRenderer');
    assert.equal(s.meshes.draws(cloneSkin)[0].skin.cap,1);
    assert.notEqual(node.skin.bones[0],cloneSkin.skin.bones[0]);
    call(swap,'ClearBlendShapes');
    call(swap,'AddBlendShapeFrame','Lift',100,[v(2,0,0),v(),v(),v()],null,null);
    render('SetBlendShapeWeight',0,25);
    near(ar(draw()[0].mesh.vertices[0]),[1.5,1,0]);
    near(ar(bake(false).vertices[0]),[1.5,1,0]);
    near(ar(s.meshes.draws(cloneSkin)[0].mesh.vertices[0]),[1,1,0]);
    assert.equal(call(src,'GetBlendShapeName',0),'Twist');
    render('set_sharedMesh',null);
    assert.equal(draw().length,0);assert.equal(render('get_sharedMesh'),null);
    render('set_sharedMesh',src);
    assert.equal(draw().length,2);
});
test('writer errors leave the old mesh intact',()=>{
    const {s,src,bake,call}=sample();
    const old=bake(false),indices=old.parts;
    assert.throws(()=>call(src,'set_boneWeights',[{}]));
    assert.throws(()=>call(src,'AddBlendShapeFrame','Twist',100,src.vertices,null,null));
    assert.throws(()=>s.meshes.skins.bake(s.map[2],src,false));
    assert.equal(call(src,'get_vertexCount'),4);
    assert.equal(old.parts,indices);
});
test('Bind poses and variable influence streams are typed, borrowed and isolated per mesh',()=>{
    const {s,src,call}=sample();
    const views=mesh=>['GetBindposes','GetBonesPerVertex','GetAllBoneWeights'].map(k=>call(mesh,k));
    const [bind,counts,weights]=views(src),B=s.buffers;
    assert.deepEqual([bind,counts,weights].map(x=>x.block.stride),[64,1,8]);
    assert.deepEqual(Array.from(B.toArray(counts)),[1,1,2,2]);
    assert.equal(B.get(weights,0).$type,'BoneWeight1');
    assert.equal(B.get(bind,0).m03,3);
    const changed=B.get(weights,0);
    changed.weight=.2;
    assert.equal(B.get(weights,0).weight,1);
    assert.throws(()=>B.put(weights,0,changed));
    const copy=s.call('Object','Instantiate',null,[src]);
    const [poses,sizes,all]=views(copy);
    call(copy,'SetBoneWeights',B.toArray(counts),B.toArray(weights));
    assert.throws(()=>B.get(sizes,0));
    assert.throws(()=>B.get(all,0));
    assert.equal(B.get(weights,0).weight,1);
    assert.equal(B.get(poses,0).m03,3);
    call(copy,'SetBindposes',B.toArray(bind));
    assert.throws(()=>B.get(poses,0));
    const after=views(copy);
    B.dispose(after[0]);
    assert.equal(B.get(views(copy)[0],0).m03,3);
    s.meshes.destroy(copy);
    assert.throws(()=>B.get(after[2],0));
    assert.equal(B.get(bind,0).m03,3);
});
test('Variable influences use Unity normalization and keep all six joint indices',()=>{
    const {s,src,call}=sample(),B=s.buffers;
    const inputs=[[.27,.23,.19,.13,.11,.07],[.9,.1],[.55,.27,.18,0],[1]];
    const rows=inputs.flatMap(values=>values.map((weight,i)=>({boneIndex:5-i,weight:Math.fround(weight)})));
    const counts=inputs.map(group=>group.length);
    call(src,'SetBoneWeights',counts,rows);
    const before=call(src,'GetAllBoneWeights');
    const all=Array.from(B.toArray(before));
    assert.deepEqual(Array.from(B.toArray(call(src,'GetBonesPerVertex'))),[6,2,3,1]);
    assert.deepEqual(all.map(v=>v.boneIndex),[5,4,3,2,1,0,5,4,5,4,3,5]);
    assert.deepEqual(all.map(v=>Math.round(v.weight*65535)),
        [17694,15073,12452,8520,7209,4587,58982,6553,36045,17694,11796,65535]);
    const first=call(src,'get_boneWeights')[0];
    near([first.weight0,first.weight1,first.weight2,first.weight3],
        [.329258084,.2804853,.231712535,.158544078]);
    for(const malformed of [rows.slice(1),[...rows,rows[0]],[{...rows[0],weight:NaN},...rows.slice(1)]])
        assert.throws(()=>call(src,'SetBoneWeights',counts,malformed));
    assert.equal(B.get(before,0).boneIndex,5);
    call(src,'Clear');
    assert.throws(()=>B.get(before,0));
    assert.equal(call(src,'GetAllBoneWeights').size,0);
});
test('GPU stream layouts preserve variable influences and the four channel vertex representation',()=>{
    const {s,src,call}=sample();
    const values=[[.27,.23,.19,.13,.11,.07],[.81,.19],[1],[.6,.3,.1]];
    const rows=values.flatMap(group=>group.map((weight,i)=>({boneIndex:7-i,weight:Math.fround(weight)})));
    call(src,'SetBoneWeights',values.map(g=>g.length),rows);
    const get=size=>call(src,'GetBoneWeightBuffer',size);
    const words=buffer=>Array.from(new Uint32Array(buffer.data.buffer));
    const f=buffer=>Array.from(new Float32Array(buffer.data.buffer));
    assert.equal(call(src,'get_skinWeightBufferLayout'),255);
    const packed=get(255);
    assert.equal(packed.flags,17);
    assert.equal(packed.count,17);
    assert.deepEqual(words(packed).slice(0,11),[5,11,13,14,17,0x451e0007,0x3ae10006,0x30a40005,0x21480004,0x1c290003,0x11eb0002]);
    assert.deepEqual(words(get(1)),[7,7,7,7]);
    assert.equal(get(2).stride,16);
    assert.equal(get(4).stride,32);
    near(f(get(2)).slice(0,2),[.5399945,.4600055]);
    near(f(get(4)).slice(0,4),[.329258084,.2804853,.231712535,.158544078]);
    const stream=call(src,'GetVertexAttributeStream',13);
    assert.equal(call(src,'GetVertexAttributeFormat',13),8);
    assert.equal(call(src,'GetVertexAttributeFormat',12),4);
    const vertex=call(src,'GetVertexBuffer',stream);
    assert.equal(vertex.flags,17);
    assert.deepEqual(words(vertex).slice(0,4),[0x47ce544a,0x28963b51,0x00060007,0x00040005]);
    const again=get(255);
    s.compute.storage.release(again);
    assert.equal(packed.owner.live,true);
    call(src,'SetBoneWeights',[1,1,1,1],Array.from({length:4},()=>({boneIndex:0,weight:1})));
    assert.equal(packed.owner.live,false);
    assert.throws(()=>s.compute.storage.requireBuffer(packed));
    assert.equal(call(src,'get_skinWeightBufferLayout'),1);
    assert.throws(()=>get(255));
});
test('Blend streams share the sprite format including per-vertex offsets and per-frame IDs',()=>{
    const {s,src,call}=sample();
    const a=v(0,1,0),b=v(0,0,-1),z=v();
    call(src,'ClearBlendShapes');
    call(src,'AddBlendShapeFrame','Alpha',50,[a,z,b,z],null,null);
    call(src,'AddBlendShapeFrame','Alpha',100,[v(0,2,0),z,v(0,0,-2),z],null,null);
    call(src,'AddBlendShapeFrame','Beta',100,[z,v(1,0,0),z,v(0,0,1)],[a,v(1,0,0),b,v(0,0,1)],null);
    const perShape=call(src,'GetBlendShapeBuffer');
    const perVertex=call(src,'GetBlendShapeBuffer',1);
    const range=i=>call(src,'GetBlendShapeBufferRange',i);
    assert.equal(range(0).startIndex,0);assert.equal(range(0).endIndex,1);
    assert.equal(range(1).startIndex,2);assert.equal(range(1).endIndex,3);
    assert.deepEqual([perShape.count,perShape.stride,perVertex.count,perVertex.stride],[8,40,85,4]);
    const w=Array.from(new Uint32Array(perVertex.data.buffer));
    assert.deepEqual(w.slice(0,5),[5,35,45,75,85]);
    assert.deepEqual(w.filter((_,i)=>i%10===5),[0,1,2,2,0,1,2,2]);
    const positions=new Uint32Array(perShape.data.buffer);
    assert.deepEqual(Array.from(positions).filter((_,i)=>i%10===0),[0,2,0,2,0,1,2,3]);
    assert.throws(()=>call(src,'GetBlendShapeBuffer',2));
    call(src,'ClearBlendShapes');
    assert.throws(()=>s.compute.storage.requireBuffer(perShape));
    assert.throws(()=>call(src,'GetBlendShapeBuffer'));
});

test('raw skin edits preserve the legacy lanes, normalize the native view and retire changed buffers',()=>{
    const {s,out,call}=sample(),B=s.buffers;
    const layout=[[0,0,3,0],[12,0,4,1],[13,10,4,1]].map(([attribute,format,dimension,stream])=>({attribute,format,dimension,stream}));
    call(out,'SetVertexBufferParams',3,layout);
    const put=(words,to=0)=>s.call('Mesh','SetVertexBufferData',out,[words,0,to,words.length,1,0],null,null,'UInt32');
    const row=[0x3f000000,0,0x3e800000,0,0,1,2,3];
    put([...row,...row,...row]);
    const prev=call(out,'GetAllBoneWeights'),buf=call(out,'GetBoneWeightBuffer',4);
    assert.equal(B.get(prev,1).boneIndex,2);
    near([B.get(prev,0).weight,B.get(prev,1).weight],[2/3,1/3]);
    const old=call(out,'get_boneWeights')[0];
    near([old.weight0,old.weight1,old.weight2,old.weight3],[.5,0,.25,0]);
    assert.equal(old.boneIndex3,3);
    const raw=call(out,'GetVertexBuffer',1);
    assert.deepEqual([...new Uint32Array(raw.data.buffer)].slice(0,8),row);
    put([0x3e800000,0x3f000000,0x3e800000],8);
    assert.throws(()=>B.get(prev,0));
    for(const h of [buf,raw])assert.throws(()=>s.compute.storage.requireBuffer(h));
    const counts=call(out,'GetBonesPerVertex');
    near([0,1,2].map(i=>B.get(counts,i)),[2,3,2]);
    const weights=call(out,'GetAllBoneWeights');
    near([2,3,4].map(i=>B.get(weights,i).weight),[.25,.5,.25]);
    assert.throws(()=>put([0xffffffff],6));
    assert.equal(B.get(weights,1).boneIndex,2);
    assert.throws(()=>put([0x7f800000],2));
    const after=call(out,'GetVertexBuffer',1);
    assert.deepEqual([...new Uint32Array(after.data.buffer)].slice(0,8),row);
    call(out,'SetVertexBufferParams',2,layout.slice(0,1));
    assert.equal(call(out,'get_skinWeightBufferLayout'),0);
    assert.equal(call(out,'get_boneWeights').length,0);
    assert.throws(()=>B.get(counts,0));
});

test('readback follows completed draws in root space and only keeps history during motion passes',()=>{
    const {s,render}=sample();
    s.doc.skinBuffers=true;
    const n=s.map[2],root=s.map[3],other=s.map[4];
    const draw=s.meshes.skins.retain;
    const read=previous=>render(previous?'GetPreviousVertexBuffer':'GetVertexBuffer');
    const points=h=>[...new Float32Array(h.data.buffer)];
    assert.equal(read(false),null);
    assert.equal(render('get_skinnedMotionVectors'),1);
    assert.equal(render('get_forceMatrixRecalculationPerRender'),0);
    render('set_vertexBufferTarget',33);
    render('SetShaderUserValue',83);
    assert.equal(render('GetShaderUserValue'),83);
    root.projection={depthTextureMode:4};
    n.visible=true;
    draw();
    const a=read(false);
    assert.equal(a.stride,40);assert.equal(a.count,4);
    near(points(a).slice(0,3),[4,-1,1]);
    assert.equal(a.flags,49);
    other.p=v(0,1,0);
    render('SetBlendShapeWeight',0,50);
    draw();
    const b=read(false),before=read(true);
    assert.equal(b.flags,57);
    near(points(b).slice(0,3),[4,-.5,1]);
    near(points(before),points(a));
    render('set_skinnedMotionVectors',false);
    draw();
    assert.throws(()=>s.compute.storage.requireBuffer(a));
    assert.throws(()=>s.compute.storage.requireBuffer(before));
    near(points(read(false)),points(read(true)));
    n.dead=true;draw();
    assert.equal(read(false),null);
});

test('detached shapes keep a one-pose mesh in source space and reject a missing multi-joint rig',()=>{
    const {s,src,call,render,bake}=sample();
    const n=s.map[2],bones=render('get_bones');
    n.visible=true;s.doc.skinBuffers=true;
    s.meshes.skins.retain();
    const first=render('GetVertexBuffer');
    const local=src.vertices.map(p=>ar(p));
    render('set_bones',[]);
    assert.deepEqual(render('get_bones'),[]);
    assert.equal(s.meshes.skins.palette(n,src),false);
    assert.throws(()=>bake(false),/missing bone/);
    s.meshes.skins.retain();
    assert.equal(render('GetVertexBuffer'),null);
    assert.throws(()=>s.compute.storage.requireBuffer(first));
    render('set_bones',[bones[1]]);
    assert.equal(s.meshes.skins.palette(n,src),false);
    assert.throws(()=>bake(false),/missing bone/);
    render('set_bones',bones);
    assert.equal(s.meshes.skins.palette(n,src).inverse.length,2);
    const poses=call(src,'get_bindposes');
    const joint={weight0:1,weight1:0,weight2:0,weight3:0,boneIndex0:0,boneIndex1:0,boneIndex2:0,boneIndex3:0};
    call(src,'set_boneWeights',src.vertices.map(()=>({...joint})));
    call(src,'set_bindposes',poses.slice(0,1));
    render('set_bones',[]);
    assert.equal(s.meshes.skins.palette(n,src),null);
    assert.deepEqual(bake(false).vertices.map(p=>ar(p)),local);
    render('SetBlendShapeWeight',0,50);
    near(ar(bake(false).vertices[0]),[1,1.5,0]);
    assert.deepEqual(src.vertices.map(p=>ar(p)),local);
});

test('a partial typed overwrite cannot retroactively change lazy skin readback',()=>{
    const {s,src,render}=sample();
    s.doc.skinBuffers=true;
    const n=s.map[2],draw=s.meshes.skins.retain;
    n.visible=true;s.map[3].projection={depthTextureMode:4};
    const buffer=previous=>render(previous?'GetPreviousVertexBuffer':'GetVertexBuffer');
    const read=h=>[...new Float32Array(h.data.buffer)].slice(0,3);
    draw();
    // Delay the first read until the CPU has submitted a different position.
    const put=(values,to=0)=>s.call('Mesh','SetVertexBufferData',src,[values,0,to,values.length,0,0],null,null,'Single');
    put([3,4]);
    near(read(buffer(false)),[4,-1,1]);
    draw();
    near(read(buffer(false)),[6,2,1]);
    near(read(buffer(true)),[4,-1,1]);
    const current=buffer(false);
    const original=src.vertices;
    assert.throws(()=>put([1,Number.NaN]));
    assert.equal(src.vertices,original);
    near(ar(src.vertices[0]),[3,4,0]);
    near(read(current),[6,2,1]);
});

test('resizing after submission preserves normals and tangents on pending readback',()=>{
    const {s,src,call,render}=sample();
    s.doc.skinBuffers=true;
    s.map[2].visible=true;
    s.meshes.skins.retain();
    call(src,'set_vertices',[]);
    assert.equal(src.vertexCount,0);
    const submitted=render('GetVertexBuffer');
    assert.equal(submitted.count,4);
    assert.equal(submitted.stride,40);
    near([...new Float32Array(submitted.data.buffer)].slice(0,3),[4,-1,1]);
});

test('invalid joint declarations leave stream ownership, layout, poses and geometry untouched',()=>{
    const {src,s,call}=sample();
    const buffer=call(src,'GetVertexBuffer',0);
    const old=src.deformation,vertices=src.vertices;
    const layout=[[0,0,3,0],[12,0,2,1],[13,10,4,1]].map(([attribute,format,dimension,stream])=>({attribute,format,dimension,stream}));
    assert.throws(()=>call(src,'SetVertexBufferParams',32,layout),/joint/);
    assert.equal(src.vertices,vertices);
    assert.equal(src.deformation,old);
    assert.equal(src.vertexCount,4);
    assert.doesNotThrow(()=>s.compute.storage.requireBuffer(buffer));
});

test('Auto skins recover discarded weights on a quality change and explicit renderer caps stay local',()=>{
    const {s,bake,render}=sample(doc=>{
        doc.host={quality:{index:0,levels:[{skinWeights:1},{skinWeights:2}]}};
        doc.skinLimit=1;
        delete doc.nodes[1].skinQuality;
    });
    const q=(name,...args)=>s.call('QualitySettings',name,null,args);
    const node=s.map[2],cap=()=>s.meshes.draws(node)[0].skin.cap;
    rotate(s);
    const one=ar(bake(false).vertices[2]);
    assert.equal(render('get_quality'),0);
    q('SetQualityLevel',1,true);
    const two=ar(bake(false).vertices[2]);
    assert.notDeepEqual(two,one);
    assert.equal(cap(),2);
    q('set_skinWeights',1);
    near(ar(bake(false).vertices[2]),one);
    assert.equal(cap(),1);
    render('set_quality',2);
    q('SetQualityLevel',0,false);
    assert.equal(cap(),2);
    near(ar(bake(false).vertices[2]),two);
    render('set_quality',0);
    assert.equal(cap(),1);
    const clone=s.call('Object','Instantiate',null,[s.component(s.map[1],'GameObject')]).$node;
    const peer=s.nodes.find(n=>n.parent===clone.id&&n.kind==='SkinnedMeshRenderer');
    q('set_skinWeights',255);
    assert.equal(cap(),4);
    assert.equal(s.meshes.draws(peer)[0].skin.cap,4);
    near(ar(bake(false).vertices[2]),two);
});
