import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function controls(){
    const input=[
        {type:'asset',maps:[1,2]},
        {type:'map',name:'Screen',actions:[3,4,5]},
        {type:'map',name:'Controller',actions:[6]},
        {type:'action',map:1,kind:1,bindings:[{path:'<Pointer>/press'}]},
        {type:'action',map:1,kind:1,bindings:[{path:'<Touchscreen>/touch*/press'}]},
        {type:'action',map:1,kind:1,bindings:[{path:'<Mouse>/leftButton'}]},
        {type:'action',map:2,kind:1,bindings:[
            {path:'<XRController>{RightHand}/{TriggerButton}'},
            {path:'<XRController>{RightHand}/{PinchTouched}'}]},
        {type:'asset',maps:[8]},
        {type:'map',name:'Independent player',actions:[9]},
        {type:'action',map:8,kind:1,bindings:[{path:'<Pointer>/press'}]}
    ];
    const s=polyScene({v:1,xr:{hands:true},input,touches:true,projectActions:0,
        nodes:[{id:1,enableActions:[7]}]},[]);
    const a=s.actions.at;
    const read=()=>[3,4,5,6,9].map(i=>Number(a(i).pressed));
    const tick=()=>{s.tick(1/60);assert.equal(s.exceptionCount,0);return read()};
    const send=(slot,held)=>s.spatial.update({slot,x:.5,y:.5,held,ray:[0,0,0,0,0,1]});
    const toggle=on=>s.call(a(2).$type,on?'Enable':'Disable',a(2),[]);
    tick();
    return {s,tick,send,toggle,a};
}
test('one tracked pinch claims the projected click only within its own enabled action asset and side',()=>{
    const {s,tick,send,toggle,a}=controls();
    send(2,false);tick();
    const presses=[0,0,0,0,0];
    for(const [i,id] of [3,4,5,6,9].entries())s.call(a(id).$type,'add_performed',a(id),[{$nativeDelegate:()=>presses[i]++}]);
    send(2,true);
    assert.deepEqual(tick(),[0,0,0,1,1]);
    assert.deepEqual(tick(),[0,0,0,1,1]);
    assert.deepEqual(presses,[0,0,0,1,1]);
    s.spatial.update({slot:2,cancel:true});
    assert.deepEqual(tick(),[0,0,0,0,0]);
    send(1,true);
    assert.deepEqual(tick(),[1,1,1,0,1]);
    send(1,false);tick();
    toggle(false);
    send(2,true);
    assert.deepEqual(tick(),[1,1,1,0,1]);
    send(2,false);tick();
    toggle(true);
    send(2,true);
    assert.deepEqual(tick(),[0,0,0,1,1]);
    send(2,false);tick();
    send(0,true);
    assert.deepEqual(tick(),[1,1,1,0,1]);
});
test('the tracked trigger preserves an independent physical mouse and concurrent contacts',()=>{
    const {s,tick,send}=controls();
    send(2,true);
    s.actions.setMouse({click:true});
    assert.deepEqual(tick(),[1,0,1,1,1]);
    s.actions.setMouse(null);
    send(1,true);
    assert.deepEqual(tick(),[0,1,0,1,1]);
    send(1,false);
    assert.deepEqual(tick(),[0,0,0,1,1]);
    send(2,false);
    assert.deepEqual(tick(),[0,0,0,0,0]);
});
test('nested OpenXR pose controls keep availability and return tracking-space positions and rotations',()=>{
    const fields=['pointer/position','pointer/rotation','pokePose/position','pokePose/rotation',
        'pinchPose/position','pointer/trackingState','pokePose/isTracked','pinchPose/position/x'];
    const prefix='<HandInteractionPoses>{LeftHand}/';
    const input=fields.map(k=>({type:'action',kind:0,bindings:[{path:prefix+k}]}));
    input.push({type:'action',kind:0,bindings:[{composite:'Vector3Fallback'},
        {part:'first',path:prefix+fields[2]},{part:'second',path:prefix+fields[0]}]});
    const s=polyScene({v:1,input,xr:{hands:true},nodes:[{id:1,enableActions:input.map((_,i)=>i)}]},[]);
    const read=i=>s.actions.at(i).value;
    const ray=[-.2,.1,.3,0,0,1],tick=()=>s.tick(1/60);
    tick();
    s.spatial.update({slot:1,x:.25,y:.35,ray});tick();
    assert.equal(read(0).x,ray[0]);
    assert.equal(read(1).w,1);
    assert.equal(read(5),3);
    assert.equal(read(8).x,ray[0]);
    const frame=hand(1,.11,.23,.37,true,{ray});
    s.spatial.update(frame);tick();
    const at=i=>frame.joints[i*7];
    assert.equal(read(2).x,at(10));
    assert.equal(read(3).w,1);
    assert.equal(read(4).x,(at(5)+at(10))/2);
    assert.equal(read(6),1);
    assert.equal(read(7),read(4).x);
    assert.equal(read(8).x,at(10));
    assert.equal(s.actions.at(2).activeControl.path,prefix+fields[2]);
    s.spatial.update({slot:1,cancel:true});tick();
    assert.equal(s.actions.at(0).activeControl,null);
    assert.equal(s.actions.at(2).activeControl,null);
    assert.equal(s.exceptionCount,0);
});

