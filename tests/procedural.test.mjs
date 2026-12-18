import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene,play,polyMath} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/meshes';
const ref=JSON.parse(readFileSync('Validation/Fixtures/meshes/reference.json','utf8'));
const {v,v2,euler}=polyMath();
const near=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,a+' != '+b);
function area(m){
    const ix=m.parts[0].indices;
    let sum=0;
    for(let i=0;i<ix.length;i+=3){
        const [a,b,c]=ix.slice(i,i+3).map(j=>m.vertices[j]);
        const t=((b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y))*.5;
        assert(t<0,'all triangles must face -Z');
        sum+=t;
    }
    return sum;
}
test('Procedural filter, copy, shape groups and tangent checks run through generated C#',()=>{
    for(const rate of [15,24,30,60,90,120]){
        const app=play(demo),s=app.state,probe=app.script('MeshProbe');
        app.tick(1,1/rate);
        assert.equal(probe.passed,ref.passed);assert.equal(ref.passed,14);
        const contour=probe.outline.$node.drawMesh.mesh;
        near(area(contour),ref.area,1e-5);
        near(contour.bounds.size.x,ref.size[0],.0001);
        near(contour.bounds.size.y,ref.size[1],.0001);
        const n=probe.editable.$node,draw=s.meshes.draws(n)[0],m=draw.mesh;
        assert.equal(m.vertexCount,ref.vertexCount);
        const data=s.meshes.interleaved(draw);
        for(const {i,point,normal,tangent,color,uv} of ref.samples){
            near(data[i*12],point[0]);
            const channels=[...normal.slice(0,2),-normal[2],...uv.slice(0,2),...color];
            for(let k=0;k<channels.length;k++)near(data[i*12+3+k],channels[k]);
            for(let k=0;k<3;k++)near(m.tangents[i]['xyz'[k]],tangent[k]);
        }
        const old=m.revision;
        app.tick(46,1/rate);
        assert.deepEqual(app.messages,[['mesh.ready','14'],['mesh.frames','14']]);
        assert.equal(m.revision,old+46);
        const after=s.meshes.draws(n)[0];
        assert.equal(after.data,draw.data);
        assert.notEqual(s.meshes.interleaved(after)[13],data[13]);
        assert.equal(probe.shared.$node.drawMesh.mesh.vertexCount,4);
    }
});
test('MeshFilter instances detach on edit, shared writes reach siblings, destroying a mesh releases all users',()=>{
    const app=play(demo),s=app.state;
    const filter=i=>s.component(s.map[i],'MeshFilter');
    const get=(i,k='sharedMesh')=>s.call('MeshFilter','get_'+k,filter(i),[]);
    const source=get(3);
    assert.equal(source,get(4));
    const points=s.call('Mesh','get_vertices',source,[]);points[1].x=2;
    assert.notEqual(source.vertices[1].x,2);
    s.call('Mesh','set_vertices',source,[points]);s.call('Mesh','RecalculateBounds',source,[]);
    assert.equal(get(4).vertices[1].x,2);near(s.map[3].bounds.size[0],2.15);
    const instance=get(3,'mesh');assert.notEqual(instance,source);assert.equal(instance,get(3));
    const clone=s.call('Object','Instantiate',null,[filter(3).$node.components.GameObject]);
    assert.equal(clone.$node.drawMesh.mesh,instance);
    s.call('Object','Destroy',null,[instance]);
    for(const n of [s.map[3],clone.$node]){assert.equal(n.drawMesh.mesh,null);assert(!n.dead)}
    assert.equal(get(4),source);
});
test('Wide procedural meshes split at triangle boundaries and retain source baseVertex',()=>{
    const s=polyScene({v:1,mutableMeshes:[],nodes:[{id:1,kind:'MeshRenderer',filter:true}]},[]);
    const n=s.map[1],m=s.call('MeshFilter','get_mesh',s.component(n,'MeshFilter'),[]);
    const call=(k,...a)=>s.call('Mesh',k,m,a);
    call('set_indexFormat',1);
    const points=Array.from({length:65544},(_,i)=>v(i,0,1));
    call('SetVertices',points);
    call('SetTriangles',points.slice(3).map((_,i)=>i),0,1,3);
    assert.equal(call('GetBaseVertex',0),3);
    const batches=s.meshes.draws(n);assert.equal(batches.length,2);
    let i=3;
    for(const draw of batches){
        const {indices,source}=draw.data;
        assert(source.length<=65535&&indices.length%3===0);
        const data=s.meshes.interleaved(draw);
        for(const j of indices)assert.equal(data[8*j],i++);
    }
    assert.equal(i,points.length);
    call('Clear');assert.equal(s.meshes.draws(n).length,0);
    call('set_vertices',points.slice(0,4));call('SetIndices',[0,1,2,3],2,0);
    assert.deepEqual(Array.from(call('get_triangles')),[0,1,2,0,2,3]);
    call('UploadMeshData',true);assert.equal(call('get_isReadable'),0);
    assert.throws(()=>call('get_vertices'));
    assert.equal(s.meshes.draws(n).length,1);
});
test('CustomCollider2D updates rebuild spatial queries and copy local records in body coordinates',()=>{
    const s=polyScene({v:1,shapes2D:true,mutableMeshes:[],values:true,polygons:true,world2D:{},nodes:[
        {id:1,p:[2,3,0],s:[2,3,1],q:Object.values(euler(0,0,90)),body:{d2:true,bodyType:2,kinematic:true},
            shapes:[{kind:'CustomCollider2D',d2:true,paths:[],custom:[],empty:true,center:[1,0,0]}]}]},[]);
    const c=s.component(s.map[1],'Collider2D'),g=s.call('PhysicsShapeGroup2D','.ctor',null,[]);
    const group=(k,...a)=>s.call('PhysicsShapeGroup2D',k,g,a);
    const set=(k,...a)=>s.call('CustomCollider2D',k,c,a);
    group('AddCircle',v2(1,0),.2);group('AddCapsule',v2(),v2(0,1),.3);
    set('SetCustomShapes',g);group('Clear');s.physics.step(.02);
    assert.equal(s.call('Collider2D','GetShapes',c,[g]),2);
    near(group('GetShape',0).radius,.6);
    near(group('GetShape',1).radius,.3);
    near(group('GetShapeVertex',0,0).x,4);near(group('GetShapeVertex',1,1).y,3);
    const ray=()=>s.call('Physics2D','Raycast',null,[v2(-2,7),v2(1,0),10]);
    near(ray().distance,3.4);
    set('ClearCustomShapes',0,1);
    assert.equal(ray().collider,null);
    set('ClearCustomShapes');
    assert.equal(set('get_customShapeCount'),0);
    assert.equal(s.call('Collider2D','CreateMesh',c,[0,0,1]),null);
});
test('Collider mesh uses rigidbody origin flags and keeps holes across both tessellation modes',()=>{
    const s=polyScene({v:1,mutableMeshes:[],nodes:[]},[]);
    const frame={pos:v(2,3),q:euler(0,0,90)},rect=(x,y,u,w)=>({p:[x,y,u,y,u,w,x,w],type:2,r:0});
    const records=[rect(-2,-2,2,-1),rect(-2,1,2,2),rect(-2,-1,-1,1),rect(1,-1,2,1)];
    for(const mode of [0,1]){
        const m=s.meshes.collider(records,frame,[0,0,mode]);
        near(area(m),-12);
        for(const p of [0,1])for(const r of [0,1]){
            const box=s.meshes.collider([rect(.5,-.5,1.5,.5)],frame,[p,r,mode]);
            near(box.bounds.center.x,2*p+1-r);near(box.bounds.center.y,3*p+r);
            assert.equal(box.vertexCount,4);near(area(box),-1);
        }
    }
});

