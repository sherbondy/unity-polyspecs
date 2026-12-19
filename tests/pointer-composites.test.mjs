import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene} from '../tools/runtime.mjs';

function rig(reverse=false){
    const type='Player.StrokeComposite';
    const binder={value:'Player.Mark',size:16,name:'StrokeComposite',ctor:0,read:1,parameters:{},
        parts:{point:['point','Vector2'],tip:['tip','Button'],serial:['serial','Integer']}};
    const program=[()=>{},(s,[x,ref])=>{
        const ctx=(method,part,spec)=>s.actions.call('InputSystem.InputBindingCompositeContext',method,s.get(ref),[part],spec);
        return {$type:'Player.Mark',$struct:true,tip:ctx('ReadValueAsButton',x.tip),
            point:ctx('ReadValue',x.point,{value:'Vector2',magnitude:2}),
            serial:x.serial?ctx('ReadValue',x.serial,{value:'System.Int32'}):0};
    }];
    const cursor=[{composite:'stroke'},{part:'tip',path:'<Mouse>/leftButton'},{part:'point',path:'<Mouse>/position'},
        {part:'tip',path:'<Pen>/tip'},{part:'point',path:'<Pen>/position'}];
    const finger=i=>[{composite:'stroke'},...['press','position','touchId'].map((name,j)=>
        ({part:['tip','point','serial'][j],path:'<Touchscreen>/touch'+i+'/'+name}))];
    const rows=[cursor,finger(0),finger(1)];
    const input=[{type:'action',name:'Paint',kind:0,bindings:(reverse?rows.reverse():rows).flat()}];
    const s=polyScene({v:1,camera:1,aspect:2,viewportWidth:600,touches:true,xr:{hands:true},input,
        inputComposites:true,inputProcessors:true,bindingDetails:true,valueContracts:true,nodes:[{id:1,camera:true}],
        types:{$composites:{[type]:binder}}},program);
    s.actions.call('InputSystem.InputSystem','RegisterBindingComposite',null,[null],type);
    const a=s.actions.at(0),output=[];
    const call=(op,...args)=>s.actions.call('InputSystem.InputAction',op,a,args);
    call('add_performed',{$nativeDelegate:ctx=>{
        const {serial,tip,point}=ctx.value;
        output.push([ctx.control.device,serial,tip,Math.round(point.x),Math.round(point.y)]);
    }});
    call('Enable');
    const move=(x,held,slot=2)=>s.spatial.update({x,y:.5,held,slot});
    const tick=()=>s.tick(.02);
    return {s,a,move,tick,output,call};
}

test('An unmeasured composite follows the original hand contact across drag and release, independent of binding order',()=>{
    for(const reverse of [false,true]){
        const {a,move,tick,output}=rig(reverse);
        move(.1,false);tick();
        assert.equal(a.activeControl.device,'mouse');
        output.length=0;
        move(.1,true);tick();tick();
        move(.3,true);tick();
        move(.42,false);tick();tick();
        assert.deepEqual(output,[['touchscreen',1,1,60,150],['touchscreen',1,1,180,150],['touchscreen',1,0,252,150]]);
        move(.28,false);tick();
        assert.equal(a.activeControl.device,'mouse');
    }
});
test('Press, motion and release in one host frame still reach nested managed values in order',()=>{
    const {s,move,tick,output,call}=rig();
    move(.2,false);tick();output.length=0;
    move(.22,true);move(.25,true);move(.28,false);tick();
    assert.deepEqual(output,[['touchscreen',1,1,132,150],['touchscreen',1,1,150,150],['touchscreen',1,0,168,150]]);
    call('Disable');output.length=0;
    move(.3,true);tick();s.spatial.update({slot:2,cancel:true});tick();
    assert.deepEqual(output,[]);
});
test('Consecutive fingers each keep their own ID, including loss of tracking',()=>{
    const {s,move,tick,output}=rig();
    move(.1,false);tick();output.length=0;
    move(.12,true,2);tick();move(.65,true,1);tick();
    move(.27,true,2);tick();s.spatial.update({slot:1,cancel:true});tick();
    move(.36,false,2);tick();
    assert.deepEqual(output,[['touchscreen',1,1,72,150],['touchscreen',2,1,390,150],
        ['touchscreen',1,1,162,150],['touchscreen',2,0,390,150],['touchscreen',1,0,216,150]]);
});
test('A hardware mouse can take over after a finger on a different device',()=>{
    const {s,move,tick,a,output}=rig();
    move(.1,true);tick();move(.2,false);tick();output.length=0;
    s.actions.setMouse({click:1});tick();
    assert.equal(a.activeControl.device,'mouse');
    assert.equal(a.value.tip,1);
    assert.equal(a.value.serial,0);
    assert.equal(output.length,1);
});
