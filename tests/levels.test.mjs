import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyScene} from '../tools/runtime.mjs';

const scene='SceneManagement.SceneManager';
test('An in-memory async scene transaction preserves the same C# singleton, runs lifecycle hooks and resumes coroutines',()=>{
    const app=play('../Validation/Fixtures/levels'),s=app.state,g=app.script('LevelRunner');
    assert.equal(s.doc.name,'Dock');
    assert.equal(g.callbacks,1);
    assert(!s.find('Destination'));
    assert.equal(s.physics.all().length,1);
    const old=s.find('Gate');
    app.tick(2);
    assert.equal(g.nested,0);assert.equal(g.canceled,0);
    app.tick(2);
    assert.equal(g.nested,1);
    assert.equal(s.doc.name,'Dock');
    assert.equal(s.scenes.queue[0].progress,.9);
    assert.equal(s.scenes.queue[0].allowSceneActivation,0);
    app.tick(18);
    assert.deepEqual(app.logs,['Level lifecycle PASS']);
    assert.equal(app.script('LevelRunner'),g);
    assert.equal(s.physics.all().length,1);
    assert.equal(s.physics.all()[0].n.name,'Lagoon cube');
    assert(old.dead);assert.equal(s.find('Gate'),null);
    assert.equal(s.find('Destination').label.text,'Lagoon  /  1');
    assert.equal(s.doc.name,'Lagoon');assert.equal(g.completed,1);
    assert.equal(s.call('GameObject','get_scene',g.$node.components.GameObject,[]).name,'DontDestroyOnLoad');
    assert.equal(s.call(scene,'GetActiveScene',null,[]).name,'Lagoon');
});
function catalog(){
    const view={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40,ortho:0};
    const a={...view,index:3,name:'Pier',path:'Assets/Pier.unity',camera:1};
    const b={...view,index:7,name:'Cove',path:'Assets/Island/Cove.unity',camera:4,aspect:2};
    const shape={kind:'BoxCollider',center:[0,0,0],size:[1,1,1],trigger:true,enabled:true};
    const script={type:'Radio',enabled:true,fields:{}};
    const events=[];
    const nodes=[{id:1,name:'Camera A',camera:true,scene:3},{id:2,name:'Resident',scene:3,shapes:[shape],scripts:[script],body:{kinematic:true}},
        {id:3,name:'Cargo',scene:7,shapes:[shape],scripts:[script]},{id:4,name:'Camera B',scene:7,camera:true}];
    const types={Radio:{OnTriggerEnter:0,OnTriggerStay:1,OnTriggerExit:2,OnDestroy:3,OnMouseUp:4}};
    const program=['enter','stay','exit','destroy','release'].map(label=>(s,[self])=>events.push(self.$node.name+':'+label));
    const s=polyScene({...a,v:1,nodes,types,scenes:[a,b]},program);
    const call=(name,...args)=>s.call(scene,name,null,args);
    const frame=(n=1)=>{for(let i=0;i<n;i++)s.tick(.02)};
    return {s,call,events,frame};
}
test('Additive loads preserve the original active scene. Re-loading a scene clears contact pairs and stale pointer owners',()=>{
    const {s,call,events,frame}=catalog();
    const created=s.makeNode({name:'Dynamic'});
    assert(created.id>4);
    const ticket=call('LoadSceneAsync','Assets/Island/Cove',1);
    assert.equal(ticket,null);
    const op=call('LoadSceneAsync','island/cove',1);
    frame(2);
    assert.equal(op.isDone,1);assert.equal(call('get_sceneCount'),2);
    assert.equal(call('GetActiveScene').name,'Pier');
    assert.equal(call('GetSceneByBuildIndex',7).name,'Cove');
    assert(events.includes('Resident:enter'));
    const target=s.map[3];
    const cove=call('GetSceneByName','Cove');
    assert.equal(call('SetActiveScene',cove),1);
    assert.equal(s.doc.aspect,2);
    assert.equal(s.map[s.doc.camera].name,'Camera B');
    s.pointer(.5,.5,true,3);
    const unload=call('UnloadSceneAsync',cove);
    frame(2);
    assert.equal(unload.isDone,1);
    assert(target.dead);assert.equal(cove.loaded,false);
    assert.equal(s.input.target,0);
    assert.equal(call('GetActiveScene').name,'Pier');
    assert.equal(s.physics.all().length,1);
    events.length=0;
    call('LoadScene',7,1);frame();
    assert.notEqual(s.map[3],target);
    assert.deepEqual(events,['Resident:enter','Cargo:enter','Resident:stay','Cargo:stay']);
    s.pointer(.5,.5,false);frame();
    assert(!events.includes('Cargo:release'));
    assert.equal(s.call('SceneManagement.Scene','IsValid',cove,[]),0);
});
test('Failed requests leave the current scene intact and repeated single loads reclaim old objects',()=>{
    const {s,call,frame}=catalog();
    assert.equal(call('UnloadSceneAsync',3),null);
    assert.equal(call('LoadSceneAsync','Missing scene'),null);
    for(let i=0;i<60;i++){
        const dest=i%2?3:7;
        call('LoadScene',dest);frame();
        assert.equal(call('GetActiveScene').buildIndex,dest);
        assert.equal(s.nodes.length,2);assert.equal(s.physics.all().length,1);
        assert.equal(Object.keys(s.map).length,2);assert.equal(s.visible.size,2);
    }
});