function mouseAndTouch(reverse=false){
 const input=[{type:'asset',maps:[1]},{type:'map',name:'Pointer',actions:[2,3,4]}];
 for(const part of ['press','position','press']){
   const t={path:'<Touchscreen>/touch*/'+part},m={path:'<Mouse>/'+(part==='press'?'leftButton':'position')};
   input.push({type:'action',map:1,name:'Bind'+input.length,kind:2,
      bindings:input.length===4?[t]:reverse?[t,m]:[m,t]});
 }
 const s=polyScene({v:1,xr:{hands:true},input,touches:true,projectActions:0,
    nodes:[{id:1}]},[]);
 const send=s.broadcast;
 s.broadcast=(fn,args)=>typeof fn==='function'?fn(args[0]):send(fn,args);
 const events=[],tick=()=>{s.tick(1/60);assert.equal(s.exceptionCount,0);return events.splice(0)};
 for(const i of [2,3,4])s.actions.at(i).performed=ctx=>events.push([i,ctx.control.device,ctx.control.name,
    i===3?Math.round(ctx.value.x):ctx.value]);
 const sendHand=(slot,held,x=.5)=>s.spatial.update({slot,x,y:.5,held,ray:[0,0,0,0,0,1]});
 tick();
 return {s,tick,sendHand};
}

test('PassThrough observes one press per projected pointer, across touch slots and primary handoff',()=>{
    for(const reverse of [false,true]){
        const {s,tick,sendHand}=mouseAndTouch(reverse);
        const clicks=events=>events.filter(([id])=>id===2).map(([,device,,value])=>[device,value]);
        const mouse=value=>[['mouse',value]],finger=value=>[['touchscreen',value]];

        // Unity's destructible tile project listens for mouse and all
        // touches on the same action. The press creates nine objects.
        s.pointer(.4,.5,true);
        const start=tick();
        assert.deepEqual(clicks(start),mouse(1));
        assert.equal(start.filter(([id])=>id===3).length,1);
        assert.equal(start.filter(([id])=>id===4).length,1,'other actions still see the finger');
        assert.deepEqual(clicks(tick()),[]);
        s.pointer(.4,.5,false);
        assert.deepEqual(clicks(tick()),mouse(0));

        sendHand(2,true,.6);assert.deepEqual(clicks(tick()),mouse(1));
        sendHand(1,true,.3);assert.deepEqual(clicks(tick()),finger(1));
        sendHand(2,false,.6);assert.deepEqual(clicks(tick()),mouse(0));
        sendHand(1,true,.3);assert.deepEqual(clicks(tick()),[]);
        sendHand(1,false,.3);assert.deepEqual(clicks(tick()),finger(0));

        s.actions.setMouse({click:true});s.pointer(.2,.5,true);
        assert.deepEqual(clicks(tick()).sort(),[...mouse(1),...finger(1)]);
        s.actions.setMouse({click:false});s.pointer(.2,.5,false);
        assert.deepEqual(clicks(tick()).sort(),[...mouse(0),...finger(0)]);
    }
});
