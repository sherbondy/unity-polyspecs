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
    const ticket=call('LoadSceneAsync','island/cove',1);
    assert.equal(ticket,null);
    const op=call('LoadSceneAsync','Assets/Island/Cove',1);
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
    assert.deepEqual(events,['Resident:enter','Cargo:enter']);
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
