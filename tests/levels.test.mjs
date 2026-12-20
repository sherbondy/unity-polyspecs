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
test('Runtime time settings and scene identity survive active changes, unload and synchronous or async reload',()=>{
    const {s,call,frame}=catalog();
    const active=call('GetActiveScene'),initial=s.time.fixedDeltaTime;
    const fixed=()=>s.call('Time','get_fixedDeltaTime',null,[]);
    const equals=(a,b)=>s.call('SceneManagement.Scene','Equals',a,[b]);
    const invalid=s.zero('SceneManagement.Scene');
    assert.equal(equals(invalid,null),0);
    assert.equal(equals(invalid,{}),0);
    assert.equal(equals(invalid,{$box:true,value:s.zero('SceneManagement.Scene')}),1);
    assert.equal(equals(active,{$box:true,value:active}),1);
    assert.equal(equals(active,{$type:'Other',handle:active.handle}),0);
    s.call('Time','set_fixedDeltaTime',null,[1/80]);
    const step=fixed();
    assert.notEqual(step,initial);
    const branch=call('CreateScene','Temporary',{localPhysicsMode:0});
    assert.equal(call('SetActiveScene',branch),1);
    assert.equal(fixed(),step);
    assert.equal(call('SetActiveScene',active),1);
    assert.equal(fixed(),step);
    assert.equal(call('UnloadScene',branch),1);
    const op=call('LoadSceneAsync',7,1);
    frame(2);
    assert.equal(op.isDone,1);
    const arriving=call('GetSceneByBuildIndex',7);
    assert.equal(call('SetActiveScene',arriving),1);
    assert.equal(fixed(),step);
    const leaving=call('UnloadSceneAsync',arriving);
    frame(2);
    assert.equal(leaving.isDone,1);
    assert.equal(call('GetActiveScene'),active);
    assert.equal(equals(arriving,{$box:true,value:arriving}),1);
    assert.equal(fixed(),step);
    call('LoadScene',7,0);frame();
    const full=call('GetActiveScene');
    assert.equal(full.name,'Cove');
    assert.equal(equals(full,arriving),0);
    assert.equal(s.call('SceneManagement.Scene','IsValid',arriving,[]),0);
    assert.equal(s.call('SceneManagement.Scene','IsValid',full,[]),1);
    assert.equal(fixed(),step);
});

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

function capacity(size){
    const pier={name:'Pier',index:3,dt:.02},cove={name:'Cove',index:7,dt:.02};
    const nodes=[
        {id:1,name:'Keeper',scene:3},
        {id:2,name:'Radio',scene:3,parent:1},
        {id:3,name:'Water',scene:3},
        {id:4,name:'Template',prefab:true}
    ];
    for(let i=0;i<size;i++)nodes.push({id:i+5,name:'Marker',scene:7,parent:i?5:0});
    const s=polyScene({...pier,v:1,nodes,scenes:[pier,cove]},[]);
    const load=mode=>{s.call(scene,'LoadScene',null,[7,mode]);s.scenes.tick()};
    return {s,load};
}
test('a full resident level excludes unloaded records and admits an exact-fit transition',()=>{
    const {s,load}=capacity(32765);
    const keeper=s.map[1],radio=s.map[2],water=s.map[3],template=s.map[4];
    s.scenes.keep(keeper);
    assert.throws(()=>load(1),/32769 > 32768/);
    assert.equal(s.scenes.loaded.length,1);
    assert.equal(s.nodes.length,4);
    assert(!water.dead);
    load(0);
    assert(water.dead);
    assert.equal(s.nodes.length,32768);
    assert(s.map[1]===keeper&&s.map[2]===radio&&s.map[4]===template);
    assert.equal(s.childNodes(s.map[5]).length,32764);
    assert.throws(()=>s.makeNode({name:'Overflow'}),/loaded object limit/);
    assert.equal(s.nodes.length,32768);
    assert.equal(s.scenes.loaded.length,1);
    s.call(scene,'LoadScene',null,[3,0]);s.scenes.tick();
    assert.equal(s.nodes.length,6);
    assert(s.map[1]===keeper&&s.map[2]===radio&&s.map[4]===template);
    assert.equal(s.map[5],undefined);
});
test('single scene overflow preserves persistent children and the active level',()=>{
    const {s,load}=capacity(32766);
    s.scenes.keep(s.map[1]);
    const active=s.scenes.loaded[0];
    s.input.held=true;
    assert.throws(()=>load(0),/32769 > 32768/);
    assert(s.input.held&&active.loaded);
    assert.equal(s.scenes.loaded.length,1);
    assert.equal(s.scenes.loaded[0],active);
    assert.deepEqual(Array.from(s.nodes,n=>n.id),[1,2,3,4]);
    assert.equal(s.scenes.queue.length,0);
});
test('hierarchy and captured clones fail before publishing any partial children',()=>{
    const {s}=capacity(0);
    const obj=s.map[1],packet=s.captureClone(obj);
    assert.equal(packet.count,2);
    while(s.nodes.length<32767)s.makeNode({name:'Fill'});
    const before=s.nodes.length;
    assert.throws(()=>s.duplicate(obj,[]),/32769 > 32768/);
    assert.throws(()=>s.duplicate(null,[],null,null,packet),/32769 > 32768/);
    assert.equal(s.nodes.length,before);
    assert.equal(s.childNodes(obj).length,1);
    assert(!s.nodes.some(n=>n.name.includes('(Clone)')));
});
test('serialized catalog and loaded hierarchy have distinct limits',()=>{
    const records=Array.from({length:65537},(_,i)=>({id:i+1}));
    assert.throws(()=>polyScene({v:1,nodes:records},[]),/catalog exceeds/);
    assert.throws(()=>polyScene({v:1,nodes:records.slice(0,32769)},[]),/loaded object limit/);
});