// Four masks for XYZ and indices. A clear mask reuses the original bits.
function residualMesh(patch={}){
    const row={name:'Grid',n:3,format:0,layout:[[0,0,3,0]],flags:0,parts:[[3,0]],
        center:[.5,.5,0],size:[1,1,0],bytes:'AAAAAA==',basis:'grid',...patch};
    const packed=Buffer.alloc(40+14*3);
    packed.writeFloatLE(2,20);packed.writeFloatLE(2,24);
    packed.writeUInt16LE(32768,54);packed.writeUInt16LE(32768,70);
    const draw={v:packed.toString('base64'),i:Buffer.from([0,0,1,0,2,0]).toString('base64')};
    const doc={v:1,mutableMeshes:[row],nodes:[],meshes:{grid:draw}};
    return polyScene(doc,[],{bytes:s=>Buffer.from(s,'base64')});
}
test('Editable meshes restore original positions and index order independent of the draw buffer',()=>{
    const s=residualMesh(),a=s.meshes.load(0);
    assert.equal(a.vertices[1].x,1);assert.equal(a.vertices[2].y,1);
    assert.deepEqual([...a.parts[0].indices],[0,1,2]);
    a.vertices[1].x=400;
    assert.equal(s.meshes.load(0).vertices[1].x,400);
    s.meshes.unload(a);
    assert.equal(s.meshes.load(0).vertices[1].x,1);
    const encoded=Buffer.from([1,0,2,0,0,0,1,0,2,1]).toString('base64');
    const m=residualMesh({bytes:encoded}).meshes.load(0);
    assert.equal(m.vertices[1].x,1+2**-23);
    assert.deepEqual([...m.parts[0].indices],[0,2,1]);
});
test('Editable meshes without a draw asset round-trip signed zero and raw legacy streams',()=>{
    // X runs 0, -0, 0. Relative to the previous bits both sign flips fold to 0xffffffff.
    const deltas=[15,...[0,255,255,0,255,255,0,255,255,0,255,255],0,0,1,0,2,2];
    const legacy=Buffer.alloc(48);
    legacy.writeFloatLE(-0,12);legacy.writeInt32LE(1,40);legacy.writeInt32LE(2,44);
    for(const patch of [{basis:'',bytes:Buffer.from(deltas).toString('base64')},
        {basis:undefined,bytes:legacy.toString('base64')}]){
        const m=residualMesh(patch).meshes.load(0);
        assert.equal(m.vertices[1].x,-0);assert.equal(m.vertices[2].x,0);
        assert.deepEqual([...m.parts[0].indices],[0,1,2]);
    }
});
test('Invalid draw references, channels, sizes, masks and truncated or trailing planes fail before caching',()=>{
    for(const patch of [{basis:'gone'},{basis:0},{n:262145},{n:4},{flags:8},{parts:[[1572865,0]]},
        ...[[0,0,0],[0,0,0,0,0],[16,0,0,0],[1,0,0,0]].map(data=>({bytes:Buffer.from(data).toString('base64')}))]){
        const s=residualMesh(patch);
        assert.throws(()=>s.meshes.load(0),/Invalid editable mesh residuals/);
        assert.equal(s.meshes.pool[0],undefined);
    }
});

