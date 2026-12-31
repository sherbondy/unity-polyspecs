import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const {v}=polyMath();
const pos=[0,0,3,0],col=[3,2,4,0],tex=[4,0,2,1];
const channels=(...rows)=>rows.map(([attribute,format,dimension,stream])=>({attribute,format,dimension,stream}));
const mesh=(s,m,name,args=[],fmt)=>s.call('Mesh',name,m,args,null,null,fmt);
const gpu=(s,h,name,args=[],fmt)=>s.call('GraphicsBuffer',name,h,args,null,null,fmt);
function setup(){
    const doc={v:1,mutableMeshes:[],buffers:true,meshBuffers:true,compute:{shaders:{}},types:{},
        nodes:[1,2,3].map(id=>({id,filter:true,kind:'MeshRenderer'}))};
    const s=polyScene(doc,[]);
    const n=s.map[1],other=s.map[2],child=s.map[3],api=s.meshes;
    const base=api.create('Triangle');
    mesh(s,base,'set_vertices',[[v(0,0,0),v(0,1,0),v(1,0,0)]]);
    mesh(s,base,'set_triangles',[[0,1,2]]);
    for(const row of [n,other,child])api.assign(row,base,false);
    const paint=api.create('Paint');
    mesh(s,paint,'SetVertexBufferParams',[3,channels(col)]);
    mesh(s,paint,'SetVertexBufferData',[[0xff00ff00,0xff00ff00,0xff00ff00],0,0,3,0,0],'UInt32');
    const overlay=(node,value)=>s.call('MeshRenderer','set_additionalVertexStreams',node.components.MeshRenderer,[value]);
    return {s,api,n,other,child,base,paint,overlay};
}

test('a renderer can add a channel without duplicating the filter or importing overlay topology',()=>{
    const {s,api,n,other,child,base,paint,overlay}=setup();
    overlay(n,paint);overlay(child,paint);
    const draw=api.draws(n)[0];
    assert.equal(draw.mesh.vertices,base.vertices);
    assert.equal(draw.data,api.draws(other)[0].data);
    assert.equal(draw.mesh.colors[2].g,1);
    assert.equal(base.colors.length,0);
    assert.equal(api.getMesh(n,false),base);
    assert.equal(mesh(s,paint,'GetVertexAttributeOffset',[0]),-1);
    assert.equal(mesh(s,paint,'GetVertexAttributeDimension',[0]),0);
    assert.equal(mesh(s,paint,'get_vertices').length,0);
    assert.equal(api.draws(n)[0],draw);
    const clone=s.call('Object','Instantiate',null,[n.components.GameObject]).$node;
    assert.equal(clone.vertexStream,paint);
    const single=api.getMesh(n,true);
    assert.notEqual(single,base);
    mesh(s,paint,'SetVertexBufferData',[[0xff0000ff],0,1,1,0,0],'UInt32');
    for(const node of [n,child,clone]){
        const now=api.draws(node)[0];
        assert.equal(now.mesh.colors[1].r,1);
        assert.equal(now.mesh.colors[2].g,1);
    }
    overlay(child,null);
    assert.equal(api.draws(child)[0].mesh,base);
    api.destroy(paint);
    assert.equal(paint.streamUsers.size,0);
    assert.equal(api.draws(clone)[0].mesh,base);
    assert.equal(api.draws(n)[0].mesh,single);
    assert.equal(base.users.size,3);
    assert.equal(api.draws(other)[0].mesh,base);
});

test('per-renderer position, normal, tangent and UV overrides follow shared mutations and base replacement',()=>{
    const {s,api,n,other,base,paint,overlay}=setup();
    mesh(s,paint,'set_vertices',[[v(1),v(2),v(3)]]);
    mesh(s,paint,'set_normals',[[v(1),v(0,1),v(0,0,-1)]]);
    mesh(s,paint,'set_tangents',[[1,2,3].map(x=>({x,y:0,z:0,w:1}))]);
    mesh(s,paint,'SetUVs',[0,[v(.25,.1,.75),v(.25,.4,.5),v(.5,.25,.25)]]);
    overlay(n,paint);
    const draw=api.draws(n)[0],data=api.interleaved(draw,true,true);
    assert.equal(data.length,3*18);
    assert.equal(data[0],1);assert.equal(data[3],1);assert.equal(data[6],.25);
    assert.equal(data[12],.75);assert.equal(data[14],1);assert.equal(data[17],-1);
    assert.equal(base.vertices[0].x,0);
    assert.equal(api.draws(other)[0].mesh.vertices[0].x,0);
    const copy=api.clone(base);
    mesh(s,copy,'set_vertices',[[...copy.vertices,v(9)]]);
    api.assign(n,copy,false);
    assert.equal(api.draws(n)[0].mesh,copy);
    mesh(s,copy,'set_vertices',[base.vertices]);
    assert.equal(api.draws(n)[0].mesh.vertices[0].x,1);
    api.release(n);assert(!paint.streamUsers.has(n));
});

