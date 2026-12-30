import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const {v}=polyMath();

function chain(slots=[],parent={},child={},extra=[]){
    const defaults={loop:false,seed:41,count:1,auto:false,gravity:0,life:.25,delay:0,size:2,spin:.1,
        speedScale:1,duration:1,speed:0,emitting:true,capacity:48,rate:0,distance:0,world:false,bursts:[],tint:[1,.5,1,1]};
    const doc={v:1,particles:true,particleApi:true,particleLinks:true,particleTriggers:true,nodes:[
        {id:1,p:[4,0,0],particles:{...defaults,subEmitters:{enabled:true,slots},...parent}},
        {id:2,parent:1,p:[2,0,0],particles:{...defaults,world:true,auto:true,life:1,
            bursts:[{at:0,every:1,cycles:1,count:2,probability:1}],...child}},
        ...extra.map((data,i)=>({id:i+3,parent:1,particles:{...defaults,...data}}))
    ]};
    const s=polyScene(doc,[]),owner=s.map[1].fx.c,target=s.map[2].fx.c;
    const call=(object,name,...args)=>s.call(object.$type,name,object,args);
    const root=(name,...args)=>call(owner,name,...args);
    const module=root('get_subEmitters'),links=(name,...args)=>call(module,name,...args);
    const step=dt=>root('Simulate',dt,true,false,false);
    return {s,call,root,links,step,owner,target,items:target.$node.fx.items};
}
const slot=(type,flags=0,chance=1)=>({type,flags,chance,id:2});
test('One emitter per live source particle, with isolated clocks, rate, bursts and inheritance',()=>{
    const {s,root,items,step,links}=chain([slot(0,15)],{life:1.75},{rate:8});
    assert.equal(links('get_subEmittersCount'),1);
    assert.equal(items.length,0);
    root('Emit',{position:v(1,2,3)},2);
    step(.0625);assert.equal(items.length,4);
    const p=items[0];
    assert.deepEqual(p.p,v(5,2,3));assert.equal(p.base.g,.25);
    assert.equal(p.width,4);assert.equal(p.spin,.2);assert.ok(Math.abs(p.life-1.75)<2e-7);
    step(.0625);assert.equal(items.length,6);
    root('Emit',1);step(.0625);assert.equal(items.length,8);
    step(.0625);assert.equal(items.length,11);
    root('Clear',true);assert.equal(items.length,0);
    s.tick(.1);assert.equal(items.length,0);
});
test('Death emits once and localizes the world position while simulation remains paused',()=>{
    const {root,items,step}=chain([slot(2)],{}, {world:false});
    root('Emit',1);step(.2);assert.equal(items.length,0);
    step(.1);assert.equal(items.length,2);
    assert.deepEqual(items[0].p,v(-2,0,0));
    // Simulate leaves a paused system even when it has no particles.
    // Unity 6.7 still reports IsAlive on the empty, paused parent.
    assert.equal(root('get_particleCount'),0);
    assert.equal(root('get_isPaused'),1);
    assert.equal(root('IsAlive',false),1);assert.equal(root('IsAlive',true),1);
    step(.2);assert.equal(items.length,2);
    step(1);assert.equal(items.length,0);
    assert.equal(root('IsAlive',true),1);
    root('Stop',false,0);
    assert.equal(root('IsAlive',false),0);assert.equal(root('IsAlive',true),0);
});
test('Manual emission accepts a value copy, a list and all live particles. Slot mutations affect the next invocation',()=>{
    const {s,target,links,root,items,owner}=chain([slot(4)]);
    assert.equal(links('GetSubEmitterSystem',0),target);
    root('Emit',{position:v(2,1,0)},2);
    let values=new Array(2);
    assert.equal(root('GetParticles',values),2);
    values[0].position=v(-1,1,2);
    root('TriggerSubEmitter',0,s.ref(values,0));
    assert.equal(items.length,2);
    assert.deepEqual(items[0].p,v(3,1,2));
    root('TriggerSubEmitter',0,values);assert.equal(items.length,6);
    root('TriggerSubEmitter',0);assert.equal(items.length,10);
    assert.equal(items[9].p.x,6);
    links('set_enabled',0);root('TriggerSubEmitter',0);assert.equal(items.length,10);
    links('set_enabled',1);
    links('SetSubEmitterEmitProbability',0,0);root('TriggerSubEmitter',0);assert.equal(items.length,10);
    assert.equal(links('GetSubEmitterEmitProbability',0),0);
    links('SetSubEmitterProperties',0,3);assert.equal(links('GetSubEmitterProperties',0),3);
    links('SetSubEmitterType',0,1);assert.equal(links('GetSubEmitterType',0),1);
    assert.throws(()=>links('SetSubEmitterSystem',0,owner),/child/);
    links('RemoveSubEmitter',0);assert.equal(links('get_subEmittersCount'),0);
    links('AddSubEmitter',target,4,0,1);root('TriggerSubEmitter',0);assert.equal(items.length,14);
    links('RemoveSubEmitter',target);assert.equal(links('get_subEmittersCount'),0);
    assert.throws(()=>links('GetSubEmitterProperties',-1));
});
test('A prefab clone and its source do not share sub-emitter buffers, references or manual triggers',()=>{
    const {s,owner,target,items,call}=chain([slot(4)]);
    const clone=s.duplicate(owner.$node,[]);
    const child=s.childNodes(clone)[0].fx.c;
    const links=call(clone.fx.c,'get_subEmitters');
    assert.ok(call(links,'GetSubEmitterSystem',0)===child&&child!==target);
    call(clone.fx.c,'Emit',1);call(clone.fx.c,'TriggerSubEmitter',0);
    assert.equal(items.length,0);
    assert.equal(child.$node.fx.items.length,2);
    s.dispose(clone);
    assert.equal(owner.$node.fx.links.slots[0].child,target.$node.fx);
});

