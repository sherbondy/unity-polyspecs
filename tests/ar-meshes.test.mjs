import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v}=polyMath(),sub='XR.XRMeshSubsystem';
const get=(o,key)=>o['<'+key+'>k__BackingField'];
const key=x=>get(x,'MeshId');
const state=x=>get(x,'ChangeState');
const status=x=>get(x,'Status');
function frame(changes={}){
    return {positions:new Float32Array([0,0,0,100,0,0,0,100,0]),
        normals:new Float32Array([0,0,1,0,0,1,0,0,1]),indices:new Uint16Array([0,1,2]),
        basis:{origin:v(1,2,3),x:v(.01,0,0),y:v(0,.01,0),z:v(0,0,-.01)},...changes};
}
function scene(enabled=true){
    const commands=[],queue=[],results=[],logs=[];
    const provider={available:enabled,scan:()=>queue.shift(),configure:on=>commands.push(on),
        reset:()=>commands.push('reset'),close:()=>commands.push('close')};
    const s=polyScene({v:1,types:{},collections:true,buffers:true,guids:true,int64:true,
        ar:{meshes:true},valueContracts:true,mutableMeshes:[],collisionMeshes:[],cooking:true,
        nodes:[{id:1,name:'Surface'}]},[],{
        log:text=>logs.push(text),environment:{meshes:provider,tracking:()=>({state:7,reason:0})}});
    const services=(type=sub,descriptor=false)=>{
        const list=[1];
        s.call('SubsystemManager',descriptor?'GetSubsystemDescriptors':'GetSubsystems',null,[list],type);
        return list;
    };
    const x=services()[0];
    const act=(name,...args)=>s.call(sub,name,x,args);
    const run=(name,target=x)=>s.call('IntegratedSubsystem',name,target,[]);
    const mesh=s.call('Mesh','.ctor',null,[]);
    const tick=data=>{queue.push(data);s.tick(.02)};
    const infos=()=>{
        const list=['stale'];
        assert.equal(act('TryGetMeshInfos',list),run('get_running'));
        return list;
    };
    const begin=(id,collider=null,flags=1,...opts)=>act('GenerateMeshAsync',id,mesh,collider,flags,
        {$nativeDelegate:answer=>results.push(answer)},...opts);
    function start(data=frame()){
        run('Start');tick(data);
        const [row]=infos();
        assert.equal(state(row),0);
        return key(row);
    }
    return {s,x,services,run,act,infos,begin,mesh,tick,start,results,provider,commands,logs};
}

test('XR meshing discovery and ownership reflect support and the live integrated subsystem',()=>{
    const missing=scene(false);
    assert.equal(missing.services().length,0);
    assert.equal(missing.services(sub+'Descriptor',true).length,0);
    assert.deepEqual(missing.commands,[]);
    const {services,s,x,run,commands,infos}=scene();
    const [d]=services('IntegratedSubsystemDescriptor`1<'+sub+'>',true);
    assert.equal(s.call('IntegratedSubsystemDescriptor','get_id',d,[]),'PolySpecs-Mesh');
    assert.equal(services('ISubsystem')[0],x);
    assert.equal(services('IntegratedSubsystem`1<XR.XRInputSubsystemDescriptor>').length,0);
    assert.equal(run('get_running'),0);
    assert.equal(infos().length,0);
    const create=()=>s.call('IntegratedSubsystemDescriptor`1','Create',d,[]);
    assert.equal(create(),x);
    run('Start');run('Start');
    assert.equal(run('get_running'),1);
    run('Stop');run('Stop');
    assert.deepEqual(commands,[true,false]);
    run('Destroy');
    assert.equal(services().length,0);
    const fresh=create();
    assert.notEqual(fresh,x);
    assert.equal(services()[0],fresh);
    assert.throws(()=>run('Start'),e=>e.$type==='System.InvalidOperationException');
});

