import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const buttons=[
    ['PrimaryButton',2,0],['SecondaryButton',3,1],['MenuButton',6,7],
    ['GripButton',4,5],['TriggerButton',14,15],['PrimaryTouch',12,10],['SecondaryTouch',13,11],
    ['Primary2DAxisClick',8,9],['Secondary2DAxisClick',18,19],['Primary2DAxisTouch',16,17],
];
const axis=(name,axis,joy=0,invert=false)=>({name,type:2,axis,joy,invert,dead:.05});

function setup({handAxes=true,actions=true}={}){
    const axes=[
        ...Array.from({length:20},(_,n)=>axis('Analog'+n,n)),
        ...Array.from({length:20},(_,n)=>({type:0,name:'Click'+n,positive:['joystick button '+n],
            negative:[],sensitivity:100,gravity:100})),
        axis('Inverted',4,1,true),axis('Pad 2',9,2),axis('Either trigger',8),axis('Either trigger',9),
    ];
    const input=actions?['primary2DAxis','trigger','primaryButton'].map(key=>({
        type:'action',kind:0,bindings:[{path:'<XRController>{RightHand}/'+key}]})):null;
    const s=polyScene({v:1,input,inputManager:{axes,keys:[],names:axes.map(a=>a.name),xrControllers:true,handAxes},
        xr:{hands:true,devices:true},nodes:[{id:1,enableActions:actions?[0,1,2]:[]}]},[]);
    const submit=(side,held=false)=>{
        const joints=[];
        for(let i=0;i<26;i++)joints.push(side*.015,.01*i,1,0,0,0,1);
        s.spatial.update({slot:side,joints,mask:67108863,held,strength:held?0.85:0.03,x:.5,y:.5,ray:[0,0,0,0,0,1]});
    };
    const feature=(side,name,kind='System.Boolean')=>{
        const d=s.call('XR.InputDevices','GetDeviceAtXRNode',null,[side+3]);
        const u=s.call('XR.InputFeatureUsage`1','.ctor',null,[name],kind);
        const out=[];
        const found=s.call('XR.InputDevice','TryGetFeatureValue',d,[u,s.ref(out,0)]);
        return found?out[0]:undefined;
    };
    const read=(method,...args)=>s.call('Input',method,null,args);
    const val=n=>read('GetAxisRaw',typeof n==='number'?'Analog'+n:n);
    const tick=()=>s.tick(.02);
    tick();
    return {s,submit,feature,read,val,tick};
}

test('The legacy joystick, Input System and XR feature queries see the same normalized sample',()=>{
    const {s,submit,feature,read,val,tick}=setup();
    submit(1);submit(2);
    const control={primary2DAxis:[3,4],secondary2DAxis:[-.5,.25],trigger:.75,grip:.25,primaryButton:true};
    s.actions.setController(1,{primary2DAxis:[-.5,-.25],trigger:.25,grip:.75,secondary2DAxis:[.25,.5]});
    s.actions.setController(2,control);
    control.primary2DAxis[0]=0;
    tick();
    for(const [axis,value] of [[0,-.5],[1,.25],[3,.6],[4,-.8],[8,.25],[9,.75],[10,.75],[11,.25],
        [16,.25],[17,-.5],[18,-.5],[19,-.25],['Either trigger',.75],['Pad 2',0],['Inverted',.8]])
        assert.equal(val(axis),Math.fround(value),String(axis));
    assert.equal(read('GetButtonDown','Click0'),1);
    assert.equal(read('GetButton','Click2'),0);
    assert.equal(feature(1,'GripButton'),1);
    assert.equal(feature(2,'GripButton'),0);
    assert.equal(feature(2,'Trigger','System.Single'),.75);
    assert.equal(feature(2,'PrimaryButton'),1);
    const a=feature(2,'Primary2DAxis','Vector2');
    assert(Math.abs(a.x-.6)<1e-6&&Math.abs(a.y-.8)<1e-6);
    a.x=99;
    assert(Math.abs(feature(2,'Primary2DAxis','Vector2').x-.6)<1e-6);
    assert(Math.abs(s.actions.at(0).value.x-.6)<1e-6);
    assert.equal(s.actions.at(1).value,.75);
    assert.equal(s.actions.at(2).value,1);
    tick();
    assert.equal(read('GetButtonDown','Click0'),0);
    assert.equal(read('GetButton','Click0'),1);
});

test('Every XR button maps independently on both sides without requiring an Input Action asset',()=>{
    const {s,submit,read,feature,tick}=setup({handAxes:false,actions:false});
    assert(!s.actions);
    for(const side of [1,2]){
        submit(side);
        for(const button of buttons){
            const usage=button[0],name=usage[0].toLowerCase()+usage.slice(1);
            s.controllers.set(side,{[name]:true});
            tick();
            assert.equal(feature(side,usage),1,usage);
            for(let i=0;i<20;i++){
                assert.equal(read('GetButtonDown','Click'+i),+(i===button[side]),usage+' '+i);
                assert.equal(read('GetKey','joystick 1 button '+i),+(i===button[side]),usage+' '+i);
            }
            s.controllers.set(side,null);
            tick();
            assert.equal(read('GetButtonUp','Click'+button[side]),1);
        }
    }
});

