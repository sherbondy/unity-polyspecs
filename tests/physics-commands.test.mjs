import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';
const {v,q}=polyMath();
const TYPE='Unity.Collections.NativeArray`1',handle='Unity.Jobs.JobHandle';
function stage(options={}){
    const shape={kind:'BoxCollider',center:[0,0,0],size:[1,1,1],enabled:true};
    const s=polyScene({v:1,scale:100,scenePhysics:true,sweeps:true,jobs:true,buffers:true,physicsCommands:true,
        nodes:[{id:1,name:'Trigger',p:[0,0,2],layer:8,shapes:[{...shape,trigger:true}]},
            {id:2,name:'Solid',p:[0,0,5],layer:8,shapes:[shape]},
            {id:3,name:'Outside',p:[0,0,3],layer:9,shapes:[shape]}],...options},[]);
    const b=s.buffers;
    const make=(t,...args)=>s.call(t,'.ctor',null,args);
    const params=(mask=256,mode=2,back=0,multiple=0)=>make('QueryParameters',mask,multiple,mode,back);
    function buffer(type,n){return b.make(TYPE,n,3,s.zero(type),64)}
    function list(items){
        const x=buffer(items[0].$type,items.length);
        items.forEach((val,i)=>b.put(x,i,val));
        return x;
    }
    const run=(t,x,y,n=1,dependency=s.zero(handle))=>s.call(t,'ScheduleBatch',null,[x,y,1,n,dependency]);
    return {s,b,make,params,buffer,list,run};
}
test('RaycastCommand isolates each result block and stops writing after the first invalid hit',()=>{
    const {s,b,make,params,buffer,list,run}=stage({queriesHitTriggers:false,queriesHitBackfaces:true});
    const ray='RaycastCommand',point=v(),dir=v(0,0,1);
    const p=params(),x=make(ray,point,dir,p,8);
    point.z=10;dir.x=1;p.layerMask=0;
    assert.equal(x.from.z,0);assert.equal(x.direction.x,0);assert.equal(x.queryParameters.layerMask,256);
    const cmds=list([x,make(ray,v(),v(0,0,1),params(256,1),8),make(ray,v(4),v(0,0,1),params(),8)]);
    x.queryParameters.layerMask=0;
    const results=buffer('RaycastHit',12);
    for(let i=0;i<12;i++)b.put(results,i,{...s.zero('RaycastHit'),collider:s.map[3].shapes[0].component,distance:333});
    const h=run(ray,cmds,results,4);
    assert.equal(s.jobs.handle('get_IsCompleted',h,[]),1);
    s.jobs.handle('Complete',h,[]);
    const rows=Array.from({length:12},(_,i)=>b.get(results,i));
    assert.deepEqual(rows.map(x=>x.collider?.$node.name||'-'),
        ['Trigger','Solid','-','Outside','Solid','-','Outside','Outside','-','Outside','Outside','Outside']);
    assert.equal(rows[0].distance,1.5);assert.equal(rows[1].distance,4.5);
    assert.equal(rows[3].distance,333);
    assert.equal(s.doc.queriesHitBackfaces,true);
    const single=buffer('RaycastHit',3);
    s.call(ray,'ScheduleBatch',null,[cmds,single,2,h]);
    assert.equal(b.get(single,0).distance,1.5);
    assert.equal(b.get(single,1).distance,4.5);
    assert.equal(b.get(single,2).collider,null);
});
test('Sphere, oriented box and capsule sweeps and overlaps share trigger policy, masks and collider IDs',()=>{
    const {s,b,make,params,buffer,list,run}=stage();
    let h=s.zero(handle);
    for(const [t,fields] of [['SpherecastCommand',[v(),.25]],['BoxcastCommand',[v(),v(.25,.2,.25),q()]],
        ['CapsulecastCommand',[v(0,-.4),v(0,.4),.25]]]){
        const result=buffer('RaycastHit',4);
        h=run(t,list([make(t,...fields,v(0,0,1),params(256,1),10),make(t,...fields,v(0,0,1),params(),3)]),result,2,h);
        assert.equal(b.get(result,0).collider.$node.name,'Solid');
        assert.equal(b.get(result,2).collider.$node.name,'Trigger');
        assert(Math.abs(b.get(result,0).distance-4.25)<.001);
        assert.equal(b.get(result,1).collider,null);
        assert.equal(b.get(result,3).collider,null);
    }
    for(const [t,fields] of [['OverlapSphereCommand',[v(0,0,3.5),2]],['OverlapBoxCommand',[v(0,0,3.5),v(.5,.5,2),q()]],
        ['OverlapCapsuleCommand',[v(0,0,2),v(0,0,5),.25]]]){
        const result=buffer('ColliderHit',3);
        h=run(t,list([make(t,...fields,params())]),result,3,h);
        const read=(i,key)=>s.call('ColliderHit','get_'+key,b.get(result,i),[]);
        assert.deepEqual([0,1].map(i=>read(i,'collider').$node.name).sort(),['Solid','Trigger']);
        for(const i of [0,1]){
            const c=read(i,'collider');
            assert.equal(read(i,'instanceID'),s.identity(c));
            assert.deepEqual(read(i,'entityId'),s.entityId(c));
        }
        assert.equal(read(2,'collider'),null);
        assert.equal(read(2,'instanceID'),0);
    }
    assert.equal(s.jobs.handle('get_IsCompleted',h,[]),1);
});
test('Batch commands retain scene lifetimes and reject incorrect or released buffers before touching results',()=>{
    const {s,b,make,params,buffer,list,run}=stage();
    const t='RaycastCommand',cmd=make(t,v(),v(0,0,1),params(),4);
    const result=buffer('RaycastHit',3),cmds=list([cmd,cmd]);
    assert.throws(()=>run(t,cmds,result,2),/result buffer/);
    assert.throws(()=>run(t,cmds,result,0),/positive/);
    assert.throws(()=>run(t,cmds,cmds),/result buffer/);
    assert.equal(b.get(result,0).collider,null);
    const local={handle:19};
    s.scenePhysics.open(local,2);
    const other=list([make(t,local.local3D,v(),v(0,0,1),params(),10),cmd]);
    run(t,other,result);
    assert.equal(b.get(result,0).collider,null);
    assert.equal(b.get(result,1).collider.$node.name,'Trigger');
    s.scenePhysics.release(local);
    const fresh={handle:20};s.scenePhysics.open(fresh,2);
    assert.equal(local.local3D.index,fresh.local3D.index);
    assert.notEqual(local.local3D.version,fresh.local3D.version);
    run(t,other,result);
    assert.equal(b.get(result,0).collider,null);
    b.dispose(cmds);
    assert.throws(()=>run(t,cmds,result),/disposed/);
});