function stagedScene({ordered=false,sliced=true,limit=false,failed=false}={}){
    const view={scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40,ortho:0};
    const a={...view,index:0,name:'Station',camera:1};
    const b={...view,index:1,name:'Port',camera:2};
    const nodes=[{id:1,name:'Main',camera:true,scene:0},{id:2,name:'Main',camera:true,scene:1}];
    for(let i=0;i<200;i++)nodes.push({id:i+3,scene:1,name:'Crate'+i});
    for(const type of ['Tide','Moon'])nodes.push({id:nodes.length+1,name:type,scene:1,scripts:[{type,fields:{},enabled:true,order:ordered&&type==="Moon"?-50:0}]});
    const events=[],errors=[],presented=[];
    const hooks={Awake:0,OnEnable:1,Start:2,Update:3,OnApplicationPause:5};
    const types={Tide:{...hooks},Moon:{...hooks}};
    const program=[
        (s,[self])=>events.push('awake '+self.$type),
        function* (s,[self]){
            events.push('begin '+self.$type);
            self.total=yield* s.loadCall(4,[11]);
            events.push('enabled '+self.$type+' '+self.total);
        },
        (s,[self])=>events.push('start '+self.$type),
        (s,[self])=>events.push('update '+self.$type),
        function* (s,[seed]){
            let value=seed;
            for(let i=0;i<192;i++){
                s.step(limit?7000:1);
                if(s.sliceDue())yield;
                value+=i;
            }
            if(failed)throw s.exception('activation');
            return value;
        },
        (s,[self,state])=>events.push('pause '+self.$type+' '+state)
    ];
    let clock=0;
    const s=polyScene({...a,v:1,nodes,scenes:[a,b],types,loadSteps:[1,4],symbols:{4:'Count'}},program,{
        sceneSliceMs:sliced?2:0,loadNow:()=>clock+=3,
        unhandled:e=>errors.push(e),sync:s=>presented.push(s.nodes.length)
    });
    const op=s.call(scene,'LoadSceneAsync',null,[1,0]);
    s.tick(.02);events.length=0;presented.length=0;
    return {s,op,events,presented,errors};
}

test('Scene activation can span host frames while holding one managed frame, presentation and budget',()=>{
    for(const ordered of [false,true]){
        const {s,op,events,presented}=stagedScene({ordered});
        const result=stagedScene({ordered,sliced:false});
        result.s.tick(.02);
        assert.equal(result.op.isDone,1);
        s.tick(.02);
        let extra=0;
        while(s.loadingScene){
            assert.equal(s.time.frameCount,2);
            assert.equal(s.time.time,.04);
            assert.equal(op.progress,.9);assert.equal(op.isDone,0);
            assert.equal(presented.length,0);
            assert.ok(!events.some(x=>/^(start|update)/.test(x)));
            assert.ok(++extra<60);
            s.tick(.05);
        }
        assert.ok(extra>10);
        assert.equal(op.isDone,1);assert.equal(op.progress,1);
        assert.equal(s.time.frameCount,2);
        assert.equal(s.time.time,.04);
        assert.ok(Math.abs(s.time.realtimeSinceStartup-(.04+.05*extra))<1e-7);
        assert.deepEqual(events,result.events);
        assert.ok(events.includes('enabled Moon 18347'));
        assert.equal(events[0],ordered?'awake Moon':'awake Tide');
        assert.equal(s.lastWork,384);
        assert.deepEqual(presented,[203]);
        assert.equal(s.run(4,[1]),18337);
    }
});

test('App suspension holds a scene transaction until its callbacks can run on a complete scene',()=>{
    const {s,events,op}=stagedScene();
    for(let i=0;i<50&&!events.includes('begin Tide')&&!op.isDone;i++)s.tick(.02);
    assert.equal(s.loadingScene,true);
    const seen=events.slice();
    s.pause(true);
    for(let i=0;i<60;i++)s.tick(.1);
    assert.equal(s.paused,true);assert.deepEqual(events,seen);
    s.pause(false);
    for(let i=0;i<40&&s.loadingScene;i++)s.tick(.1);
    assert.equal(op.isDone,1);
    assert.ok(events.indexOf('pause Tide 1')>events.indexOf('enabled Moon 18347'));
    assert.equal(events.filter(x=>x.startsWith('pause ')).length,4);
    assert.equal(s.time.frameCount,2);
});

test('A yielded managed fault unwinds through the original method and phase. Budget failures remain fatal',()=>{
    const {s,errors,op}=stagedScene({failed:true});
    for(let i=0;i<40&&!op.isDone;i++)s.tick(.02);
    assert.equal(op.isDone,1);
    assert.deepEqual(errors.map(e=>[e.phase,e.method,e.frame]),[['OnEnable','Count',2],['OnEnable','Count',2]]);
    const fatal=stagedScene({limit:true});
    assert.throws(()=>{for(let i=0;i<48;i++)fatal.s.tick(.01)},/C# instruction budget exceeded/);
    assert.equal(fatal.s.loadingScene,false);
    assert.deepEqual(fatal.errors,[]);
    assert.equal(fatal.op.isDone,0);
});