test('typed writes respect element offsets, packed channels and independent stream strides',()=>{
    const {s,base:m}=setup();
    const x=(name,args=[],fmt)=>mesh(s,m,name,args,fmt);
    x('SetVertexBufferParams',[3,channels(pos,col,tex)]);
    const row=[16,'Row',[['x',0,'Single'],['y',4,'Single'],['z',8,'Single'],['argb',12,'UInt32']]];
    const rows=[1,2,3,4].map(k=>({x:k,y:-1,z:0,argb:0xff000000+(k<<8)}));
    x('SetVertexBufferData',[rows,1,0,3,0,0],row);
    x('SetVertexBufferData',[[0,0,1,1,.5,.5],0,0,6,1,0],'Single');
    x('SetVertexBufferData',[[.25],0,1,1,1,0],'Single');
    assert.equal(x('GetVertexBufferStride',[0]),16);assert.equal(x('GetVertexBufferStride',[1]),8);
    assert.equal(x('GetVertexAttributeStream',[4]),1);
    assert.equal(x('GetVertexAttributeOffset',[3]),12);
    assert.equal(x('get_vertexBufferCount'),2);
    assert.equal(x('get_colors32')[2].g,4);
    assert.equal(x('get_vertices')[0].x,2);assert.equal(x('get_uv')[0].y,.25);
    const list=[],short=new Array(1);
    assert.equal(x('GetVertexAttributes',[list]),3);
    assert.equal(x('GetVertexAttributes',[short],16),1);
    assert.equal(list[2].stream,1);
    assert.equal(s.call('Rendering.VertexAttributeDescriptor','GetHashCode',list[2],[]),4806012);
    assert.throws(()=>x('SetVertexBufferData',[[4,5],0,5,2,1],'Single'));
    assert.throws(()=>x('SetVertexBufferData',[[3,Infinity],0,0,2,0],'Single'));
    assert.equal(x('get_vertices')[0].x,2);
    assert.equal(x('get_uv')[2].y,.5);
    x('Clear',[1]);assert.equal(x('get_vertexBufferCount'),0);assert.equal(x('get_vertexAttributeCount'),3);
    x('Clear',[0]);assert.equal(x('get_vertexAttributeCount'),0);
});

test('raw index ranges retain nonzero offsets, baseVertex and independent submesh descriptors',()=>{
    const {s,api,n,base:m}=setup();
    const x=(name,args=[],fmt)=>mesh(s,m,name,args,fmt);
    x('set_vertices',[[v(-2),v(-1),v(0),v(1),v(2)]]);
    x('SetIndexBufferParams',[9,0]);
    x('SetIndexBufferData',[[0,1,2,2,1,0,1,2,3],0,0,9,0],'UInt16');
    const sm=(i,b)=>({indexStart:i,indexCount:3,topology:0,baseVertex:b});
    x('SetSubMeshes',[[sm(0,0),sm(3,2),sm(6,1)],1,2,0]);
    assert.equal(x('get_subMeshCount'),2);assert.equal(x('GetIndexStart',[0]),3);
    assert.equal(x('GetBaseVertex',[1]),1);
    assert.deepEqual(Array.from(x('GetTriangles',[0])),[4,3,2]);
    const r=x('GetSubMesh',[0]);assert.equal(r.firstVertex,0);
    assert.equal(r.baseVertex,2);
    const second=x('GetSubMesh',[1]);
    assert.deepEqual([second.firstVertex,second.vertexCount,second.baseVertex],[1,3,1]);
    assert.equal(second.bounds.center.x,1);
    assert.equal(r.vertexCount,3);assert.equal(r.bounds.size.x,2);assert.equal(r.bounds.center.x,1);
    r.bounds.size.x=34;assert.equal(x('GetSubMesh',[0]).bounds.size.x,2);
    assert.throws(()=>x('SetSubMesh',[0,sm(8,0),0]));
    assert.throws(()=>x('SetIndexBufferData',[[0,1,2,0,1,10],0,3,6,0],'UInt16'));
    assert.deepEqual(Array.from(x('GetIndices',[0,0])),[2,1,0]);
    x('SetSubMesh',[0,sm(3,2),0]);
    assert.deepEqual(Array.from(api.draws(n)[0].data.indices),[4,3,2]);
    const h=x('GetIndexBuffer');
    assert.equal(gpu(s,h,'get_count'),9);
    x('set_indexBufferTarget',[34]);assert.equal(gpu(s,h,'IsValid'),0);
    assert.equal(gpu(s,x('GetIndexBuffer'),'get_count'),10);
});