test('one aggregate mesh retains its ID, coalesces changes and retires once',()=>{
    const {s,start,infos,act,tick}=scene();
    const id=start();
    assert.equal(id.$type,'XR.MeshId');
    assert.ok(id.m_SubId1);
    assert.equal(state(infos()[0]),3);
    const a=act('GetUpdatedMeshTransforms',2);
    assert.equal(s.buffers.count(a),1);
    const item=s.buffers.get(a,0);
    assert.equal(key(item).m_SubId1,id.m_SubId1);
    assert.equal(get(item,'Scale').x,1);
    assert.equal(get(item,'Rotation').w,1);
    assert.ok(get(item,'Timestamp')>0);
    s.buffers.dispose(a);
    const b=act('GetUpdatedMeshTransforms',2);
    assert.equal(s.buffers.count(b),0);s.buffers.dispose(b);
    tick(frame());tick(frame());
    const edit=infos()[0];
    assert.equal(state(edit),1);
    assert.equal(key(edit).m_SubId1,id.m_SubId1);
    tick(null);tick(null);tick(frame());
    const pair=infos();
    assert.deepEqual(pair.map(state),[2,0]);
    assert.notEqual(key(pair[1]).m_SubId1,id.m_SubId1);
    tick(null);assert.equal(state(infos()[0]),2);
    assert.equal(infos().length,0);
    tick(frame());tick(null);assert.equal(infos().length,0);
    assert.throws(()=>act('TryGetMeshInfos',null),e=>e.$type==='System.ArgumentNullException');
});

test('generation commits mesh topology, reflected winding, normals, bounds and physics to one revision',()=>{
    const {s,start,begin,mesh,tick,results}=scene();
    const add=kind=>s.call('GameObject','AddComponent',s.component(s.map[1],'GameObject'),[],kind);
    const filter=add('MeshFilter'),collider=add('MeshCollider');
    s.call('MeshFilter','set_sharedMesh',filter,[mesh]);
    const id=start();
    begin(id,collider,15,1);
    assert.equal(mesh.vertexCount,0);
    assert.equal(results.length,0);
    tick();
    const r=results[0];
    assert.equal(status(r),0);
    assert.equal(get(r,'Attributes'),1);
    assert.equal(get(r,'Mesh'),mesh);
    assert.equal(get(r,'MeshCollider'),collider);
    assert.equal(get(r,'Timestamp'),20000000);
    assert.equal(mesh.vertexCount,3);
    assert.deepEqual(Array.from(mesh.parts[0].indices),[0,2,1]);
    assert.deepEqual([...mesh.vertices].map(p=>[p.x,p.y,p.z]),[[1,2,3],[2,2,3],[1,3,3]]);
    assert.equal(mesh.normals[1].z,-1);
    assert.equal(mesh.bounds.center.x,1.5);
    assert.equal(mesh.bounds.size.y,1);
    assert.equal(s.call('MeshCollider','get_sharedMesh',collider,[]),mesh);
    assert.equal(collider.shape.cooked.points[2].y,3);
    assert.equal(s.call('MeshFilter','get_sharedMesh',filter,[]),mesh);
    tick(frame({normals:null}));
    begin(id,null,0);tick();
    assert.equal(get(results[1],'Attributes'),0);
    assert.equal(mesh.normals.length,0);
});

test('generation has explicit duplicate, stale and canceled states and skips unreadable observations',()=>{
    const {start,begin,mesh,tick,results,run,logs,infos}=scene();
    const id=start();
    begin(id);begin(id);
    tick();
    assert.deepEqual(results.map(status),[2,0]);
    const revision=mesh.revision;
    for(const input of [{indices:[0,1,3]},{indices:[2,1]},{positions:[NaN,0,0,1,2,3,4,5,6]}]){
        tick(frame(input));begin(id);tick();
        assert.equal(status(results.at(-1)),4);
        assert.equal(mesh.revision,revision);
    }
    assert.ok(logs.filter(l=>l.includes('XR mesh generation:')).length>=3);
    tick(frame());begin(id);tick(null);
    assert.equal(status(results.at(-1)),3);
    begin(id);tick();
    assert.equal(status(results.at(-1)),1);
    assert.equal(state(infos()[0]),2);
    const second=start();
    begin(second);run('Stop');tick();
    assert.equal(status(results.at(-1)),3);
    assert.equal(mesh.revision,revision);
});

