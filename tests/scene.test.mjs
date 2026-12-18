import test from 'node:test';
import assert from 'node:assert/strict';
import {decode,play,polyMath,polyScene,loadExample} from '../tools/runtime.mjs';
const M=polyMath(),{v,ar,euler,q}=M;
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
const vec=(actual,expected)=>ar(actual).forEach((x,i)=>near(x,expected[i]));
const scene=(nodes,doc={},program=[],adapter={})=>polyScene({v:1,nodes,...doc},program,adapter);

test('Prism Relay plays to completion from actual Unity-produced CIL and persists a new record',()=>{
  const {tick,tap,script,storage,messages,audio,state,doc,program}=play('prism-relay');
  assert.equal(doc.symbols.length,program.length);
  assert.ok(program.length>=6);
  tick();
  const game=script('PrismRelay');
  assert.equal(game.hint.$node.label.text,'Pinch or tap to start');
  tap();
  for(let i=0;i<6;i++){
    let frames=0;
    // Wait for the moving hand to reach the next center, without writing any state.
    while(Math.abs(M.scalar('DeltaAngle',[game.angle,game.target]))>2.2&&frames++<400)tick();
    assert.ok(frames<400);
    tap();
    assert.equal(game.points,i+1);
    assert.equal(game.score.$node.label.text,(i+1)+' / 6');
  }
  assert.equal(game.mistakes,0);
  assert.ok(game.ended&&!game.playing);
  assert.ok(game.sockets.every(s=>state.active(s.$node)));
  assert.deepEqual(messages,[['result','6']]);
  assert.equal(state.call('PlayerPrefs','GetInt',null,['prism.best',-1]),6);
  assert.equal(storage.get('PolySpecs.Prefs.1/key/prism.best'),'I6');
  const hits=Array(6).fill(game.hit.track);
  assert.deepEqual(audio.filter(([, ,play])=>play).map(([,track])=>track),[...hits,game.finish.track]);
  assert.deepEqual(audio.filter(([, ,play])=>!play).map(([,track])=>track),hits);
  tick(40);
  assert.equal(audio.length,14);
  assert.deepEqual(audio.at(-1).slice(1,3),[game.finish.track,false]);
  const replay=play('prism-relay',storage);replay.tick();
  assert.equal(replay.script('PrismRelay').record,6);
});
test('Prism Relay handles failed locks, reset, pause and timeout',()=>{
  const {tick,tap,script,messages,state}=play('prism-relay');
  tick();tap();tap();tap();tap();
  const game=script('PrismRelay');
  assert.equal(game.mistakes,3);
  assert.equal(game.hint.$node.label.text,'Signal lost   /   Retry');
  assert.ok(game.lives.every(s=>!state.active(s.$node)));
  tap();assert.equal(game.mistakes,0);
  const t=game.timer;
  state.pause(true);tick(30);assert.equal(game.timer,t);
  state.pause(false);tick(310,.1);
  assert.ok(game.ended&&!game.playing);
  assert.deepEqual(messages,[['result','0'],['result','0']]);
});
test('All sample mesh buffers have valid triangles, finite channels and bounded indices',()=>{
  const {doc}=loadExample('prism-relay');
  let triangles=0;
  for(const def of Object.values(doc.meshes)){
    const {vertices,indices}=decode(def);
    assert.equal(vertices.length%8,0);assert.ok(vertices.every(Number.isFinite));
    assert.equal(indices.length%3,0);assert.ok(indices.every(k=>k>=0&&k<vertices.length/8));
    triangles+=indices.length/3;
  }
  assert.equal(triangles,1408);
  const def=Object.values(doc.meshes)[0];
  const bad=Buffer.from(def.v,'base64');bad.writeFloatLE(NaN);
  assert.throws(()=>decode({...def,v:bad.toString('base64')}),/bounds/);
  assert.throws(()=>decode({...def,i:'////////'}),/Index/);
  assert.throws(()=>decode({...def,i:''}),/record/);
  assert.throws(()=>decode({...def,v:'AQID'}),/record/);
});
test('Unity ZXY rotation, local position, component lookup and world-preserving reparent',()=>{
  const s=scene([{id:1,p:[3,4,5],q:ar(euler(0,90,0)),s:[2,2,2],name:'Root'},{id:2,parent:1,p:[0,0,1],name:'Tip'}]);
  const n=s.find('Root/Tip');
  vec(s.world(n).p,[5,4,5]);
  s.move(n,v(1,4,5));vec(n.p,[0,0,-1]);
  s.turn(n,q());vec(s.world(n).q,[0,0,0,1]);
  assert.throws(()=>s.detach(s.map[1],n,true),/ancestor/);
  s.detach(n,null,true);vec(n.p,[1,4,5]);vec(n.s,[2,2,2]);
  assert.equal(s.component(n,'Renderer'),null);
  const t=s.component(n,'Transform');assert.equal(s.call('Component','get_gameObject',t,[]),s.component(n,'GameObject'));
});
test('Prefab trees remap internal references on Instantiate, while the template remains dormant',()=>{
  const events=[];
  const hooks={Probe:{Awake:0,OnEnable:1,Start:2,OnDisable:3,OnDestroy:4}};
  const fns=['Awake','OnEnable','Start','OnDisable','OnDestroy'].map(name=>(r,[self])=>events.push([self.$node.id,name]));
  const s=scene([
    {id:1,prefab:true,name:'Ship',scripts:[{type:'Probe',enabled:true,fields:{tip:{$id:2,kind:'Transform'},camera:{$id:3,kind:'Camera'}}}]},
    {id:2,prefab:true,parent:1,name:'Nose',p:[0,0,2]},
    {id:3,camera:true}
  ],{types:hooks},fns);
  s.tick(.01);assert.equal(events.length,0);
  const a=s.duplicate(s.map[1],[v(0,2),q()]),b=s.duplicate(s.map[1],[]);
  assert.equal(a.name,'Ship(Clone)');
  assert.equal(a.scripts[0].tip.$node.parent,a.id);
  assert.notEqual(a.scripts[0].tip,b.scripts[0].tip);
  assert.equal(a.scripts[0].camera.$node.id,3);
  vec(s.world(a.scripts[0].tip.$node).p,[0,2,2]);
  s.tick(.01);s.enable(a,false);s.enable(a,true);s.dispose(a);s.tick(.01);
  assert.deepEqual(events.filter(row=>row[0]===a.id).map(row=>row[1]),['Awake','OnEnable','Start','OnDisable','OnEnable','OnDisable','OnDestroy']);
  assert.ok(s.active(b));assert.equal(s.map[a.id],undefined);
  assert.equal(s.nodes.length,5);
});
test('Safe failure on malformed scene versions, hierarchy cycles, runaway scripts and non-finite input',()=>{
  assert.throws(()=>polyScene({v:50},[]),/version/);
  assert.throws(()=>scene([{id:1},{id:1}]),/duplicate/);
  assert.throws(()=>scene([{id:1,parent:2},{id:2,parent:1}]),/cycle/);
  const s=scene([{id:1,scripts:[{type:'Probe',enabled:true,fields:{}}]}],{types:{Probe:{Update:0}},symbols:['Probe.Update']},[r=>{for(;;)r.step()}]);
  s.pointer(Infinity,0,true);assert.equal(s.input.held,false);
  assert.throws(()=>s.tick(.02),/Probe.Update.*budget/);
  assert.equal(s.receive('k','x'.repeat(4097)),false);
  assert.equal(s.receive('constructor','v'),true);
  assert.equal(s.inbox.constructor,'v');
});