test('Batched rays keep the nearest mesh faces, preserve triangle IDs and confine backfaces to one command',()=>{
    const {s,b,make,params,buffer,list,run}=stage({cooking:true,mutableMeshes:[],collisionMeshes:[],queriesHitBackfaces:false,
        nodes:[{id:1,name:'Layers',layer:8,shapes:[{kind:'MeshCollider',empty:true,size:[0,0,0],enabled:true}]},
            {id:2,name:'Solid',p:[0,0,2],layer:8,shapes:[{kind:'BoxCollider',center:[0,0,0],size:[1,1,1],enabled:true}]}]});
    const mesh=s.meshes.create('layers');
    const depth=[19,9,5,6,10,4,1,8,7,12,11,13,15,16,14,3,2,17,18,20];
    const vertices=[],indices=[];
    for(const z of depth){
        const i=vertices.length;
        vertices.push(v(-1,-1,z),v(0,1,z),v(1,-1,z));
        indices.push(i,i+(z%2?2:1),i+(z%2?1:2));
    }
    s.call('Mesh','set_vertices',mesh,[vertices]);
    s.call('Mesh','set_triangles',mesh,[indices]);
    s.call('MeshCollider','set_sharedMesh',s.map[1].shapes[0].component,[mesh]);
    const t='RaycastCommand';
    const ray=(back,multi,d=21)=>make(t,v(),v(0,0,1),params(256,1,back,multi),d);
    const commands=list([ray(1,1),ray(0,1),ray(1,0),ray(0,1,1.99)]);
    for(const n of [1,2,3,5,7,12,21,24]){
        const result=buffer('RaycastHit',4*n);
        run(t,commands,result,n);
        const all=[...depth,1.5].sort((a,b)=>a-b);
        for(const [j,expected] of [all,all.filter(d=>d===1.5||d%2===0),[1,1.5],[1.5]].entries()){
            for(let i=0;i<Math.min(n,expected.length);i++){
                const hit=b.get(result,j*n+i),d=expected[i];
                assert.equal(hit.distance,d);
                if(d!==1.5)assert.equal(hit.triangleIndex,depth.indexOf(d));
            }
            if(n>expected.length)assert.equal(b.get(result,j*n+expected.length).collider,null);
        }
        assert.equal(s.doc.queriesHitBackfaces,false);
    }
});