test('GPU buffer aliases affect drawing without leaking into the CPU mesh or surviving replacement',()=>{
    const {s,api,n,base,paint,overlay}=setup();
    overlay(n,paint);
    const colors=mesh(s,paint,'GetVertexBuffer',[0]);
    const again=mesh(s,paint,'GetVertexBuffer',[0]);
    assert.equal(gpu(s,colors,'get_bufferHandle').buffer.id,gpu(s,again,'get_bufferHandle').buffer.id);
    gpu(s,colors,'SetData',[[0xff0000ff],0,1,1],'UInt32');
    const target=[0,0,0];
    gpu(s,again,'GetData',[target],'UInt32');
    assert.deepEqual(target,[0xff00ff00,0xff0000ff,0xff00ff00]);
    gpu(s,colors,'Release');assert.equal(gpu(s,again,'IsValid'),1);
    assert.equal(paint.colors[1].r,0);assert.equal(api.draws(n)[0].mesh.colors[1].r,1);
    const index=mesh(s,base,'GetIndexBuffer');
    gpu(s,index,'SetData',[[2,1,0]],'UInt16');
    assert.deepEqual(Array.from(api.draws(n)[0].data.indices),[2,1,0]);
    assert.deepEqual(Array.from(mesh(s,base,'get_triangles')),[0,1,2]);
    mesh(s,paint,'SetVertexBufferData',[[0xff000000],0,2,1,0],'UInt32');
    assert.equal(gpu(s,again,'IsValid'),0);
    assert.throws(()=>gpu(s,again,'GetData',[target],'UInt32'));
    assert.equal(api.draws(n)[0].mesh.colors[1].r,0);
    api.destroy(base);
    assert.equal(gpu(s,index,'IsValid'),0);
    assert.equal(s.compute.storage.allocated,0);
});

test('points, strips and pairs survive base offsets, topology swaps and raw submesh writes',()=>{
    const {s,api,n,base:m}=setup();
    const x=(name,args=[],fmt)=>mesh(s,m,name,args,fmt);
    x('set_vertices',[Array.from({length:6},(_,i)=>v(i,i%3,1))]);
    for(const [mode,indices] of [[5,[0,3,2,4,1]],[3,[3,0,1,2]],[4,[0,1,2,4]],[2,[0,3,1,2]],[0,[0,1,3]]]){
        x('SetIndices',[indices,mode,0,1,1]);
        assert.equal(x('GetTopology',[0]),mode);
        assert.equal(x('GetSubMesh',[0]).topology,mode);
        assert.deepEqual(Array.from(x('GetIndices',[0,0])),indices);
        const draw=api.draws(n)[0];
        assert.equal(draw.data.mode??0,mode===2?0:mode);
        assert.deepEqual(Array.from(draw.data.indices),mode===2?[1,4,2,1,2,3]:indices.map(i=>i+1));
        assert(api.interleaved(draw,true).every(Number.isFinite));
    }
    const last=api.draws(n)[0];
    for(const [mode,indices] of [[3,[0,1,2]],[0,[0,1]],[2,[0,1,2]],[1,[0,1,2]],[8,[]],[5,[6]]])
        assert.throws(()=>x('SetIndices',[indices,mode,0]));
    assert.equal(api.draws(n)[0],last);
    x('SetIndexBufferParams',[8,0]);
    x('SetIndexBufferData',[[0,1,3,2,3,2,0,1],0,0,8,0],'UInt16');
    const desc=(topology,indexStart,indexCount)=>({topology,indexStart,indexCount,baseVertex:1});
    x('SetSubMeshes',[[desc(5,0,3),desc(3,3,2),desc(4,5,3)],0,3,0]);
    assert.deepEqual(Array.from(api.draws(n),d=>[d.data.mode,...d.data.indices]),[[5,1,2,4],[3,3,4],[4,3,1,2]]);
    assert.throws(()=>x('SetSubMesh',[1,desc(3,3,3),0]));
    assert.equal(x('GetIndexCount',[1]),2);
});

