import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const address='AddressableAssets.Addressables',reference='AddressableAssets.AssetReference';
const instance='ResourceManagement.ResourceProviders.SceneInstance';
const guid='b8bbc03ea5424860914b400ef7067ff3';

function setup(program=[]){
    const view={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40,ortho:0};
    const start={...view,index:0,name:'Dock',path:'Assets/Dock.unity'};
    const caves={...view,index:1,name:'Caves',path:'Assets/North/Caves.unity',addressOnly:true};
    const shore={...view,index:2,name:'Shore',path:'Assets/South/Shore.unity',addressOnly:true};
    const nodes=[{id:1,name:'Boat',scene:0},{id:2,name:'Quartz',scene:1},{id:3,name:'Sand',scene:2}];
    const addresses=[{keys:['north',guid,'water'],types:[instance],scene:1,dependencies:[1]},
        {keys:['south','water'],types:[instance],scene:2,dependencies:[2]}];
    const s=polyScene({...start,v:1,valueContracts:true,nodes,scenes:[start,caves,shore],addresses,addressablesVersion:'4.2.0'},program);
    const api=(name,...args)=>s.call(address,name,null,args);
    const call=(x,name,...args)=>s.call(x.$type,name,x,args);
    const manager=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
    const tick=(n=1)=>{while(n--)s.tick(1/60)};
    const load=(key='north',mode=1,activate=1,priority=100,policy=0)=>
        api('LoadSceneAsync',key,mode,activate,priority,policy);
    const result=h=>call(h,'get_Result');
    const valid=h=>call(h,'IsValid');
    const scene=h=>call(result(h),'get_Scene');
    const clear=()=>{
        assert.equal(s.scenes.queue.length,0);
        assert.equal(manager('get_sceneCount'),1);
        assert.equal(s.addresses.count(),0);
    };
    return {s,api,call,manager,tick,load,result,scene,valid,clear};
}

test('a deferred local scene has a valid handle and holds the queue until activation',()=>{
    const {s,api,manager,call,tick,load,scene,result,valid,clear}=setup();
    const changes=[];
    for(const fn of ['sceneLoaded','sceneUnloaded'])
        manager('add_'+fn,{$nativeDelegate:item=>changes.push([fn,item.name])});
    const north=load('north',1,0,52);
    const south=load('south');
    assert.equal(manager('get_sceneCountInBuildSettings'),1);
    assert.equal(manager('GetBuildIndexByScenePath','Assets/North/Caves.unity'),-1);
    assert.equal(manager('CanStreamedLevelBeLoaded','Caves'),0);
    tick(4);
    assert.equal(call(north,'get_IsDone'),1);
    assert.equal(call(south,'get_IsDone'),0);
    assert.equal(call(scene(north),'get_buildIndex'),-1);
    assert.equal(valid(scene(north)),1);
    assert.equal(call(scene(north),'get_isLoaded'),0);
    assert.equal(s.find('Quartz'),null);
    assert.deepEqual(changes,[]);
    const job=call(result(north),'ActivateAsync');
    assert.equal(job.priority,52);
    assert.equal(job.progress,.9);
    assert.equal(call(result(north),'ActivateAsync'),job);
    tick();
    assert.equal(job.isDone,1);
    assert.equal(call(scene(north),'get_isLoaded'),1);
    assert.equal(s.find('Quartz').name,'Quartz');
    assert.equal(manager('GetActiveScene').name,'Dock');
    tick(2);
    assert.equal(scene(south).name,'Shore');
    assert.equal(manager('SetActiveScene',scene(north)),1);
    const leaving=api('UnloadSceneAsync',result(north),0,0);
    tick(3);
    assert.equal(call(leaving,'get_Status'),1);
    assert.equal(valid(north),0);
    assert.equal(valid(scene(leaving)),0);
    assert.equal(s.find('Quartz'),null);
    assert.equal(manager('GetActiveScene').name,'Dock');
    api('Release',leaving);
    api('UnloadSceneAsync',south,1);
    tick(4);
    assert.deepEqual(changes,[['sceneLoaded','Caves'],['sceneLoaded','Shore'],['sceneUnloaded','Caves'],['sceneUnloaded','Shore']]);
    clear();
});

test('local scene duplicates keep their own instance, ownership and manual unload policy',()=>{
    const {s,api,manager,call,tick,load,scene,result,valid,clear}=setup();
    const a=load();
    const parameters={loadSceneMode:1,localPhysicsMode:0};
    const b=s.call(address,'LoadSceneAsync',null,[guid,parameters,1,1,62],null,'System.Object','SceneReleaseMode');
    tick(4);
    assert.equal(valid(a),1);
    assert.equal(valid(b),1);
    assert.equal(manager('get_sceneCount'),3);
    assert.notEqual(scene(a).handle,scene(b).handle);
    assert.equal(call(result(a),'Equals',result(b)),0);
    assert.equal(call(result(a),'Equals',{...result(a)}),1);
    assert.equal(call(result(a),'GetHashCode'),scene(a).handle);
    const bScene=scene(b);
    manager('UnloadSceneAsync',bScene,0);
    tick(2);
    assert.equal(valid(b),1);
    assert.equal(valid(bScene),0);
    assert.equal(valid(scene(a)),1);
    api('Release',b);
    api('Release',a);
    tick(3);
    clear();
});