test('Enter/exit, collider queries, typed event edits and trigger sub-emitters share a particle identity',()=>{
    const {s,root,call,owner,items,step}=chain([slot(3)],{life:2,size:.02});
    const volume=x=>s.makeNode({p:[x,0,0],shapes:[{size:[.6,.6,.6],trigger:true}]}).shapes[0].component;
    const first=volume(5),second=volume(5.05);
    const c=root('get_trigger');
    const act=(name,...a)=>call(c,name,...a);
    act('set_enabled',1);
    for(const key of ['inside','outside','enter','exit'])act('set_'+key,2);
    act('set_colliderQueryMode',2);
    act('AddCollider',first);act('SetCollider',1,second);
    assert.equal(act('GetCollider',1),second);
    assert.equal(act('get_colliderCount'),2);
    const ext=(name,...a)=>s.call('ParticlePhysicsExtensions',name,null,[owner,...a]);
    const values=[],data=[null];
    const read=(event,info=false)=>ext('GetTriggerParticles',event,values,...info?[s.ref(data,0)]:[]);
    root('Emit',1);step(.03125);
    assert.equal(read(1),1);assert.equal(read(2),0);
    assert.throws(()=>read(3,true));
    assert.equal(items.length,2);
    s.move(first.$node,v(4,0,0));s.move(second.$node,v(4.1,0,0));
    step(.03125);assert.equal(read(2,true),1);
    assert.equal(items.length,4);
    assert.equal(call(data[0],'GetColliderCount',0),2);
    assert.equal(call(data[0],'GetCollider',0,1),second);
    assert.equal(read(0,true),1);
    values[0].position=v(.07,.06,.05);
    ext('SetTriggerParticles',0,values);
    assert.deepEqual(owner.$node.fx.items[0].p,v(.07,.06,.05));
    assert.throws(()=>ext('SetTriggerParticles',0,values,0,1));
    act('set_colliderQueryMode',1);
    step(.03125);assert.equal(read(0,true),1);assert.equal(call(data[0],'GetColliderCount',0),1);
    assert.equal(read(2),0);
    act('RemoveCollider',0);act('RemoveCollider',second);
    assert.equal(act('get_colliderCount'),0);
    step(.03125);assert.equal(read(3),1);
    step(.03125);assert.equal(read(3),0);
    act('set_outside',1);step(.03125);assert.equal(root('get_particleCount'),0);
    root('Clear',true);assert.equal(read(1),0);
});

test('Simulating birth chains restarts the child before the new burst and honors capacity',()=>{
    const {root,items,step,links}=chain([slot(0)],{auto:true,life:2,bursts:[{at:0,count:9,probability:1,cycles:1,every:.1}]},{capacity:7});
    for(let i=0;i<4;i++){
        root('Simulate',.0625,true,true,false);
        assert.equal(root('get_particleCount'),9);assert.equal(items.length,7);
        links('SetSubEmitterEmitProbability',0,.75);
        step(.0625);assert.equal(items.length,7);
    }
    root('Stop',true,0);assert.equal(items.length,0);
});

test('Linked sub-emitters advance once with the parent when ordinary children are excluded',()=>{
    const {s,root,call,target,items}=chain([slot(2),slot(2)],{},{},[{auto:false}]);
    const peer=s.map[3].fx.c;
    root('Emit',1);
    root('Simulate',.2,false,false,false);
    assert.equal(items.length,0);
    assert.ok(Math.abs(call(target,'get_time')-.2)<1e-6);
    assert.equal(call(target,'get_isPaused'),1);
    assert.equal(call(peer,'get_isStopped'),1);
    assert.equal(call(peer,'get_time'),0);
    root('Simulate',.1,false,false,false);
    assert.equal(items.length,4);
    assert.ok(Math.abs(call(target,'get_time')-.3)<1e-6);
    root('Stop',false,0);
    assert.equal(call(target,'get_particleCount'),0);
    assert.equal(call(target,'get_isStopped'),1);
    assert.equal(root('IsAlive',true),0);
});
test('Manual particles age independently from delayed emission and resume their saved clocks',()=>{
    const {s,root,owner}=chain([],{delay:.25,duration:.5,life:1.25,loop:true,rate:8},{auto:false});
    s.call('Time','set_maximumParticleDeltaTime',null,[Math.fround(.03)]);
    const step=t=>root('Simulate',t,false,false,false);
    const near=(name,want)=>assert.ok(Math.abs(root(name)-want)<1e-6,name+' '+root(name));
    root('Emit',1);
    step(.125);
    near('get_time',0);near('get_totalTime',0);
    assert.ok(Math.abs(owner.$node.fx.items[0].age-.125)<1e-6);
    root('Play',false);
    step(.125);near('get_time',0);near('get_totalTime',.125);
    const checkpoint=root('GetPlaybackState');
    step(.25);near('get_time',.125);near('get_totalTime',.375);
    assert.equal(root('get_particleCount'),2);
    root('SetPlaybackState',checkpoint);
    step(.125);near('get_time',0);near('get_totalTime',.25);
    step(.125);near('get_time',.125);near('get_totalTime',.375);
});