test('a changing reconstruction cannot splice two updates during multi-frame generation',()=>{
    const {start,begin,mesh,tick,results}=scene();
    const p=new Float32Array(4001*3);p[3000]=100;p[12001]=100;
    const id=start(frame({positions:p,indices:new Uint32Array([0,1000,4000]),normals:null}));
    begin(id);tick(frame());
    assert.equal(mesh.vertexCount,0);
    tick();
    assert.deepEqual(results.map(status),[0]);
    assert.equal(mesh.vertexCount,4001);
    assert.equal(mesh.vertices[4000].y,3);
    begin(id);tick();
    assert.equal(mesh.vertexCount,3);
    assert.ok(get(results[1],'Timestamp')>get(results[0],'Timestamp'));
});

test('settings expose provider limitations and suspension releases tracking',()=>{
    const {s,x,act,start,commands,tick,run,provider}=scene();
    const id=start();
    act('set_meshDensity',.125);assert.equal(act('get_meshDensity'),.125);
    act('set_submeshClassificationEnabled',1);assert.equal(act('get_submeshClassificationEnabled'),0);
    assert.equal(act('SetBoundingVolume',v(),v(3,3,3)),0);
    const dst={n:12,i:1,c:1};
    assert.equal(act('TryGetSubmeshClassifications',id,2,s.ref(dst,'n'),s.ref(dst,'i'),s.ref(dst,'c')),0);
    assert.equal(dst.n,0);
    for(const list of [dst.i,dst.c])
        assert.equal(s.buffers.call('Unity.Collections.NativeArray`1','get_IsCreated',list,[],0,4),0);
    s.pause(true);assert.equal(run('get_running'),0);
    s.pause(false);tick();assert.equal(run('get_running'),1);
    provider.available=false;tick();
    assert.equal(run('get_running'),0);
    assert.deepEqual(commands,[true,false,true,false]);
    s.ar.close();s.ar.close();
    assert.equal(commands.at(-1),'close');
});

import {readFileSync} from 'node:fs';
function source(){
    const code=readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/lensMeshes.js',import.meta.url),'utf8');
    const F=new Function('vec3','MeshTopology',code+';return polyLensMeshes;');
    function V(x,y,z){Object.assign(this,{x,y,z})}
    const api={vertexCount:3,faceCount:1,useNormals:false,enableWorldMeshesTracking:false};
    const options={enableWorldMeshesTracking:false};
    const mesh={control:api,topology:0,reads:0,
        getVertexDataForAttribute(key){this.reads++;return key==='position'?this.data:frame().normals},
        data:frame().positions,getIndexBuffer:()=>frame().indices};
    const callbacks=new Map(),reports=[];
    const device={worldTrackingCapabilities:{sceneReconstructionSupported:true},worldOptions:options};
    const script={environment:mesh,createEvent(k){return {k,bind(fn){callbacks.set(k,fn)}}},removeEvent(e){callbacks.delete(e.k)}};
    const coords={from:p=>v(1+p.x/100,2+p.y/100,3-p.z/100)};
    const open=()=>F(V,{Triangles:0})(polyMath(),coords,script,device,l=>reports.push(l));
    return {options,api,device,mesh,callbacks,reports,script,open};
}

test('Lens reconstruction batches changes, handles reset and restores world options on teardown',()=>{
    const {open,mesh,callbacks,api,options,reports}=source();
    const host=open();
    assert.equal(host.available,true);
    assert.equal(host.scan(0),undefined);
    assert.equal(host.configure(true),true);
    assert.ok(options.enableWorldMeshesTracking&&api.useNormals&&api.enableWorldMeshesTracking);
    assert.equal(callbacks.size,4);
    const data=host.scan(0);
    assert.equal(data.basis.origin.x,1);
    assert.equal(data.basis.z.z,-.01);
    assert.equal(data.positions.length,9);
    assert.equal(mesh.reads,2);
    assert.equal(host.scan(1),undefined);
    assert.equal(mesh.reads,2);
    for(let i=0;i<80;i++)callbacks.get('WorldTrackingMeshesUpdatedEvent')();
    assert.equal(host.scan(1.05),undefined);
    assert.ok(host.scan(1.2));
    assert.equal(mesh.reads,4);
    callbacks.get('WorldTrackingResetEvent')();
    assert.equal(host.scan(1.21),null);
    api.faceCount=api.vertexCount=0;
    assert.equal(host.scan(1.3),undefined);
    api.faceCount=1;api.vertexCount=3;
    assert.ok(host.scan(2));
    api.faceCount=api.vertexCount=0;
    assert.equal(host.scan(3),null);
    assert.equal(host.scan(4),undefined);
    host.close();host.close();
    assert.equal(host.available,false);
    assert.equal(options.enableWorldMeshesTracking,false);
    assert.equal(api.enableWorldMeshesTracking,false);
    assert.equal(api.useNormals,false);
    assert.equal(callbacks.size,0);
    assert.equal(reports.length,0);
});