test('Closest-point jobs use the supplied pose and the attached shape dimensions in offset buffers',()=>{
    for(const entityBits of [32,64]){
        const {s,b,make,buffer,list}=stage({entityBits,resourceIndex:true,textAssets:[]});
        const T='ClosestPointCommand',solid=s.map[2].shapes[0].component;
        const id=s.entityId(solid),at=v(3,-2,4),point=v(8,1,6),scale=v(2,4,8);
        const angle=Math.SQRT1_2,rotation=q(0,0,angle,angle);
        const command=make(T,point,solid,at,rotation,scale);
        point.x=16;scale.y=20;rotation.w=1;at.y=-9;
        const second=make(T,v(.1,.2,.3),id,v(),q(),v(1,1,1));
        const get=(x,k)=>s.call(T,'get_'+k,x,[]);
        assert.deepEqual({...get(command,'colliderEntityId')},{...id});
        assert.equal(get(command,'colliderInstanceID'),s.identity(solid));
        assert.deepEqual(get(command,'scale'),v(2,4,8));
        assert.equal(get(command,'rotation').w,angle);
        assert.equal(get(command,'position').y,-2);
        assert.equal(get(command,'point').x,8);
        assert.equal(get(second,'colliderInstanceID'),get(command,'colliderInstanceID'));
        const cmds=list([s.zero(T),command,second,s.zero(T)]),results=buffer('Vector3',5);
        const span=(x,n)=>b.call(TYPE,'GetSubArray',x,[1,n]);
        for(let i=0;i<5;i++)b.put(results,i,v(9,8,7));
        const job=s.call(T,'ScheduleBatch',null,[span(cmds,2),span(results,3),1,s.zero(handle)]);
        assert.equal(s.jobs.handle('get_IsCompleted',job,[]),1);
        s.jobs.handle('Complete',job,[]);
        const first=b.get(results,1);
        // The Unity 6.7 player retains the cooked 1 m cube at the
        // new pivot. Command scale only changes its local center.
        assert.ok(Math.hypot(first.x-3.5,first.y+1.5,first.z-4.5)<1e-5);
        assert.deepEqual(b.get(results,2),v(.1,.2,.3));
        for(const i of [0,3,4])assert.deepEqual(b.get(results,i),v(9,8,7));
        assert.deepEqual(s.call('Collider','ClosestPoint',solid,[v()]),v(0,0,4.5));
        assert.throws(()=>s.call(T,'ScheduleBatch',null,[cmds,span(results,3),1,job]),/result buffer/);
    }
});

test('A closest-point command is a value and resolves the collider when the job runs',()=>{
    const T='ClosestPointCommand',shape={center:[1,0,0],size:[1,1,1],kind:'SphereCollider',enabled:true,sphere:true};
    const {s,b,make,buffer,list}=stage({entityBits:64,resourceIndex:true,textAssets:[],
        nodes:[{id:1,name:'Ball',shapes:[shape]},{id:2,name:'Bar',shapes:[{kind:'CapsuleCollider',
            center:[0,0,0],size:[1,4,1],capsule:1,enabled:true}]}]});
    const ball=s.map[1].shapes[0].component,bar=s.map[2].shapes[0].component;
    const set=(x,k,a)=>s.call(T,'set_'+k,x,[a]);
    const ballId=s.entityId(ball),barId=s.identity(bar);
    const command=make(T,v(9),ballId,v(),q(),v(2,1,1));
    ballId.m_rawData=0;
    const out=buffer('Vector3',2),cmds=list([command,command]);
    set(command,'point',v(0,10,0));set(command,'scale',v(1,1,1));
    set(command,'colliderInstanceID',barId);
    b.put(cmds,1,command);
    set(command,'colliderEntityId',s.entityId(ball));
    s.call('SphereCollider','set_radius',ball,[.75]);
    s.call(T,'ScheduleBatch',null,[cmds,out,2,s.zero(handle)]);
    // The local center scales to 2 m. The current radius stays .75 m.
    assert.deepEqual(b.get(out,0),v(2.75,0,0));
    assert.deepEqual(b.get(out,1),v(0,2,0));
    assert.equal(s.call(T,'get_colliderEntityId',command,[]).m_rawData,s.identity(ball));
    assert.throws(()=>make(T,v(),null,v(),q(),v(1,1,1)),/collider/i);
});