test('Dormant Start callbacks wake on late activation, sibling enable and reparent in execution order',()=>{
  const events=[];
  const s=scene([
    {id:1,active:false,scripts:[{type:'Probe',order:-1,enabled:true,fields:{}}]},
    {id:2,scripts:[{type:'Probe',order:1,enabled:false,fields:{}}]},
    {id:3,active:false},
    {id:4,parent:3,scripts:[{type:'Probe',order:2,enabled:true,fields:{}}]},
    {id:5,active:false,scripts:[{type:'Probe',order:3,enabled:true,fields:{}}]}
  ],{types:{Probe:{Start:0}}},[(r,[self])=>{
    const id=self.$node.id;events.push(id);
    if(id===2)r.enable(r.map[1],true);
    if(id===4)r.enable(r.map[5],true);
  }]);
  for(let i=0;i<30;i++)s.tick(.01);
  assert.deepEqual(events,[]);
  s.call('Behaviour','set_enabled',s.map[2].scripts[0],[true]);
  s.detach(s.map[4],null,false);
  // At the next script boundary, both awakened siblings start in the
  // order they were enabled. See the Play Mode trace in StartupChecks.
  s.tick(.01);assert.deepEqual(events,[2,4,1,5]);
  s.tick(.01);assert.deepEqual(events,[2,4,1,5]);
  for(const n of s.nodes){s.enable(n,false);s.enable(n,true)}
  s.tick(.01);assert.deepEqual(events,[2,4,1,5]);
});

test('Mathf.Clamp preserves the order of comparisons for crossing limits, NaN and repeated endpoints',()=>{
  const s=scene([]);
  // Unity 6000.2, both overloads. A steering controller can move its
  // lower limit through the upper limit as it crosses a turn threshold.
  for(const [x,lo,hi,value] of [[-15.75,-15.75,-55,-55],[-18,-15.75,-55,-15.75],
    [0,-15,-55,-55],[-15,-15,-55,-55],[0,NaN,1,0],[-60,-15,NaN,-15],[NaN,1,2,NaN]]){
    assert.equal(M.clamp(x,lo,hi),value);
    assert.equal(s.call('Mathf','Clamp',null,[x,lo,hi]),value);
  }
  assert.throws(()=>s.call('System.Math','Clamp',null,[0,3,2]),e=>e.$type==='System.ArgumentException');
});

test('Runtime activation and reparent order agree with WakeTrial in Unity Play Mode',()=>{
  let trace='';
  const callbacks={Awake:0,OnEnable:1,Start:2,OnDisable:3};
  const probe=(order,letter)=>({type:'Probe',order,enabled:true,fields:{letter}});
  const s=scene([
    {id:1,active:false,scripts:[probe(50,'L')]},
    {id:2,parent:1,scripts:[probe(0,'M'),probe(-50,'E')]},
    {id:3,active:false,scripts:[probe(50,'L')]},
    {id:4,active:false,scripts:[probe(-50,'E')]}
  ],{types:{Probe:callbacks}},Array.from('aesd',event=>(r,[self])=>{trace+=event+self.letter}));
  const verify=expected=>{assert.equal(trace,expected);trace=''};
  s.tick(.02);verify('');
  s.enable(s.map[1],true);verify('aEeEaMeMaLeL');
  s.tick(.02);verify('sEsMsL');
  s.enable(s.map[1],false);verify('dMdEdL');
  s.detach(s.map[2],null,false);verify('eEeM');
  s.detach(s.map[2],s.map[1],false);verify('dMdE');
  s.enable(s.map[1],true);verify('eEeMeL');
  s.enable(s.map[3],true);
  s.enable(s.map[4],true);verify('aLeLaEeE');
  s.tick(.02);verify('sLsE');
});
