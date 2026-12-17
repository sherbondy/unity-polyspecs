import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';
const {v,copy}=polyMath();
function setup(){
    const s=polyScene({v:1,mutableMeshes:[],meshData:true,meshBuffers:true,buffers:true,nodes:[],types:{}},[]);
    const mesh=(n,m,...args)=>s.call('Mesh',n,m,args);
    const call=(x,n,args=[],layout)=>s.call(x.$type,n,x,args,null,null,layout);
    function triangle(name){
        const m=s.meshes.create(name);
        mesh('set_vertices',m,[v(0),v(0,1),v(1)]);
        mesh('set_triangles',m,[0,1,2]);
        return m;
    }
    const at=(a,i=0)=>call(a,'get_Item',[i]);
    const verts=x=>call(x,'GetVertexData',[0],'Single');
    const indices=x=>call(x,'GetIndexData',[],'UInt16');
    return {s,mesh,call,triangle,at,verts,indices};
}
test('Read-only mesh snapshots retain the source at acquisition and share view lifetimes',()=>{
    const {s,mesh,call,triangle,at,verts}=setup();
    const m=triangle('Reference'),snap=mesh('AcquireReadOnlyMeshData',null,m),alias=copy(snap);
    mesh('set_vertices',m,[v(3),v(4),v(5)]);
    const data=at(alias),a=verts(data),b=verts(at(snap));
    assert.equal(s.buffers.get(a,0),0);
    assert.equal(s.buffers.get(a,6),1);
    assert.throws(()=>s.buffers.put(b,0,42),/read.only/);
    assert.throws(()=>call(data,'set_subMeshCount',[2]),/snapshot/);
    assert.throws(()=>at(alias,1),/outside/);
    call(snap,'Dispose');
    assert.throws(()=>at(alias),/disposed/);
    assert.throws(()=>verts(data),/disposed/);
    for(const view of [a,b])assert.throws(()=>s.buffers.get(view,0),/storage|disposed/);
    assert.equal(m.vertices[0].x,3);
});
test('Replacing one stream invalidates its views without invalidating the index buffer',()=>{
    const {s,mesh,call,at,verts,indices}=setup();
    const holder=mesh('AllocateWritableMeshData',null,1),item=at(holder);
    const channels=[{attribute:0,format:0,dimension:3,stream:0}];
    call(item,'SetVertexBufferParams',[3,channels]);
    call(item,'SetIndexBufferParams',[3,0]);
    const i=indices(item),a=verts(item);
    s.buffers.put(i,1,2);
    s.buffers.put(a,8,3);
    assert.equal(s.buffers.get(verts(item),8),3);
    call(item,'SetVertexBufferParams',[5,channels]);
    assert.throws(()=>s.buffers.get(a,0),/storage|disposed/);
    assert.equal(s.buffers.get(i,1),2);
    assert.equal(s.buffers.count(verts(item)),15);
    call(holder,'Dispose');
    assert.throws(()=>s.buffers.get(i,0),/storage|disposed/);
});
test('A failed multi-mesh transfer never partially changes live geometry',()=>{
    const {s,mesh,call,at,triangle,verts,indices}=setup();
    const m=triangle('First'),n=triangle('Second');
    const holder=mesh('AllocateWritableMeshData',null,[m,n]);
    const vertices=verts(at(holder)),ix=indices(at(holder,1));
    s.buffers.put(vertices,0,37);
    s.buffers.put(ix,2,100);
    const apply=(...targets)=>mesh('ApplyAndDisposeWritableMeshData',null,holder,targets,0);
    assert.throws(()=>apply(m),/count/);
    assert.throws(()=>apply(m,null),/Null mesh/);
    assert.throws(()=>apply(m,n),/outside/);
    assert.equal(m.vertices[0].x,0);assert.equal(n.parts[0].indices[2],2);
    s.buffers.put(ix,2,1);
    apply(m,n);
    assert.equal(m.name,'First');
    assert.equal(m.vertices[0].x,37);assert.equal(n.parts[0].indices[2],1);
    assert.throws(()=>s.buffers.put(ix,1,42),/storage|disposed/);
    assert.throws(()=>call(holder,'Dispose'),/disposed/);
});
