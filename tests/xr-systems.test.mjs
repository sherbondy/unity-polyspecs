import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyMath,polyScene} from '../tools/runtime.mjs';
const M=polyMath(),{v,q}=M;
const input='XR.XRInputSubsystem',definition=input+'Descriptor',dev='XR.InputDevice';
function scene(){
    let stamp=1715000000000;
    const tracker={position:v(5,3,-2),valid:true,allow:true,moves:0,
        canRecenter(){return this.allow&&this.valid},
        recenter(){
            if(!this.canRecenter())return false;
            this.position=v(4,0,0);this.moves++;return true;
        },
        pose(){return this.valid?{position:this.position,rotation:q()}:null}};
    const s=polyScene({v:1,xr:{hands:true,devices:true,history:true,jointMotion:true,origin:1,integratedInput:true},
        dt:1/50,collections:true,int64:true,civilTime:true,scheduling:true,camera:2,
        xrDisplay:{enabled:0,renderViewportScale:0,eyeTextureResolutionScale:0},
        nodes:[{id:1,name:'Origin',p:[4,0,0],s:[2,2,2]},{id:2,parent:1,name:'Head',p:[0,1.5,0]}],types:{}},[],
        {utcMillis:()=>stamp,xrTracking:tracker});
    const invoke=(type,target,name,...args)=>s.call(type,name,target,args);
    function services(type,meta=false){
        const list=[0];
        s.call('SubsystemManager',meta?'GetSubsystemDescriptors':'GetSubsystems',null,[list],type);
        return list;
    }
    const singleton=services(input)[0],descriptor=services(definition,true)[0];
    const act=(name,...args)=>invoke(input,singleton,name,...args);
    const get=()=>invoke('XR.InputDevices',null,'GetDeviceAtXRNode',3);
    const legacy=(name,...args)=>invoke('XR.InputTracking',null,name,...args);
    const tick=()=>{stamp+=20;s.xrSystems.beforeInput();s.tick(.02)};
    function read(d,name,kind='Vector3',...args){
        const u=s.call('XR.InputFeatureUsage`1','.ctor',null,[name],kind);
        const out=[];
        return [invoke(dev,d,'TryGetFeatureValue',u,...args,s.ref(out,0)),out[0]];
    }
    return {s,tracker,services,singleton,descriptor,act,invoke,get,legacy,tick,read};
}
test('XR input is discoverable through only its own subsystem and descriptor hierarchies',()=>{
    const {services,singleton:x,descriptor:d,invoke,act}=scene();
    assert.ok(x&&d);
    for(const t of ['ISubsystem','IntegratedSubsystem','IntegratedSubsystem`1','IntegratedSubsystem`1<'+definition+'>'])
        assert.ok(services(t).includes(x),t);
    for(const t of ['ISubsystemDescriptor','IntegratedSubsystemDescriptor','IntegratedSubsystemDescriptor`1<'+input+'>'])
        assert.ok(services(t,true).includes(d),t);
    for(const t of ['XR.XRDisplaySubsystem','IntegratedSubsystem`1<XR.XRDisplaySubsystemDescriptor>','SubsystemsImplementation.SubsystemWithProvider'])
        assert.ok(!services(t).includes(x));
    assert.equal(invoke('ISubsystemDescriptor',d,'get_id'),'PolySpecs-Input');
    assert.equal(invoke(definition,d,'get_disablesLegacyInput'),0);
    assert.equal(invoke('IntegratedSubsystemDescriptor`1',d,'Create'),x);
    assert.equal(invoke('ISubsystem',x,'get_running'),1);
    assert.equal(act('GetTrackingOriginMode'),1);
    assert.equal(act('GetSupportedTrackingOriginModes'),1);
    for(const mode of [0,2,3,4,8,16])assert.equal(act('TrySetTrackingOriginMode',mode),0);
    assert.equal(act('TrySetTrackingOriginMode',1),1);
    const boundary=[v()];
    assert.equal(act('TryGetBoundaryPoints_AsList',boundary),0);
    assert.equal(boundary.length,0);
});
test('Stop, restart and replacement preserve service ownership and never resurrect stale device IDs',()=>{
    const {get,s,services,act,invoke,singleton:x,descriptor:d,tick}=scene();
    const changes=[];
    for(const kind of ['deviceConnected','deviceDisconnected'])
        invoke('XR.InputDevices',null,'add_'+kind,{$nativeDelegate:h=>changes.push([kind,h.node])});
    tick();
    const h=get(),ids=[];
    act('TryGetDeviceIds_AsList',ids);
    assert.equal(ids.length,1);
    assert.deepEqual(invoke(dev,null,'.ctor',ids[0]),h);
    assert.equal(invoke(dev,h,'get_subsystem'),x);
    invoke('IntegratedSubsystem',x,'Stop');
    assert.equal(act('GetTrackingOriginMode'),0);
    assert.equal(act('TryRecenter'),0);
    assert.equal(invoke(dev,h,'get_isValid'),0);
    assert.equal(invoke(dev,h,'get_subsystem'),null);
    const stopped=[];
    act('TryGetDeviceIds_AsList',stopped);
    assert.deepEqual(stopped,[]);
    invoke('ISubsystem',x,'Start');
    assert.equal(invoke(dev,h,'get_isValid'),1);
    assert.deepEqual(changes,[['deviceConnected',3],['deviceDisconnected',3],['deviceConnected',3]]);
    invoke('ISubsystem',x,'Destroy');
    assert.equal(services(input).length,0);
    assert.equal(invoke('ISubsystem',x,'get_running'),0);
    const fresh=invoke('ISubsystemDescriptor',d,'Create');
    assert.notEqual(fresh,x);
    assert.equal(invoke('ISubsystem',fresh,'get_running'),0);
    invoke('ISubsystem',fresh,'Start');
    invoke('ISubsystem',x,'Stop');
    assert.equal(invoke(dev,get(),'get_subsystem'),fresh);
    assert.equal(invoke(dev,h,'get_isValid'),0);
    assert.equal(invoke(dev,invoke(dev,null,'.ctor',ids[0]),'get_isValid'),0);
    assert.equal(invoke(dev,get(),'Equals',h),0);
    assert.equal(invoke(dev,s.xrDevices.zero(dev),'get_subsystem'),null);
});
test('Recenter is atomic with input sampling, with no synthetic speed or old-origin history',()=>{
    const {get,s,tracker,act,singleton:x,tick,read,legacy}=scene();
    tick();
    const h=get(),events=[];
    const stamp=s.call('System.DateTime','get_UtcNow',null,[]);
    const position=()=>read(h,'DevicePosition');
    assert.deepEqual(position(),[1,v(.5,1.5,-1)]);
    x.trackingOriginUpdated={$nativeDelegate:provider=>events.push([provider===x,position()])};
    tracker.position.x+=1;tick();
    assert.equal(read(h,'DeviceVelocity')[0],1);
    assert.deepEqual(read(h,'DevicePosition','Vector3',stamp),[1,v(.5,1.5,-1)]);
    assert.equal(act('TryRecenter'),1);
    legacy('Recenter');
    assert.equal(tracker.moves,0);
    assert.deepEqual(position(),[1,v(1,1.5,-1)]);
    tick();
    assert.deepEqual(events,[[true,[1,v()]]]);
    assert.equal(tracker.moves,1);
    assert.deepEqual(read(h,'DeviceVelocity'),[0,v()]);
    assert.equal(read(h,'DevicePosition','Vector3',stamp)[0],0);
    tick();
    assert.equal(events.length,1);
    assert.deepEqual(read(h,'DeviceVelocity'),[1,v()]);
    tracker.allow=false;
    assert.equal(act('TryRecenter'),0);
    tick();assert.equal(events.length,1);
});
test('Head tracking loss, restoration and legacy position suppression stay distinct from disconnect',()=>{
    const {get,tracker,act,invoke,tick,read,legacy}=scene();
    const events=[];
    for(const name of ['trackingAcquired','trackingLost','nodeRemoved'])
        legacy('add_'+name,{$nativeDelegate:x=>events.push([name,x.nodeType])});
    tick();
    const h=get();
    legacy('set_disablePositionalTracking',1);
    assert.equal(legacy('get_disablePositionalTracking'),1);
    assert.deepEqual(legacy('GetLocalPosition',3),v());
    assert.deepEqual(read(h,'DevicePosition'),[1,v(.5,1.5,-1)]);
    legacy('set_disablePositionalTracking',0);
    assert.deepEqual(legacy('GetLocalPosition',2),v(.5,1.5,-1));
    tracker.valid=false;tick();
    assert.equal(act('TryRecenter'),0);
    assert.equal(invoke(dev,h,'get_isValid'),1);
    assert.deepEqual(read(h,'DevicePosition'),[0,v()]);
    tracker.valid=true;tick();
    assert.deepEqual(read(h,'DeviceVelocity'),[0,v()]);
    assert.deepEqual(events,[['trackingAcquired',3],['trackingLost',3],['trackingAcquired',3]]);
});
test('No Unity display or eye tracker means failed telemetry queries, never fabricated gaze',()=>{
    const {s,invoke,services,get,read,tick}=scene();
    tick();
    assert.equal(services('XR.XRDisplaySubsystem').length,0);
    const stub={$type:'XR.XRDisplaySubsystemDefault'};
    for(const name of ['TryGetDisplayRefreshRate','TryGetMotionToPhoton','TryGetCompositorGPUTimeLastFrame']){
        const out=[11];
        assert.throws(()=>invoke('XR.XRDisplaySubsystem',stub,name,s.ref(out,0)),{$type:'System.NullReferenceException'});
        assert.equal(out[0],11);
    }
    const settings=(name,value)=>invoke('XR.XRSettings',null,name,value);
    settings('set_enabled',1);
    settings('set_eyeTextureResolutionScale',1.25);
    settings('set_renderViewportScaleInternal',.5);
    for(const k of ['enabled','eyeTextureResolutionScale','appliedRenderViewportScale'])
        assert.equal(settings('get_'+k),0);
    assert.equal(read(get(),'EyesData','XR.Eyes')[0],0);
    for(const name of ['EyePosition','EyeRotation','FixationPoint','EyeOpenAmount']){
        const out=[11];
        const args=name==='FixationPoint'?[]:[1];
        assert.equal(invoke('XR.Eyes',null,'Eyes_TryGet'+name,0,0,...args,s.ref(out,0)),0);
        assert.deepEqual(out[0],name==='EyeRotation'?q(0,0,0,0):name==='EyeOpenAmount'?0:v());
    }
});
test('Switching from rotation tracking to world tracking cannot manufacture a translation sample',()=>{
    const {get,tracker,tick,read}=scene();
    const h=get(),mode=()=>read(h,'TrackingState','XR.InputTrackingState')[1];
    const pose=tracker.pose;
    tracker.pose=()=>({rotation:q()});
    tick();
    assert.equal(mode(),2);
    tick();
    assert.equal(mode(),10);
    tick();
    assert.equal(mode(),42);
    assert.deepEqual(read(h,'DevicePosition'),[0,v()]);
    assert.deepEqual(read(h,'DeviceRotation','Quaternion'),[1,q()]);
    tracker.pose=pose;tick();
    assert.equal(mode(),43);
    assert.equal(read(h,'DeviceVelocity')[0],0);
    tick();
    assert.equal(mode(),47);
    tick();
    assert.equal(mode(),63);
});
test('Suspending a scene cancels pending re-centering and drops the previous velocity history',()=>{
    const {get,s,tracker,tick,act,read}=scene();
    tick();tick();
    const h=get();
    assert.equal(read(h,'DeviceVelocity')[0],1);
    assert.equal(act('TryRecenter'),1);
    s.pause(true);assert.equal(act('TryRecenter'),0);
    s.pause(false);tick();
    assert.equal(tracker.moves,0);
    assert.equal(read(h,'DeviceVelocity')[0],0);
});
test('Lens re-centering moves only the content stage, preserving signs, scale and device tracking state',()=>{
    const source=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/xrSystems.js','utf8');
    const open=new Function('NativeARTrackingState','DeviceTrackingMode',source+';return polyLensOrigin')({Normal:1},{Rotation:0,World:2});
    const p=v(60,9,-200),r=q(.5,.5,.5,.5),writes=[];
    let state=1,mode=2;
    const tracker={getNativeARTrackingState:()=>state,getActualDeviceTrackingMode:()=>mode,
        resetTracking(){throw Error('global mutation')}};
    const script={getSceneObject:()=>({getComponent:key=>key==='Component.DeviceTracking'?tracker:null})};
    const camera={getTransform:()=>({getWorldPosition:()=>p,getWorldRotation:()=>r})};
    const transform={getWorldRotation:()=>({invert:()=>({multiply:x=>x})}),
        getInvertedWorldTransform:()=>({multiplyPoint:x=>x}),
        setWorldPosition:x=>writes.push(x),setWorldRotation:x=>writes.push(x)};
    const stage={getTransform:()=>transform},root={getTransform:()=>({...transform,
        getInvertedWorldTransform:()=>({multiplyPoint:x=>M.scale(x,1/30)})})};
    const make=doc=>open(M,doc,script,camera,stage,root),live=make({});
    assert.deepEqual(live.pose(),{position:v(2,.3,200/30),rotation:q(-.5,-.5,.5,.5)});
    assert.deepEqual(make({display:true}).pose().position,v(.6,.09,2));
    for(const doc of [{display:true},{followViewer:true},{followCamera:true}])
        assert.equal(make(doc).recenter(),false);
    mode=0;
    assert.equal(live.pose().position,undefined);
    assert.equal(live.recenter(),false);
    mode=2;state=0;
    assert.equal(live.pose(),null);
    assert.equal(live.recenter(),false);
    state=1;assert.equal(live.recenter(),true);
    assert.deepEqual(writes,[p,r]);
});
