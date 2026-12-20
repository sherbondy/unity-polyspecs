import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='UIElements.';
function view(root,flags={},adapter={},program=[]){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],
        ui:true,styleSheets:true,clip:true,toolkit:{graphic:{mesh:'unit'},styleVersion:67},
        aspect:1.5,ortho:1,valueContracts:true,...flags,
        nodes:[{id:1,name:'Panel',document:{enabled:true,layout:{width:360,height:240,root}}}]},program,adapter);
    const panel=s.map[1].document.root;
    const set=(e,k,value)=>s.call(api+'IStyle','set_'+k,e.style,[value]);
    const get=(e,k)=>s.call(api+'IResolvedStyle','get_'+k,e.resolved,[]);
    const tick=()=>s.tick(1/60);
    tick();return {s,panel,set,get,tick};
}
const box=e=>[e.local.x,e.local.y,e.local.width,e.local.height];

function clock(){
    const program=[];
    let time=7500000000;
    const {panel,s}=view({rect:[0,0,360,240]}, {},{liveClock:true,nanos:()=>time},program);
    const make=f=>({id:program.push((s,args)=>f(...args))-1});
    const add=(e,f)=>s.call(api+'IVisualElementScheduler','Execute',e,[make(f)]);
    const run=(item,action,...args)=>s.call(api+'IVisualElementScheduledItem',action,item,args);
    const step=(ms,frame=0)=>{time+=ms*1e6;if(frame)s.tick(frame);return s.call('Time','get_realtimeSinceStartupAsDouble',null,[])};
    return {s,panel,step,run,make,add};
}
test('Reading real time within a frame leaves scaled time and deterministic replays alone',()=>{
    const {s,step}=clock();
    const initial=s.time.unscaledTime;
    s.call('Time','set_timeScale',null,[0]);
    assert.ok(Math.abs(step(1.125)-.001125)<1e-15);
    assert.ok(Math.abs(step(1.125)-.00225)<1e-15);
    assert.equal(s.time.unscaledTime,initial);
    const t=step(110,.11);
    assert.equal(s.time.deltaTime,0);
    assert.equal(step(-15),t);
    const replay=view({rect:[0,0,360,240]}, {},{nanos:()=>Infinity});
    replay.s.tick(.125);
    assert.equal(replay.s.realtime(),replay.s.time.unscaledTime);
});
test('Delay begins at scheduling, intervals are milliseconds and Until runs after the callback',()=>{
    const {panel,step,make,run,add}=clock(),seen=[];
    const item=add(panel,t=>seen.push([t.start,t.now,t.deltaTime]));
    run(item,'StartingIn',60);
    run(item,'Until',make(()=>seen.length===3));
    run(item,'Every',25);
    step(59,.01);assert.deepEqual(seen,[]);
    step(2,.01);step(24,.01);step(1,.01);step(70,.01);step(45,.01);
    assert.deepEqual(seen,[[0,61,61],[61,86,25],[86,156,70]]);
    assert.equal(run(item,'get_isActive'),0);
    run(item,'StartingIn',0);
    step(99,.01);assert.equal(seen.length,3);
    run(item,'ExecuteLater',21);
    step(21,.01);assert.deepEqual(seen[3],[300,321,21]);
    assert.equal(run(item,'get_element'),panel);
});
test('ForDuration includes the boundary and does not drop a final due update',()=>{
    const {panel,step,run,add}=clock(),seen=[];
    const item=run(add(panel,t=>seen.push(t.now)),'Every',20);
    run(item,'ForDuration',40);
    for(let i=0;i<4;i++)step(20,.02);
    assert.deepEqual(seen,[20,40,60]);
    assert.equal(run(item,'get_isActive'),0);
});
test('Scheduling peers, reattaching and resuming do not consume time spent detached',()=>{
    const {panel,s,step,run,add}=clock(),seen=[];
    const el=s.call(api+'VisualElement','.ctor',null,[]);
    const append=()=>s.call(api+'VisualElement','Add',panel,[el]);
    const one=add(el,t=>{seen.push(t.deltaTime);add(el,z=>seen.push(z.deltaTime))});
    run(one,'StartingIn',25);
    step(532,.01);append();step(12,.01);
    s.call(api+'VisualElement','RemoveFromHierarchy',el,[]);
    step(51,.01);append();step(21,.01);assert.deepEqual(seen,[]);
    step(9,.01);assert.deepEqual(seen,[30]);
    step(1,.01);assert.deepEqual(seen,[30,1]);
});