test('UInt32 streams split at primitive boundaries, repeating only a shared strip endpoint',()=>{
    const {s,api,n,base:m}=setup();
    const count=65540,indices=Array.from({length:count},(_,i)=>i);
    mesh(s,m,'set_indexFormat',[1]);
    mesh(s,m,'set_vertices',[indices.map(i=>v(i,0,0))]);
    for(const mode of [3,4,5]){
        mesh(s,m,'SetIndices',[indices,mode,0]);
        const pages=api.draws(n);
        assert.equal(pages.length,2);
        let cursor=0;
        for(const [j,{data}] of pages.entries()){
            assert.equal(data.mode,mode);
            if(mode===3)assert.equal(data.indices.length%2,0);
            if(mode===4&&j)cursor--;
            assert(data.source.length<=65535);
            assert(data.indices.every(i=>i<65535&&data.source[i]===cursor++));
        }
        assert.equal(cursor,count);
    }
});

test('native channels use Unity stride and byte layout, including nested fields and one-component UVs',()=>{
    const {s,base:m}=setup(),x=(name,args=[],fmt)=>mesh(s,m,name,args,fmt);
    const raw=(layout,items,start=0,size=items.length-start)=>{
        const view=s.buffers.borrow(items,typeof layout==='string'?4:layout[0]);
        return {layout,$meshSource:{...view,start,size}};
    };
    const pair=[8,'Cell',[['row',4,'Single'],['column',0,'Single']]];
    const trio=[12,'Coord',[['elevation',8,'Single'],['grid',0,pair]]];
    let entries=Array.from({length:6},(_,i)=>({grid:{row:-i,column:i},elevation:i+0.125}));
    const source=raw(trio,entries,1,5);
    x('SetVertices',[source,1,3,0],1);
    x('SetNormals',[source,0,3,0],1);
    entries[2].grid.row=9;
    assert.deepEqual(Array.from(x('get_vertices')),[2,3,4].map(i=>v(i,-i,i+.125)));
    assert.deepEqual(Array.from(x('get_normals')),[1,2,3].map(i=>v(i,-i,i+.125)));
    const block=raw('UInt32',[0x80402010,0x64010203,0xfffe0001]);
    x('SetColors',[block]);
    const rgba=x('get_colors32')[0];
    assert.deepEqual([rgba.r,rgba.g,rgba.b,rgba.a],[16,32,64,128]);
    assert.equal(x('GetVertexAttributeFormat',[3]),2);
    x('SetUVs',[6,raw('Single',[7,0.5,-1.5,2]),1,3,0],1);
    assert.equal(x('GetVertexAttributeDimension',[10]),1);
    assert.equal(x('GetVertexBufferStride',[0]),32);
    let list=[];
    x('GetUVs',[6,list],8);
    assert.deepEqual(list.map(t=>[t.x,t.y,t.z,t.w]),[[.5,0,0,0],[-1.5,0,0,0],[2,0,0,0]]);
    x('SetIndices',[raw([2,'Ix',[['id',0,'Int16']]],[4,2,0,1,5].map(id=>({id}))),1,3,0,0,0,0],1);
    assert.deepEqual(Array.from(x('GetIndices',[0])),[2,0,1]);
    const quad=[16,'Slot',[['base',0,trio],['weight',12,'Single']]];
    const data=raw(quad,entries.slice(0,3).map((base,i)=>({base,weight:i-.5})));
    x('SetTangents',[data]);
    x('SetColors',[data]);
    assert.equal(x('GetVertexAttributeFormat',[3]),0);
    assert.equal(x('get_colors')[2].a,1.5);
    assert.equal(x('get_tangents')[0].w,-.5);
});

test('native setters reject invalid strides, deleted views and ranges without changing geometry',()=>{
    const {s,base:m}=setup(),x=(name,args=[],fmt)=>mesh(s,m,name,args,fmt);
    const small={layout:'Byte',$meshSource:s.buffers.borrow([1,2,3],1)};
    const empty={layout:'UInt16',$meshSource:s.buffers.borrow([],2)};
    const before=x('get_vertices');
    const invalid=e=>e.$type==='System.ArgumentException',range=e=>e.$type==='System.ArgumentOutOfRangeException';
    for(const name of ['SetVertices','SetNormals','SetTangents','SetColors','SetIndices'])
        assert.throws(()=>x(name,[small]),invalid);
    assert.throws(()=>x('SetUVs',[1,empty]),invalid);
    assert.throws(()=>x('SetUVs',[8,empty]),range);
    const data={layout:'Single',$meshSource:s.buffers.borrow([1,2,3],4)};
    assert.throws(()=>x('SetUVs',[3,data,1,3],1),range);
    x('SetUVs',[3,data,3,0],1);
    data.$meshSource.block.live=false;
    assert.throws(()=>x('SetUVs',[4,data]));
    assert.deepEqual(x('get_vertices'),before);
    assert.deepEqual(Array.from(x('GetIndices',[0])),[0,1,2]);
});