function colliderData(vertices,indices){
    const bytes=Buffer.alloc(8+vertices.length*4+indices.length*2);
    bytes.writeUInt32LE(vertices.length/2,0);
    bytes.writeUInt32LE(indices.length,4);
    let i=8;
    for(const value of vertices){bytes.writeFloatLE(value,i);i+=4}
    for(const index of indices){bytes.writeUInt16LE(index,i);i+=2}
    return bytes.toString('base64');
}
test('Captured collider topology follows the current physics body, respects flags and isolates writable copies',()=>{
    const points=[-.5,-1,1.5,-1,1.5,3,-.5,3],plain=[0,2,1,0,3,2],alt=[1,0,3,1,3,2];
    const saved={records:[[2,0,points.map(x=>x+.0000005)]],plain:0,delaunay:1};
    let reads=0;
    const s=polyScene({v:1,shapes2D:true,mutableMeshes:[],values:true,polygons:true,world2D:{},colliderMeshes:true,
        colliderTriangles:[colliderData(points,plain),colliderData(points,alt)],nodes:[
            {id:1,p:[3,6,0],q:Object.values(euler(0,0,90)),body:{d2:true,bodyType:2,kinematic:true},
                shapes:[{kind:'BoxCollider2D',d2:true,center:[.5,1,0],size:[2,4,1],triangulation:saved}]}]},
    [],{bytes:data=>{reads++;return Buffer.from(data,'base64')}});
    const n=s.map[1],c=s.component(n,'Collider2D');
    const mesh=(...args)=>s.call('Collider2D','CreateMesh',c,args);
    for(const p of [0,1])for(const r of [0,1])for(const d of [0,1]){
        const m=mesh(p,r,d);
        near(area(m),-8);
        assert.deepEqual([...m.parts[0].indices],d?alt:plain);
        near(m.bounds.center.x,(r?-1:.5)+p*3);near(m.bounds.center.y,(r?.5:1)+p*6);
        const edit=s.call('Mesh','get_vertices',m,[]);edit[1].x=11;
        s.call('Mesh','set_vertices',m,[edit]);
        s.call('Object','DestroyImmediate',null,[m]);
    }
    assert.equal(reads,8);
    s.call('Collider2D','set_offset',c,[v2(.75,1)]);
    near(mesh(0,0).bounds.center.x,.75);
    s.call('Collider2D','set_offset',c,[v2(.5,1)]);
    s.call('Transform','set_localScale',s.component(n,'Transform'),[v(2,1,1)]);
    near(area(mesh(0,0)),-8);
    s.call('Physics2D','SyncTransforms',null,[]);
    near(area(mesh(0,0)),-16);
    s.call('Transform','set_localScale',s.component(n,'Transform'),[v(1,1,1)]);
    s.call('Physics2D','SyncTransforms',null,[]);
    s.call('GameObject','SetActive',n.components.GameObject,[0]);
    assert.equal(mesh(0,0),null);assert.equal(reads,9);
    s.call('GameObject','SetActive',n.components.GameObject,[1]);
    near(area(mesh(0,0)),-8);assert.equal(reads,10);
    s.call('Rigidbody2D','set_simulated',s.component(n,'Rigidbody2D'),[0]);
    near(area(mesh(0,0)),-8);assert.equal(reads,11);
    s.call('Collider2D','set_enabled',c,[0]);
    assert.equal(mesh(0,0),null);
});