test('Each active game screen restores its authored dimensions, poke setting and adaptive controls',()=>{
    const common={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-2],dt:.02,fov:40,ortho:3,display:true};
    const near={...common,index:0,name:'Butterfly',camera:1,aspect:1.6,screenWidth:46,screenDistance:56,pointerOnly:true};
    const far={...common,index:1,name:'Tower',camera:2,aspect:.75,screenWidth:28,screenDistance:125,screenPoke:false};
    const auto={...common,index:2,name:'Pier',camera:3,aspect:1.5};
    const scenes=[near,far,auto];
    const nodes=scenes.map(s=>({name:s.name,id:s.camera,scene:s.index,camera:true,ortho:s.ortho}));
    const s=polyScene({...near,v:1,hasDisplay:true,nodes,scenes,panelInput:{mode:'Adaptive',axes:true}},[]);
    for(const target of [far,auto,near,auto,far,near]){
        s.call(scene,'LoadScene',null,[target.index]);
        s.tick(.02);s.tick(.02);
        const d=s.doc;
        for(const field of ['name','aspect','screenWidth','screenDistance','screenPoke','pointerOnly'])
            assert.equal(d[field],target[field],target.name+' '+field);
        assert.equal(s.panel.enabled,!target.pointerOnly);
    }
});

// Unity 6000.2 Play Mode, Assets/Island/Cove.unity in the scene list.
// The name, asset path and build list APIs accept different keys.
test('Scene paths follow the grammar of each Unity lookup method',()=>{
    const {s,call,frame}=catalog();
    call('LoadScene','coVe',1);frame();
    for(const [path,name,asset,build] of [
        ['COVE',true,false,true],['Island/cove',true,false,true],
        ['Assets/ISLAND/covE',true,false,false],['assets/Island/Cove.UNITY',false,true,true],
        ['Cove.unity',false,false,false],['Island/Cove.unity',false,false,false],
        ['Island\\Cove',false,false,false],['/Cove',false,false,false],['',false,false,false]
    ]){
        assert.equal(call('GetSceneByName',path).loaded,name,path+' (name)');
        assert.equal(call('GetSceneByPath',path).loaded,asset,path+' (path)');
        assert.equal(s.call('Application','CanStreamedLevelBeLoaded',null,[path]),+build,path+' (load)');
        assert.equal(s.call('SceneManagement.SceneUtility','GetBuildIndexByScenePath',null,[path]),build?7:-1,path+' (index)');
    }
});

test('Queued additive copies keep distinct cameras, bodies and references through unload and reuse',()=>{
    const {s,call,frame}=catalog();
    const roots=level=>s.call('SceneManagement.Scene','GetRootGameObjects',level,[]).map(o=>o.$node);
    // Reference a sibling root declared later in the serialized scene.
    s.doc.nodes.find(n=>n.id===3).scripts=[{type:'Radio',enabled:true,fields:{camera:{$id:4,kind:'GameObject'}}}];
    const first=call('LoadSceneAsync',7,1);
    const second=call('LoadSceneAsync','assets/ISLAND/cove.unity',1);
    frame(4);assert(first.isDone&&second.isDone);
    assert.equal(call('get_sceneCount'),3);
    const a=call('GetSceneAt',1),b=call('GetSceneAt',2);
    assert.notEqual(a.handle,b.handle);
    assert.equal(call('GetSceneByName','Cove'),a);
    assert.equal(call('GetSceneByBuildIndex',7),a);
    const [cargoA,camA]=roots(a),[cargoB,camB]=roots(b);
    assert.equal(cargoA.scripts[0].camera.$node,camA);
    assert.equal(cargoB.scripts[0].camera.$node,camB);
    assert.notEqual(cargoA.id,cargoB.id);
    assert.equal(s.physics.all().length,3);
    assert.equal(call('SetActiveScene',b),1);
    assert.equal(s.doc.camera,camB.id);
    call('UnloadSceneAsync','Cove');frame(2);
    assert(!a.loaded&&b.loaded&&cargoA.dead&&!cargoB.dead);
    assert.equal(call('GetSceneByName','Cove'),b);
    assert.equal(s.physics.all().length,2);
    assert.equal(s.doc.camera,camB.id);
    call('LoadScene','Island/Cove',1);frame();
    const c=call('GetSceneAt',2);
    assert.notEqual(c.handle,a.handle);
    assert.equal(roots(c)[0].scripts[0].camera.$node,roots(c)[1]);
    call('UnloadSceneAsync',c);frame(2);
    assert.equal(call('GetSceneByBuildIndex',7),b);
    assert(!cargoB.dead);
});

test('Loading the entry scene again preserves authored roots marked DontDestroyOnLoad',()=>{
    const {s,call,frame}=catalog();
    const original=s.map[2];
    s.scenes.keep(original);
    call('LoadScene',3);frame();
    const active=call('GetActiveScene');
    const roots=s.call('SceneManagement.Scene','GetRootGameObjects',active,[]);
    assert(!original.dead&&s.map[original.id]===original);
    assert.equal(s.scenes.of(original).name,'DontDestroyOnLoad');
    assert.equal(roots.length,2);
    assert.notEqual(roots[1].$node,original);
    assert.equal(s.doc.camera,roots[0].$node.id);
});
