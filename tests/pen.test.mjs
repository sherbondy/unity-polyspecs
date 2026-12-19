import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
const pen='InputSystem.Pen',pointer='InputSystem.Pointer',input='InputSystem.InputControl',sys='InputSystem.InputSystem';
const low='InputSystem.LowLevel.',ps=low+'PenState',trace=low+'InputEventTrace';

function lab(){
    const row=(name,layout,offset,bits,format,bit=0)=>[name==='Pen'?-1:0,name,layout,name,null,[],[],
        name==='Pen'?pen:'InputSystem.Controls.'+layout+'Control',4,layout==='Button'?8:0,'Default','System.Single',[offset,bit,bits,format]];
    const root=[row('Pen','Pen',0,352,'PEN '),row('position','Vector2',0,64,'VEC2'),row('delta','Delta',8,64,'VEC2'),
        row('tilt','Vector2',16,64,'VEC2'),row('pressure','Axis',24,32,'FLT '),row('twist','Axis',28,32,'FLT '),
        row('displayIndex','Integer',34,16,'USHT'),row('radius','Vector2',36,64,'VEC2'),row('press','Button',32,1,'BIT ')];
    for(const [i,k] of ['tip','eraser','barrel1','barrel2','inRange','barrel3','barrel4'].entries())root.push(row(k,'Button',32,1,'BIT ',i));
    const s=polyScene({v:1,nodes:[],aspect:2,input:[],inputPaths:{Pen:root,$items:{}},
        inputLayouts:[['Pen','Pointer'],['Touchscreen','Pointer'],['Pointer',''],['Button','Axis']],
        inputEvents:{platform:11},int64:true,bindingDetails:true,types:{},buffers:true},[],{});
    const call=(kind,m,x,...args)=>s.actions.call(kind,m,x,args);
    const system=(m,...args)=>call(sys,m,null,...args);
    const add=()=>s.actions.call(sys,'AddDevice',null,[null],pen);
    const read=(d,label)=>call(input,'ReadUnprocessedValue',call(pen,'get_'+label,d));
    const emit=(d,p={},...buttons)=>{
        let value={...s.actions.events.zero(ps),...p};
        for(const b of buttons)value=call(ps,'WithButton',value,b,1);
        s.actions.call(sys,'QueueStateEvent',null,[d,value,-1],ps);
    };
    return {s,add,call,system,read,emit,step:()=>system('Update')};
}
test('Pen controls share pressure, barrel aliases and pointer state without inventing a physical stylus',()=>{
    const {add,call,system,read,emit,step}=lab();
    assert.equal(call(pen,'get_current',null),null);
    const a=add(),b=add();
    assert.equal(call(pen,'get_isSupported',null),0);
    assert.equal(call(pointer,'get_current',null),b);
    emit(a,{position:{x:184,y:30},pressure:.875,tilt:{x:.5,y:-.25},twist:.75,displayIndex:1},0,2,4,5,6);
    step();
    assert.equal(call(pointer,'get_current',null),a);
    assert.equal(call(pen,'get_current',null),a);
    assert.equal(read(b,'pressure'),0);
    assert.equal(read(a,'pressure'),.875);
    assert.equal(read(a,'twist'),.75);
    assert.equal(read(a,'displayIndex'),1);
    assert.equal(read(a,'radius').x,0);
    assert.equal(read(a,'tilt').y,-.25);
    assert.equal(read(a,'position').x,184);
    assert.equal(read(a,'press'),1);
    for(const [i,k] of ['tip','eraser','firstBarrelButton','secondBarrelButton','inRange','thirdBarrelButton','fourthBarrelButton'].entries()){
        assert.equal(call(pen,'get_Item',a,i),call(pen,'get_'+k,a));
        assert.equal(read(a,k),[1,0,1,0,1,1,1][i]);
    }
    assert.throws(()=>call(pen,'get_Item',a,7));
    call(pen,'MakeCurrent',b);
    assert.equal(call(pointer,'get_current',null),b);
    system('RemoveDevice',b);
    assert.equal(call(pen,'get_current',null),a);
    system('RemoveDevice',a);
    assert.equal(call(pen,'get_current',null),null);
});

test('Pen deltas accumulate and expire without resetting tilt, twist or pressure and replay into another pen',()=>{
    const {s,add,call,system,read,emit,step}=lab(),d=add(),other=add();
    const rec=call(trace,'.ctor',null,d,4096,0,0,0);
    call(trace,'Enable',rec);
    const tilt={x:.25,y:.5};
    emit(d,{delta:{x:1,y:2},tilt,pressure:.125});
    emit(d,{delta:{x:2,y:3},tilt,twist:.25,pressure:.5},1);
    step();
    assert.equal(read(d,'delta').x,3);
    assert.equal(read(d,'delta').y,5);
    call(trace,'Disable',rec);
    step();
    assert.equal(read(d,'delta').y,0);
    assert.equal(read(d,'tilt').x,.25);
    assert.equal(read(d,'twist'),.25);
    assert.equal(read(d,'pressure'),.5);
    assert.equal(read(d,'eraser'),1);
    const replay=call(trace,'Replay',rec);
    const run=(m,...args)=>call(trace+'+ReplayController',m,replay,...args);
    run('WithDeviceMappedFromTo',d,other);
    run('PlayAllEvents');
    step();
    assert.equal(read(other,'tilt').y,.5);
    assert.equal(read(other,'pressure'),.5);
    assert.equal(read(other,'eraser'),1);
    assert.equal(read(other,'delta').x,3);
    call(trace,'Dispose',rec);
});