test('Lens readback never substitutes geometry when a buffer changes length, disappears or exceeds the budget',()=>{
    const {open,mesh,api,options,reports,callbacks}=source();
    options.enableWorldMeshesTracking=true;
    const host=open();
    host.configure(true);
    api.vertexCount=262145;
    assert.equal(host.scan(0),undefined);
    assert.equal(mesh.reads,0);
    api.vertexCount=3;
    const data=mesh.data;
    mesh.data=new Float32Array(2);
    assert.equal(host.scan(1),undefined);
    mesh.data=data;
    assert.ok(host.scan(2));
    callbacks.get('WorldTrackingMeshesUpdatedEvent')();
    mesh.getIndexBuffer=()=>{throw Error('not readable')};
    assert.equal(host.scan(3),null);
    assert.equal(host.scan(4),undefined);
    assert.equal(reports.length,1);
    host.configure(false);
    assert.ok(options.enableWorldMeshesTracking);
    assert.equal(api.enableWorldMeshesTracking,false);
    assert.equal(callbacks.size,0);
    host.close();
});

test('unavailable reconstruction or failed device setup does not leave hooks or permissions active',()=>{
    const {open,options,script,device,api,callbacks}=source();
    device.worldTrackingCapabilities.sceneReconstructionSupported=false;
    const host=open();
    assert.equal(host.available,false);
    assert.equal(host.configure(true),false);
    device.worldTrackingCapabilities.sceneReconstructionSupported=true;
    const create=script.createEvent.bind(script);
    script.createEvent=k=>{
        if(k==='WorldTrackingMeshesUpdatedEvent')throw Error('unsupported device');
        return create(k);
    };
    assert.equal(host.configure(true),false);
    assert.equal(host.available,false);
    assert.equal(options.enableWorldMeshesTracking,false);
    assert.equal(api.enableWorldMeshesTracking,false);
    assert.equal(callbacks.size,0);
});

test('a failed collider cook leaves its last complete mesh and raycast geometry intact',()=>{
    const {s,start,begin,mesh,tick,results}=scene();
    const c=s.call('GameObject','AddComponent',s.component(s.map[1],'GameObject'),[],'MeshCollider');
    const id=start();
    begin(id,c);tick();
    assert.equal(status(results[0]),0);
    const pts=mesh.vertices,cooked=c.shape.cooked,rev=mesh.revision;
    tick(frame({positions:[0,0,0,100,0,0,0,1e12,0]}));
    begin(id,c);tick();
    assert.equal(status(results[1]),4);
    assert.equal(mesh.vertices,pts);
    assert.equal(mesh.revision,rev);
    assert.equal(c.shape.cooked,cooked);
});

test('normal directions follow the inverse transpose under reflected, nonuniform scaling',()=>{
    const {start,begin,mesh,tick,results}=scene();
    const basis={origin:v(1,2,3),x:v(2,0,0),y:v(0,1,0),z:v(0,0,-.5)};
    const id=start(frame({basis,normals:[1,1,1,1,1,1,1,1,1]}));
    begin(id);tick();
    assert.equal(status(results[0]),0);
    const n=mesh.normals[0];
    assert.ok(Math.abs(Math.hypot(n.x,n.y,n.z)-1)<1e-6);
    assert.ok(Math.abs(n.y-2*n.x)<1e-6&&Math.abs(n.z+2*n.y)<1e-6);
    tick(frame({normals:[1,1,1,0,0,0,1,1,1]}));begin(id);tick();
    assert.equal(mesh.normals.length,0);
    assert.equal(get(results.at(-1),'Attributes'),0);
});
