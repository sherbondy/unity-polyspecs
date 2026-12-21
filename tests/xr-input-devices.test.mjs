import test from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';
const {v}=polyMath(),type='XR.InputDevice',group='XR.InputDevices',tracking='XR.InputTracking',nodeType='XR.XRNodeState';
function setup(opt={}){
    let stamp=1715000000000;
    const s=polyScene({v:1,xr:{hands:true,devices:true,history:true,jointMotion:true,origin:1},
        dt:1/50,int64:true,civilTime:true,scheduling:true,camera:2,
        nodes:[{id:1,name:'Origin',p:[4,0,0],s:[2,2,2]},{id:2,parent:1,name:'Head',p:[0,1.5,0]}],types:{}},[],
        {utcMillis:()=>stamp,...opt});
    function frame(side=1,x=0,turn=0,mask=67108863){
        const joints=[];
        for(let i=0;i<26;i++)joints.push(4+2*x,2,.02*i,0,Math.sin(.5*turn),0,Math.cos(.5*turn));
        return {slot:side,joints,mask,x:.5,y:.5,held:side===1,strength:.72,ray:[1,2,3,0,0,1]};
    }
    const send=(...hands)=>{
        for(const h of hands)s.spatial.update(h);
        stamp+=20;s.tick(.02);
    };
    const find=side=>s.call(group,'GetDeviceAtXRNode',null,[side+3]);
    const call=(object,method,...args)=>s.call(object.$type,method,object,args);
    function read(object,method,...args){
        const out=[];
        const result=call(object,method,...args,s.ref(out,0));
        return [result,out[0]];
    }
    function feature(d,name,kind='Vector3',...rest){
        const u=s.call('XR.InputFeatureUsage`1','.ctor',null,[name],kind);
        return read(d,'TryGetFeatureValue',u,...rest);
    }
    const clock=()=>s.call('System.DateTime','get_UtcNow',null,[]);
    return {s,frame,send,find,call,read,feature,clock};
}
test('XR.InputDevice and node events follow acquisition, hand loss, reentry and stable side identities',()=>{
    const {s,frame,send,find,call,feature,read}=setup();
    const events=[];
    for(const name of ['nodeAdded','trackingAcquired','trackingLost','nodeRemoved']){
        const handler={$nativeDelegate:state=>events.push([name,state.nodeType,state.tracked])};
        s.call(tracking,'add_'+name,null,[handler]);
    }
    const list=[];
    send(frame(2,.7),frame(1,.2));
    const left=find(1),right=find(2);
    assert.equal(call(left,'get_isValid'),1);
    assert.equal(call(right,'get_characteristics'),552);
    assert.equal(feature(find(0),'CenterEyePosition')[1].y,1.5);
    assert.ok(Math.abs(feature(left,'DevicePosition')[1].x-.2)<1e-6);
    assert.equal(feature(left,'TriggerButton','System.Boolean')[1],1);
    assert.equal(feature(right,'TriggerButton','System.Boolean')[1],0);
    assert.equal(feature(right,'TriggerButton','System.Single')[0],0);
    assert.equal(feature(left,'BatteryLevel','System.Single')[0],0);
    assert.equal(feature(left,'EyesData','XR.Eyes')[0],0);
    s.call(group,'GetDevicesWithCharacteristics',null,[8,list]);
    assert.deepEqual(list.map(x=>x.node),[4,5]);
    s.call(tracking,'GetNodeStates',null,[list]);
    assert.deepEqual(list.map(x=>x.nodeType),[3,4,5]);
    const saved=read(list[1],'TryGetPosition')[1];
    saved.x=999;
    assert.ok(Math.abs(read(list[1],'TryGetPosition')[1].x-.2)<1e-6);
    send({slot:1,cancel:true});
    assert.equal(call(left,'get_isValid'),0);
    assert.equal(feature(left,'DevicePosition')[0],0);
    assert.equal(call(find(1),'get_characteristics'),0);
    send(frame(1,.9));
    assert.equal(call(left,'get_isValid'),1);
    assert.equal(call(left,'Equals',find(1)),1);
    assert.deepEqual(events.filter(e=>e[1]===4),[['nodeAdded',4,1],['trackingAcquired',4,1],
        ['trackingLost',4,0],['nodeRemoved',4,0],['nodeAdded',4,1],['trackingAcquired',4,1]]);
    assert.equal(feature(left,'DeviceVelocity')[0],0);
});
test('Joint motion and past pose reads share tracking space and exclude future and stale values',()=>{
    const {s,frame,send,find,call,read,feature,clock}=setup();
    const before=clock();
    send(frame(1,.4));
    const left=find(1),start=clock();
    assert.equal(feature(left,'DeviceVelocity')[0],0);
    send(frame(1,.45,.02));
    const current=feature(left,'DeviceVelocity');
    assert.equal(current[0],1);
    assert.ok(Math.abs(current[1].x-2.5)<1e-4);
    assert.ok(Math.abs(feature(left,'DeviceAngularVelocity')[1].y-1)<1e-4);
    assert.equal(feature(left,'DevicePosition','Vector3',before)[0],0);
    assert.ok(Math.abs(feature(left,'DevicePosition','Vector3',start)[1].x-.4)<1e-5);
    const joint={$type:'XR.Hands.XRHandJoint',side:1,index:10};
    assert.equal(call(joint,'get_trackingState'),14);
    assert.ok(Math.abs(read(joint,'TryGetLinearVelocity')[1].x-2.5)<1e-4);
    assert.ok(Math.abs(read(joint,'TryGetAngularVelocity')[1].y-1)<1e-4);
    send(frame(1,.51,.04));
    assert.ok(Math.abs(feature(left,'DeviceAcceleration')[1].x-25)<.01);
    send(frame(1,.55,.05,1));
    assert.equal(read(joint,'TryGetLinearVelocity')[0],0);
    assert.equal(call(joint,'get_trackingState'),0);
    send({slot:1,cancel:true});send(frame());
    assert.equal(feature(left,'DevicePosition','Vector3',start)[0],0);
    assert.equal(read(joint,'TryGetAngularVelocity')[0],0);
});
test('A tracked wrist has five finger chains, stops at each tip and expires on tracking loss',()=>{
    const {s,frame,send,find,read,call,feature}=setup();
    send(frame(2,.5));
    const d=find(2),[ok,h]=feature(d,'HandData','XR.Hand');
    assert.equal(ok,1);
    const root=read(h,'TryGetRootBone')[1];
    const list=[1,2];
    assert.equal(call(root,'TryGetChildBones',list),1);
    assert.deepEqual(list.map(x=>x.index),[2,6,11,16,21]);
    assert.equal(read(root,'TryGetParentBone')[0],0);
    let last;
    for(let i=0;i<5;i++){
        const parts=[];
        assert.equal(call(h,'TryGetFingerBones',i,parts),1);
        assert.equal(parts.length,i?5:4);
        let prev=root;
        for(const part of parts){
            const [got,parent]=read(part,'TryGetParentBone');
            assert.equal(got,1);
            assert.equal(call(parent,'Equals',prev),1);
            assert.equal(read(part,'TryGetPosition')[1].x,.5);
            assert.equal(read(part,'TryGetRotation')[1].w,1);
            prev=part;
        }
        const dest=[1];
        assert.equal(call(prev,'TryGetChildBones',dest),1);
        assert.equal(dest.length,0);
        last=prev;
    }
    send({slot:2,cancel:true});
    assert.equal(read(last,'TryGetPosition')[0],0);
    assert.equal(call(h,'TryGetFingerBones',1,list),0);
    assert.equal(list.length,0);
    assert.equal(read(h,'TryGetRootBone')[0],0);
});
test('XR usage enumeration and haptic requests describe only features available to the current device',()=>{
    const pulses=[];
    let linked=false;
    const {s,send,find,frame,call,read}=setup({
        hapticAvailable:side=>side===2&&linked,
        haptic:(...p)=>{pulses.push(p);return true}
    });
    send(frame(2),frame(1));
    const d=find(2);
    const entries=[null];
    assert.equal(call(d,'TryGetFeatureUsages',entries),1);
    assert.equal(entries.some(e=>e.name==='DeviceVelocity'),false);
    const p=entries.find(x=>x.name==='DevicePosition'),state=entries.find(x=>x.name==='TrackingState');
    assert.equal(call(p,'get_type'),'Vector3');
    assert.equal(call(state,'get_type'),'System.UInt32');
    const convert=kind=>s.call('XR.InputFeatureUsage','As',p,[],kind);
    const typed=convert('Vector3');
    assert.equal(call(typed,'get_name'),'DevicePosition');
    assert.equal(read(d,'TryGetFeatureValue',typed)[0],1);
    assert.equal(call(p,'Equals',s.call(typed.$type,'op_Explicit',null,[typed])),1);
    assert.throws(()=>convert('System.Boolean'),/does not match/);
    assert.equal(read(d,'TryGetHapticCapabilities')[0],0);
    assert.equal(call(d,'SendHapticImpulse',0,.2,.1),0);
    linked=true;
    const [enabled,caps]=read(d,'TryGetHapticCapabilities');
    assert.equal(enabled,1);
    assert.equal(call(caps,'get_numChannels'),1);
    assert.equal(call(caps,'get_supportsImpulse'),1);
    assert.equal(call(caps,'get_supportsBuffer'),0);
    assert.equal(call(d,'SendHapticBuffer',0,[1]),0);
    assert.equal(call(d,'SendHapticImpulse',1,.2,.1),0);
    assert.equal(call(find(1),'SendHapticImpulse',0,.2,.1),0);
    assert.equal(call(d,'SendHapticImpulse',0,.2,.1),1);
    call(d,'StopHaptics');
    assert.deepEqual(pulses,[[2,.2,.1,0],[2,0,0,0]]);
    send({slot:2,cancel:true});
    assert.equal(call(d,'TryGetFeatureUsages',entries),0);
    assert.equal(entries.length,0);
});