test('a serialized scene reference works after unloading, including with an inactive destination',()=>{
    const {s,call,tick,scene,valid,clear}=setup();
    const value=s.addresses.reference({kind:reference,$address:guid});
    for(const activate of [1,0,1]){
        const h=call(value,'LoadSceneAsync',1,activate,80);
        tick(3);
        assert.equal(call(value,'get_Asset'),null);
        assert.equal(call(value,'get_IsDone'),1);
        assert.equal(valid(value),1);
        assert.equal(valid(call(value,'LoadSceneAsync',1,1,80)),0);
        assert.equal(scene(h).name,'Caves');
        assert.equal(call(scene(h),'get_isLoaded'),activate);
        if(activate)call(value,'UnLoadScene');
        else call(value,'ReleaseAsset');
        tick(4);
        assert.equal(valid(h),0);
        assert.equal(valid(value),0);
        clear();
    }
});

test('a Single load releases evicted scenes and keeps explicitly held handles',()=>{
    const {api,manager,tick,load,valid,clear}=setup();
    const auto=load(),manual=load('south',1,1,100,1);
    tick(4);
    const change=load('north',0);
    tick(3);
    assert.equal(manager('GetActiveScene').name,'Caves');
    assert.equal(valid(auto),0);
    assert.equal(valid(manual),1);
    api('Release',manual);
    manager('LoadSceneAsync','Dock',0);
    tick(3);
    assert.equal(valid(change),0);
    clear();
});

test('unknown levels, early unload and release during a held transition cannot stall later work',()=>{
    const {api,manager,call,tick,load,valid,clear}=setup();
    const bad=load('missing');
    tick();
    assert.equal(call(bad,'get_Status'),2);
    assert.ok(call(bad,'get_OperationException'));
    api('Release',bad);
    const h=load();
    const leave=api('UnloadSceneAsync',h,0);
    tick(6);
    assert.equal(call(leave,'get_Status'),1);
    assert.equal(valid(h),0);
    api('Release',leave);
    clear();
    const paused=load('north',1,0);
    const later=load('south');
    api('Release',paused);
    tick(5);
    assert.equal(manager('get_sceneCount'),2);
    assert.equal(call(later,'get_Status'),1);
    assert.equal(valid(paused),0);
    api('Release',later);
    tick(2);
    clear();
});

test('yielding a boxed Addressables handle waits through activation and unload',()=>{
    for(const untyped of [false,true]){
        const events=[];
        const next=(state,[it])=>{
            if(!it.step++){
                it['<>2__current']=state.boxes.wrap(it.operation.$type,it.operation);
                return 1;
            }
            events.push([it.operation.$addressOp.done,!!state.find('Quartz')]);
            return 0;
        };
        const {s,api,tick,load,valid,clear}=setup([next]);
        const owner={$node:s.map[1]};
        const wait=operation=>s.coroutine(owner,{$next:0,step:0,operation});
        const h=load();
        const other=untyped?s.call(h.$type,'op_Implicit',null,[h]):h;
        const routine=wait(other);
        tick();
        assert.equal(routine.done,false);
        assert.deepEqual(events,[]);
        tick(4);
        assert.deepEqual(events,[[true,true]]);
        const leave=api('UnloadSceneAsync',other,0);
        wait(leave);
        tick(4);
        assert.deepEqual(events,[[true,true],[true,false]]);
        assert.equal(valid(h),0);
        api('Release',leave);
        clear();
    }
});

test('unloading keeps ownership if the caller releases its load before the transition completes',()=>{
    for(const delay of [0,1,2,3])for(const activate of [0,1]){
        const {api,load,call,valid,tick,clear}=setup();
        const handle=load('north',1,activate);
        tick(delay);
        const unload=api('UnloadSceneAsync',handle,0);
        api('Release',handle);
        tick(8);
        assert.equal(call(unload,'get_Status'),1);
        assert.equal(valid(handle),0);
        api('Release',unload);
        tick(4);
        clear();
    }
});

test('unresolved and failed level handles expose an invalid scene and leave the old scene intact',()=>{
    const {api,s,manager,call,tick,load,result,scene,valid,clear}=setup();
    const start=manager('GetActiveScene');
    const zero=s.zero(instance);
    assert.equal(valid(call(zero,'get_Scene')),0);
    assert.throws(()=>call(zero,'ActivateAsync'),/Uninitialized/);
    const bad=load('missing');
    tick();
    assert.equal(call(result(bad),'Equals',zero),1);
    assert.equal(valid(scene(bad)),0);
    api('Release',bad);
    clear();

    const limit=s.requireCapacity;
    s.requireCapacity=()=>{throw Error('Capacity exceeded')};
    const replace=load('north',0);
    assert.equal(valid(scene(replace)),0);
    tick(4);
    s.requireCapacity=limit;
    assert.equal(call(replace,'get_Status'),2);
    assert.match(call(replace,'get_OperationException').message,/Capacity/);
    assert.equal(valid(scene(replace)),0);
    assert.equal(manager('GetActiveScene'),start);
    api('Release',replace);
    clear();
    const next=load('south');
    tick(3);
    assert.equal(call(scene(next),'get_isLoaded'),1);
    api('Release',next);
    tick(3);
    clear();
});