test('Loss, explicit release and reset do not revive stale inputs during reacquisition',()=>{
    const {s,submit,read,feature,val,tick}=setup();
    submit(1,true);submit(2,true);tick();
    assert.equal(val(9),Math.fround(.85));
    assert.equal(read('GetButtonDown','Click15'),1);
    s.controllers.set(2,{trigger:0,primary2DAxisClick:true});tick();
    assert.equal(val(9),0);
    assert.equal(read('GetButtonUp','Click15'),1);
    assert.equal(read('GetButtonDown','Click9'),1);
    assert.equal(feature(2,'TriggerButton'),0);
    s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(read('GetButtonUp','Click9'),1);
    assert.equal(read('GetButton','Click14'),1);
    assert.equal(val(9),0);
    assert.equal(feature(2,'Primary2DAxisClick'),undefined);
    submit(2);tick();
    assert.equal(read('GetButtonDown','Click9'),0);
    assert.equal(read('GetButton','Click9'),0);
    s.controllers.set(2,{trigger:.8,primary2DAxis:[.5,.25]});tick();
    assert.equal(read('GetButtonDown','Click15'),1);
    s.pause(true);s.pause(false);tick();
    assert.equal(val(3),0);
    assert.equal(read('GetButton','Click15'),0);
});

test('Controller inputs coexist with gamepads and bad samples leave the previous value intact',()=>{
    const {s,submit,read,val,tick}=setup({handAxes:false});
    submit(1,true);submit(2,true);tick();
    assert.equal(val(8),0);
    assert.equal(read('GetButton','Click15'),0);
    s.controllers.set(2,{trigger:.5,primary2DAxis:[-.25,.5],primaryButton:true});
    s.legacy.setJoystick(2,{name:'External',axes:[0,0,0,.8,0,0,0,0,0,.75],buttons:[0]});
    tick();
    assert.deepEqual(Array.from(read('GetJoystickNames')),['SPECS XR Controllers','External']);
    assert.equal(val('Pad 2'),.75);
    assert.equal(val(3),Math.fround(.8));
    assert.equal(read('GetButtonDown','Click0'),1);
    for(const bad of [{primary2DAxis:[NaN,0]},{trigger:Infinity},{grip:NaN}])
        assert.throws(()=>s.controllers.set(2,bad),/finite/);
    assert.throws(()=>s.controllers.set(3,{}),/right/);
    s.legacy.setJoystick(2,null);tick();
    assert.equal(val(9),.5);
    assert.equal(val(3),-.25);
    assert.equal(read('GetButton','Click0'),1);
    assert.equal(read('GetButtonUp','Click0'),0);
    s.controllers.set(2,null);tick();
    assert.equal(read('GetButtonUp','Click0'),1);
    assert.equal(read('GetButton','Click0'),0);
});

test('Buttons and axes work before tracking without reporting a pose or a tracking event',()=>{
    const {s,feature,tick,submit,val}=setup();
    const events=[];
    const watch=name=>s.call('XR.InputDevices','add_'+name,null,[{$nativeDelegate:x=>events.push([name,x.node])}]);
    const motion=name=>s.call('XR.InputTracking','add_'+name,null,[{$nativeDelegate:x=>events.push([name,x.nodeType])}]);
    watch('deviceConnected');watch('deviceDisconnected');
    motion('trackingAcquired');motion('trackingLost');motion('nodeAdded');motion('nodeRemoved');
    s.controllers.set(2,{trigger:.4,primaryButton:true,primary2DAxis:[-.5,0]});
    tick();
    assert.equal(feature(2,'PrimaryButton'),1);
    assert.equal(feature(2,'TriggerButton'),0);
    assert.equal(val(3),-.5);
    assert.equal(feature(2,'IsTracked'),0);
    assert.equal(feature(2,'DevicePosition','Vector3'),undefined);
    assert.equal(feature(2,'HandData','XR.Hand'),undefined);
    assert.deepEqual(events,[['deviceConnected',5],['nodeAdded',5]]);
    submit(2);tick();
    assert.equal(feature(2,'IsTracked'),1);
    assert.equal(feature(2,'DeviceVelocity','Vector3'),undefined);
    assert.equal(feature(2,'PrimaryButton'),1);
    assert.deepEqual(events.slice(2),[['trackingAcquired',5]]);
    submit(2);tick();
    assert.equal(feature(2,'DeviceVelocity','Vector3')?.x,0);
    s.spatial.update({slot:2,cancel:true});
    s.controllers.set(2,{trigger:.7,primaryButton:false});
    tick();
    assert.deepEqual(events.slice(3),[['trackingLost',5]]);
    assert.equal(feature(2,'IsTracked'),0);
    assert.equal(feature(2,'PrimaryButton'),0);
    assert.equal(feature(2,'TriggerButton'),1);
    assert.equal(feature(2,'DevicePosition','Vector3'),undefined);
    assert.throws(()=>s.controllers.set(2,'oops'),/sample/);
    s.controllers.set(2,null);tick();
    assert.deepEqual(events.slice(4),[['nodeRemoved',5],['deviceDisconnected',5]]);
    assert.equal(feature(2,'PrimaryButton'),undefined);
});
