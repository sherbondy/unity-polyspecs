import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';
const {v,v2,copy,q,color}=polyMath();
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,String(a)+' vs '+b);
function setup(){
    const s=polyScene({v:1,mutableMeshes:[],meshAssembly:true,meshBuffers:true,skinSources:true,meshData:true,
        buffers:true,nodes:[],types:{}},[]);
    const mesh=(name,m,...args)=>s.call('Mesh',name,m,args);
    const field=(x,name,...args)=>s.call('CombineInstance',name,x,args);
    function transform(x,y,z,pos=v()){
        const t=s.call('Matrix4x4','get_identity',null,[]);
        Object.assign(t,{m00:x,m11:y,m22:z,m03:pos.x,m13:pos.y,m23:pos.z});
        return t;
    }
    function make(full=true,base=0){
        const mesh1=s.meshes.create('test'),points=[v(-50,-3,-1),v(),v(2),v(0,2),v(4,4),v(2,3,1),v(1,4,1),v(100,100,100)];
        mesh('set_vertices',mesh1,points);
        mesh('set_subMeshCount',mesh1,2);
        mesh('SetIndices',mesh1,[3-base,1-base,2-base],0,0,1,base);
        mesh('SetIndices',mesh1,[6,2,4],0,1);
        if(full){
            mesh('set_normals',mesh1,points.map(()=>v(.8,.6,0)));
            mesh('set_tangents',mesh1,points.map(()=>q(-.6,.8,0,-1)));
            mesh('set_colors32',mesh1,points.map((_,i)=>color(21*i,33,55,240)));
            for(const k of [0,1,2,3])mesh('SetUVs',mesh1,k,points.map(p=>v2(p.x*.5,p.y*.5)));
            mesh('SetUVs',mesh1,7,points.map((p,i)=>q(p.x,p.y,30+i,5)));
        }
        return mesh1;
    }
    const target=s.meshes.create('Result');
    const a={mesh:make(),transform:transform(3,4,2,v(1,2,3)),lightmapScaleOffset:q(4,3,.4,.5),realtimeLightmapScaleOffset:q(.5,2,.7,.8)};
    const b={mesh:a.mesh,transform:transform(-2,3,1),subMeshIndex:1};
    return {s,mesh,field,transform,make,target,a,b};
}
test('CombineInstance copies value fields, retains the source Mesh and has CLR defaults',()=>{
    const {s,field,a}=setup(),x=s.zero('CombineInstance');
    assert.equal(field(x,'get_mesh'),null);
    assert.equal(field(x,'get_subMeshIndex'),0);
    assert.equal(field(x,'get_transform').m33,0);
    assert.equal(field(x,'get_realtimeLightmapScaleOffset').w,0);
    for(const [key,value] of Object.entries(a))field(x,'set_'+key,value);
    const y=copy(x);a.transform.m01=55;
    field(y,'set_subMeshIndex',1);
    field(y,'set_lightmapScaleOffset',q(2,2,.1,.2));
    field(y,'get_transform').m01=3;
    assert.equal(field(x,'get_mesh'),a.mesh);
    assert.equal(field(y,'get_mesh'),a.mesh);
    assert.equal(field(x,'get_subMeshIndex'),0);
    assert.equal(field(y,'get_transform').m01,0);
    assert.equal(field(x,'get_lightmapScaleOffset').x,4);
});
test('CombineMeshes resolves submesh spans, mirrored transforms, UV offsets and missing channels',()=>{
    const {mesh,make,target,a,b}=setup();
    mesh('set_indexFormat',target,1);
    mesh('CombineMeshes',target,[a,b],0,1,1);
    assert.equal(mesh('get_vertexCount',target),8);
    assert.equal(mesh('get_subMeshCount',target),2);
    assert.equal(mesh('get_indexFormat',target),1);
    assert.deepEqual([...mesh('GetIndices',target,0)],[2,0,1]);
    assert.deepEqual([...mesh('GetIndices',target,1)],[5,3,7]);
    assert.equal(mesh('GetSubMesh',target,1).firstVertex,3);
    assert.equal(mesh('GetSubMesh',target,1).vertexCount,5);
    assert.deepEqual(target.bounds.min,v(-8,0,0));
    assert.deepEqual(target.bounds.max,v(7,12,3));
    near(target.normals[0].x,.8715755);near(target.normals[3].x,-.8944272);
    near(target.tangents[0].y,.8715755);near(target.tangents[3].x,.4472136);
    assert.equal(target.tangents[0].w,-1);assert.equal(target.tangents[3].w,1);
    near(target.uv2[1].x,4.4);near(target.uv3[2].y,2.8);
    assert.deepEqual(target.uv8[3],q(2,0,32,5));
    assert.equal(mesh('get_colors32',target)[7].r,126);
    assert.equal(mesh('GetVertexAttributeFormat',target,3),2);
    mesh('CombineMeshes',target,[a,{mesh:make(false)},b],1,0);
    assert.deepEqual(target.normals[4],v(0,1,0));
    assert.deepEqual(target.tangents[3],q(1,0,0,1));
    assert.deepEqual(target.colors[3],color());
    assert.deepEqual(target.uv8[3],q(0,0,0,0));
    assert.deepEqual(target.vertices[1],v(2));
    assert.deepEqual([...mesh('get_triangles',target)],[2,0,1,5,3,4,8,6,10]);
    assert.deepEqual(target.tangents[7],q(-.6,.8,0,-1));
    assert.deepEqual(a.mesh.vertices[0],v(-50,-3,-1));
});
test('Base vertices, quads, empty sources, invalid selection and a failed combination',()=>{
    const {mesh,target,make,transform}=setup(),x=make(false,1),y=make(false);
    mesh('SetIndices',y,[1,2,3,4],2,0);
    const a={mesh:x,transform:transform(1,1,1)},b={mesh:y,transform:transform(1,1,1)};
    mesh('CombineMeshes',target,[a,null,b,{}, {...b,subMeshIndex:42}]);
    assert.equal(target.vertexCount,7);
    assert.deepEqual([...mesh('get_triangles',target)],[2,0,1,3,4,5,3,5,6]);
    assert.deepEqual(target.vertices[0],v());
    mesh('UploadMeshData',y,1);
    assert.throws(()=>mesh('CombineMeshes',target,[a,b]),/Read\/Write/);
    assert.equal(target.vertexCount,7);
    mesh('CombineMeshes',target,[{mesh:target,transform:a.transform}]);
    assert.equal(target.vertexCount,7);
    mesh('CombineMeshes',target,[],0);
    assert.equal(target.vertexCount,0);assert.equal(target.parts.length,0);
    mesh('CombineMeshes',target,[]);
    assert.equal(target.parts.length,1);
});
test('OptimizeReorderVertexBuffer preserves bind data, sparse frames, shared vertices and bounds',()=>{
    const {mesh,a}=setup(),x=a.mesh;
    const deltas=x.vertices.map((_,i)=>i===0||i===3?v(i+1,0,0):v());
    const weights=x.vertices.map((_,i)=>({boneIndex0:i,weight0:1,boneIndex1:i+1,weight1:0,boneIndex2:0,boneIndex3:0,weight2:0,weight3:0}));
    mesh('set_boneWeights',x,weights);
    mesh('AddBlendShapeFrame',x,'Lift',100,deltas,null,null);
    const original=x.vertices.slice(),bounds=x.bounds;
    mesh('OptimizeIndexBuffers',x);
    mesh('OptimizeReorderVertexBuffer',x);
    assert.equal(x.vertexCount,5);
    assert.deepEqual([...x.vertices],[3,1,2,6,4].map(i=>original[i]));
    assert.deepEqual([...mesh('GetIndices',x,0)],[0,1,2]);
    assert.deepEqual([...mesh('GetIndices',x,1)],[3,2,4]);
    assert.deepEqual([...mesh('get_boneWeights',x).map(b=>b.boneIndex0)],[3,1,2,6,4]);
    assert.equal(mesh('get_boneWeights',x)[4].boneIndex1,5);
    assert.deepEqual(x.bounds,bounds);
    assert.deepEqual(x.uv8[0],q(0,2,33,5));
    const delta=x.vertices.map(()=>v());
    mesh('GetBlendShapeFrameVertices',x,0,0,delta,null,null);
    assert.deepEqual([...delta],[v(4),v(),v(),v(),v()]);
    mesh('Optimize',x);
    assert.deepEqual([...x.vertices],[3,1,2,6,4].map(i=>original[i]));
});
test('UV measurements use triangle and UV areas, the requested threshold and cached channels',()=>{
    const {mesh,target:x}=setup();
    mesh('set_vertices',x,[v(),v(2),v(0,3),v(0,0,2)]);
    mesh('set_triangles',x,[0,1,2,0,1,3]);
    mesh('set_uv',x,[v2(),v2(1),v2(0,1),v2(0,-2)]);
    for(const n of ['uv2','uv3'])mesh('set_'+n,x,x.uv.map(p=>v2(p.x*.25,p.y*.25)));
    const metrics=()=>[0,1,2,7].map(i=>mesh('GetUVDistributionMetric',x,i));
    assert.deepEqual(metrics(),[1,1,1,1]);
    mesh('RecalculateUVDistributionMetric',x,0);
    assert.deepEqual(metrics(),[6,1,1,1]);
    for(const [t,u,w] of [[0,6,96],[.1,6,1],[.5,6,1],[.51,2,1],[1,2,1],[1.1,1,1],[10,1,1]]){
        mesh('RecalculateUVDistributionMetrics',x,t);assert.deepEqual(metrics(),[u,w,1,1]);
    }
});
test('Vertex reorder keeps player descriptor timing and author bounds on sparse submeshes',()=>{
    const {mesh,a}=setup(),x=a.mesh;
    const bounds={center:v(0,3),size:v(12,18)};
    mesh('set_bounds',x,bounds);
    const expected=mesh('get_bounds',x);
    mesh('OptimizeReorderVertexBuffer',x);
    assert.deepEqual(mesh('get_bounds',x),expected);
    const first=mesh('GetSubMesh',x,0);
    assert.equal(first.firstVertex,0);
    assert.equal(first.vertexCount,3);
    assert.deepEqual(first.bounds.center,v(-24,-1.5,-.5));
    assert.deepEqual(x.vertices[0],v(0,2));
    assert.deepEqual(x.vertices[1],v());
});
test('Triangle optimization improves cache locality and respects LOD, shared and unused ranges',()=>{
    const {mesh,target:x}=setup();
    const points=Array.from({length:120},(_,i)=>v(i%10,Math.floor(i/10),0));
    const raw=[];
    for(let offset=0;offset<8;offset++)for(let row=0;row<10;row++){
        const first=row*10+offset;
        raw.push(first,first+1,first+10,first+10,first+1,first+11);
    }
    const faces=a=>{
        const out=[];
        for(let i=0;i<a.length;i+=3)out.push(a.slice(i,i+3).join());
        return out.sort();
    };
    const misses=a=>{
        const cache=[];let n=0;
        for(const id of a){
            const i=cache.indexOf(id);
            if(i>=0)cache.splice(i,1);else n++;
            cache.unshift(id);cache.length=Math.min(16,cache.length);
        }
        return n;
    };
    const level0={indexStart:0,indexCount:raw.length};
    const level1={indexStart:raw.length+3,indexCount:raw.length};
    const indices=raw.concat([0,119,77],raw.slice().reverse());
    mesh('set_vertices',x,points);
    mesh('set_triangles',x,indices);
    x.parts[0].lods=[level0,{...level1,indexStart:raw.length-3}];
    mesh('OptimizeIndexBuffers',x);
    assert.deepEqual([...x.parts[0].indices],indices);
    x.parts[0].lods=[level0,level1];
    mesh('OptimizeIndexBuffers',x);
    const next=[...x.parts[0].indices];
    for(const {indexStart:s,indexCount:n} of x.parts[0].lods){
        const before=indices.slice(s,s+n),after=next.slice(s,s+n);
        assert.deepEqual(faces(before),faces(after));
        assert(misses(after)<misses(before));
    }
    assert.deepEqual(next.slice(raw.length,level1.indexStart),[0,119,77]);
    assert.deepEqual([...x.vertices],points);
});
test('Released data and damaged inputs fail before changing existing mesh buffers',()=>{
    const {mesh,a,b,make}=setup(),x=make();
    const snapshot=()=>JSON.stringify([x.vertices,x.parts,x.bounds,x.uv]);
    const before=snapshot();
    mesh('UploadMeshData',a.mesh,1);
    assert.throws(()=>mesh('CombineMeshes',x,[{mesh:make()},a]),/Read\/Write/);
    assert.equal(snapshot(),before);
    assert.throws(()=>mesh('Optimize',a.mesh),/readable/);
    const z=make(false);
    z.parts[1].indices[2]=400;
    assert.throws(()=>mesh('CombineMeshes',x,[{...b,mesh:z}]),/outside/);
    assert.equal(snapshot(),before);
    z.$dead=true;
    mesh('CombineMeshes',x,[{mesh:z},{mesh:make(false)}],true,false);
    assert.equal(x.vertexCount,3);
});

test('CombineMeshes reverses the full triangle view of mirrored quads and skips guide indices',()=>{
    const {mesh,make,transform,target}=setup();
    const parts=[];
    for(const mode of [0,2,3,4,5]){
        const source=make(false);
        mesh('set_subMeshCount',source,1);
        mesh('SetIndices',source,mode===0?[0,1,2,0,2,3]:mode===4?[0,1,2,3,0]:
            mode===5?[0,1,2,3,4]:[0,1,2,3],mode,0);
        parts.push({mesh:source,subMeshIndex:0,transform:transform(-1,1,1)});
    }
    const triangles=[3,2,0,2,1,0,7,6,4,6,5,4];
    for(const merge of [0,1]){
        mesh('CombineMeshes',target,parts,merge,1);
        assert.equal(target.vertexCount,21);
        assert.equal(mesh('get_subMeshCount',target),merge?1:5);
        assert.deepEqual([...mesh('get_triangles',target)],triangles);
        if(!merge)for(const i of [2,3,4]){
            assert.equal(mesh('GetTopology',target,i),0);
            assert.equal(mesh('GetIndices',target,i).length,0);
        }
    }
});
