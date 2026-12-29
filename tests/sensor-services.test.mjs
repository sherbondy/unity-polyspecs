import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadExample,polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),{v,q,axisAngle}=M;
const approx=(a,b,tolerance=1e-5)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tolerance,a+' expected '+b);
const unity='InputSystem.',settings=unity+'InputSettings',legacy='LocationService';
function rig(options={},config={},extra={}){
    const {inputLayouts,inputPaths,inputSettings}=loadExample('hand-lab').doc;
    const s=polyScene({v:1,host:{},nodes:[],types:{},viewportWidth:1200,aspect:1.5,inputLayouts,inputPaths,
        inputSettings,input:[],buffers:true,int64:true,valueContracts:true,inputEvents:{platform:11},
        sensors:{motion:true,location:true,pen:true,mouse:true,...config},...extra},[],options);
    const call=(type,name,x,...args)=>s.call(type,name,x,args);
    const api=(name,...args)=>call(unity+'InputSystem',name,null,...args);
    const service=(name,...args)=>call(legacy,name,null,...args);
    const input=(name,...args)=>call('Input',name,null,...args);
    const gyro=(name,...args)=>call('Gyroscope',name+'_Internal',null,0,...args);
    const device=type=>call(unity+type,'get_current',null);
    const value=(d,k,raw=false)=>call(unity+'InputControl',raw?'ReadUnprocessedValue':'ReadValue',call(unity+'InputControl','get_Item',d,k));
    const enable=(d,on=true)=>api(on?'EnableDevice':'DisableDevice',d);
    return {s,call,api,service,input,gyro,device,value,enable,step:(t=1/60)=>s.tick(t)};
}
function gps(){
    const requests=[],headings=[],changes=[],closed=[];
    const provider={open:()=>({
        configure:(a,d)=>{changes.push([a,d]);return 0},
        heading:fn=>headings.push(fn),
        position:(accept,reject)=>requests.push({accept,reject}),close:()=>closed.push(true)
    })};
    const fix=(timestamp,longitude=179.99998,latitude=2)=>({timestamp,longitude,latitude,
        horizontalAccuracy:8,verticalAccuracy:15,altitude:-2.1});
    const {s,service,call,device,value,enable,step}=rig({location:provider});
    const d=device('LocationSensor'),c=device('CompassSensor');
    const location=(k,...args)=>call(unity+'LocationSensor',k,d,...args);
    return {requests,headings,changes,closed,s,service,call,device,value,enable,step,fix,d,c,location};
}

test('Location is opt-in. An unavailable source has no physical sensors or permission',()=>{
    let opens=0;
    for(const off of [false,true]){
        const {call,device,input,gyro,service,step,api}=off?
            rig({location:{open:()=>opens++},headMotion:{read:()=>opens++}},{motion:false,location:false}):rig();
        assert.equal(device('Accelerometer'),null);
        for(const k of ['Accelerometer','Gyroscope','LocationService'])assert.equal(call('SystemInfo','get_supports'+k,null),0);
        assert.equal(service('IsServiceEnabledByUser'),0);
        assert.equal(service('GetLocationStatus'),0);
        service('StartUpdatingLocation');step();
        assert.equal(service('GetLocationStatus'),3);
        assert.equal(input('GetGyroInternal'),0);
        assert.equal(input('get_isGyroAvailable'),0);
        gyro('setEnabled',1);assert.equal(gyro('getEnabled'),0);
        service('StopUpdatingLocation');assert.equal(service('GetLocationStatus'),0);
        const manual=api('AddDevice','LocationSensor');
        assert.equal(call(unity+'LocationSensor','get_status',manual),0);
        assert.equal(call(unity+'LocationSensor','get_isEnabledByUser',manual),0);
    }
    assert.equal(opens,0);
});
test('A single shared service applies independent accuracy and dateline-safe distance filters',()=>{
    const {requests,changes,closed,step,service,call,value,location,enable,d,s,fix}=gps();
    assert.ok(d);step();
    assert.equal(requests.length,0);assert.equal(changes.length,0);
    assert.equal(location('get_isEnabledByUser'),1);
    assert.equal(location('get_status'),0);
    service('SetDesiredAccuracy',25);service('SetDistanceFilter',50);
    service('StartUpdatingLocation');assert.equal(service('GetLocationStatus'),1);
    assert.deepEqual(changes,[[25,50]]);
    step();step();assert.equal(requests.length,1);
    const p0=fix(1250.125);
    requests.shift().accept(p0);
    assert.equal(service('GetLocationStatus'),2);
    assert.equal(service('GetLastLocation').m_Timestamp,1250.125);
    assert.equal(service('GetLastLocation').m_Altitude,Math.fround(-2.1));
    location('Configure',5,1);
    enable(d);assert.deepEqual(changes.at(-1),[5,1]);
    step();requests.shift().accept(fix(1251.875,-179.99998));step();
    assert.equal(service('GetLastLocation').m_Timestamp,1250.125);
    assert.equal(location('get_status'),2);
    assert.equal(value(d,'timestamp'),1251.875);
    assert.equal(value(d,'longitude'),Math.fround(-179.99998));
    assert.equal(value(d,'horizontalAccuracy'),8);
    requests.shift().accept(fix(1250.25,12));step();
    assert.equal(value(d,'timestamp'),1251.875);
    requests.shift().accept(fix(1252,-179.99));step();
    assert.equal(service('GetLastLocation').m_Timestamp,1252);
    const setting=(name,a)=>call(settings,'set_'+name,s.actions.settings,a);
    setting('locationAccuracy',18);setting('locationDistanceThreshold',-1);
    assert.deepEqual(changes.at(-1),[5,1]);
    location('ResetConfiguration');assert.deepEqual(changes.at(-1),[18,0]);
    setting('locationAccuracy',Infinity);
    assert.equal(call(settings,'get_locationAccuracy',s.actions.settings),0);
    enable(d,false);
    assert.equal(location('get_status'),0);
    assert.deepEqual(changes.at(-1),[25,50]);
    service('StopUpdatingLocation');assert.equal(closed.length,1);
});
test('Focus, denial, timeout, malformed fixes, restart and disposal invalidate outstanding callbacks',()=>{
    const {s,requests,closed,step,service,fix}=gps();
    const start=()=>{service('StartUpdatingLocation');step();return requests.shift()};
    const status=()=>service('GetLocationStatus');
    const a=start();s.pause(true);a.accept(fix(1));assert.equal(status(),1);
    s.pause(false);step();requests.shift().reject(true);
    assert.equal(status(),3);assert.equal(service('IsServiceEnabledByUser'),0);
    step();assert.equal(requests.length,0);
    const b=start();service('StopUpdatingLocation');b.accept(fix(2));assert.equal(status(),0);
    start().accept(fix(3,10,180));assert.equal(status(),3);
    const late=start();s.time.unscaledTime+=61;step();
    assert.equal(status(),3);late.accept(fix(4));assert.equal(status(),3);
    start().accept(fix(5));assert.equal(status(),2);assert.equal(service('IsServiceEnabledByUser'),1);
    step();s.sensors.close();s.sensors.close();requests.shift().accept(fix(6));
    assert.equal(service('GetLastLocation').m_Timestamp,0);assert.equal(status(),0);
    assert.equal(closed.length,6);
});
test('True north is independent of GPS polling, and old compass handlers cannot update a new mount',()=>{
    const {s,service,enable,step,c,value,headings,requests,closed}=gps();
    enable(c);service('SetHeadingUpdatesEnabled',1);step();
    assert.equal(headings.length,1);assert.equal(requests.length,0);
    const emit=headings[0];emit({timestamp:1582.75,trueHeading:312.5,headingAccuracy:-1});step();
    assert.equal(value(c,'trueHeading'),312.5);
    assert.equal(value(c,'timestamp'),1582.75);
    assert.equal(value(c,'headingAccuracy'),-1);
    assert.equal(service('GetLastHeading').trueHeading,312.5);
    assert.equal(service('GetLastHeading').magneticHeading,0);
    enable(c,false);assert.equal(closed.length,0);
    service('SetHeadingUpdatesEnabled',0);assert.equal(closed.length,1);
    service('SetHeadingUpdatesEnabled',1);
    emit({timestamp:1590,trueHeading:180});assert.equal(service('GetLastHeading').timestamp,0);
    s.sensors.close();headings.at(-1)({timestamp:1595,trueHeading:20});
    assert.equal(service('GetLastHeading').timestamp,0);
});

test('Stationary gravity, shortest-arc angular velocity and physical acceleration have independent consumers',()=>{
    let pose={rotation:q(),position:v(),time:1};
    const {s,device,value,enable,gyro,input,step,call,api}=rig({headMotion:{read:()=>pose}});
    const accel=device('Accelerometer'),spin=device('Gyroscope'),att=device('AttitudeSensor');
    assert.equal(input('get_isGyroAvailable'),1);
    assert.equal(call('SystemInfo','get_supportsAccelerometer',null),1);
    assert.equal(call(unity+'InputDevice','get_enabled',spin),0);
    gyro('setEnabled',1);gyro('setUpdateInterval',.01);approx(gyro('getUpdateInterval'),.01);
    step();assert.equal(input('get_deviceOrientation'),3);
    const start=input('get_acceleration');
    approx(start.y,-1);approx(start.x,0);approx(start.z,0);
    assert.equal(input('get_accelerationEventCount'),1);
    const event=input('GetAccelerationEvent',0);
    approx(event.y,-1);event.y=12;approx(input('GetAccelerationEvent',0).y,-1);
    assert.equal(value(accel,'acceleration').y,0);
    for(const d of [accel,spin,att])enable(d);
    pose.time=1.1;step();
    approx(value(accel,'acceleration').y,-1);
    approx(value(accel,'acceleration',true).x,-1);
    approx(value(att,'attitude').w,1);
    approx(gyro('gravity').y,-1);
    input('set_compensateSensors',0);
    approx(gyro('gravity').x,-1);
    approx(value(accel,'acceleration').y,-1);
    input('set_compensateSensors',1);
    call(settings,'set_compensateForScreenOrientation',s.actions.settings,0);
    approx(value(accel,'acceleration').x,-1);
    call(settings,'set_compensateForScreenOrientation',s.actions.settings,1);
    pose={rotation:q(0,0,0,-1),position:v(.0980665,0,0),time:1.2};step();
    approx(gyro('userAcceleration').x,-1);
    approx(gyro('rotationRate').z,0);
    approx(value(accel,'acceleration').x,-1);
    approx(input('GetAccelerationEvent',0).m_TimeDelta,.1);
    pose={rotation:axisAngle(9,v(0,0,1)),position:v(.196133,0,0),time:1.3};step();
    approx(gyro('rotationRate').z,Math.PI*.5);
    approx(gyro('rotationRateUnbiased').z,Math.PI*.5);
    approx(value(spin,'angularVelocity').z,Math.PI*.5);
    approx(value(att,'attitude').z,Math.sin(Math.PI/40));
    // No duplicate packet or false motion if tracking is lost or time repeats.
    step();assert.equal(input('get_accelerationEventCount'),0);
    pose=null;step();assert.equal(input('get_accelerationEventCount'),0);
    assert.equal(gyro('rotationRate').z,0);
    pose={rotation:q(),position:v(85,31,16),time:1.5};step();
    assert.equal(gyro('userAcceleration').x,0);
    s.pause(true);s.pause(false);pose.time=1.51;pose.position=v(-15,0,0);step();
    assert.equal(gyro('rotationRate').z,0);assert.equal(gyro('userAcceleration').x,0);
    // DisableDevice performs a soft reset. Its noisy axes remain readable.
    enable(accel,false);assert.equal(value(accel,'acceleration').y,-1);
    api('ResetDevice',accel,true);assert.equal(value(accel,'acceleration').y,0);
    assert.equal(input('get_acceleration').y,-1);
});

test('Two sensor rates can consume one pose stream without manufacturing device events',()=>{
    let t=0;
    const {device,enable,step,call,value,input}=rig({headMotion:{read:()=>({time:t,rotation:axisAngle(t*90,v(1,0,0))})}});
    const d=device('AttitudeSensor');enable(d);
    call(unity+'Sensor','set_samplingFrequency',d,10);
    assert.equal(call(unity+'Sensor','get_samplingFrequency',d),10);
    step();approx(value(d,'attitude').x,0);
    t=.04;step();approx(value(d,'attitude').x,0);assert.equal(input('get_accelerationEventCount'),1);
    t=.11;step();approx(value(d,'attitude').x,Math.sin(t*Math.PI/4));
    t=.15;step();approx(value(d,'attitude').x,Math.sin(.11*Math.PI/4));
    t=.2;step();approx(value(d,'attitude').x,Math.sin(t*Math.PI/4));
});

test('Legacy mouse movement and pen history use pixels, per-event deltas and actual contact edges',()=>{
    const {api,s,input,step}=rig();
    s.pointer(.25,.5,false);step();assert.equal(input('get_mousePositionDelta').x,0);
    s.pointer(.75,.25,false);step();
    approx(input('get_mousePositionDelta').x,600);approx(input('get_mousePositionDelta').y,-200);
    step();approx(input('get_mousePositionDelta').x,0);
    const d=api('AddDevice','Pen');
    const ink=(x,buttons,delta)=>api('QueueStateEvent',d,{$type:'InputSystem.LowLevel.PenState',$struct:true,
        position:M.v2(x,45),delta:M.v2(delta,0),tilt:M.v2(.5,0),twist:.25,pressure:.125,buttons});
    ink(11,5,11);ink(14,1,3);ink(21,0,7);step();
    assert.equal(input('get_penEventCount'),3);
    const a=input('GetPenEvent',0),b=input('GetPenEvent',1),c=input('GetPenEvent',2);
    assert.deepEqual([a.contactType,b.contactType,c.contactType],[1,0,2]);
    assert.deepEqual([a.penStatus,b.penStatus,c.penStatus],[3,1,0]);
    assert.deepEqual([a.deltaPos.x,b.deltaPos.x,c.deltaPos.x],[11,3,7]);
    approx(b.tilt.x,Math.PI/4);approx(c.twist,Math.PI/2);
    a.position.x=0;assert.equal(input('GetPenEvent',0).position.x,11);
    input('ResetPenEvents');assert.equal(input('get_penEventCount'),0);
    step();assert.equal(input('GetLastPenContactEvent').position.x,21);
    input('ClearLastPenContactEvent');assert.equal(input('GetLastPenContactEvent').contactType,0);
    ink(22,2,1);step();assert.equal(input('GetPenEvent',0).penStatus,13);
    step();assert.equal(input('get_penEventCount'),0);
    assert.throws(()=>input('GetPenEvent',0));assert.throws(()=>input('GetAccelerationEvent',-1));
});

test('The Lens position adapter sets a power tier, converts dates to seconds and detaches compass listeners',()=>{
    const src=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lensLocation.js','utf8');
    const listeners=new Set(),modes={Navigation:1,High:2,Medium:3,Low:4};
    let calls=0,module=null,failure=0,result,error,angle;
    const service={onNorthAlignedOrientationUpdate:{add:f=>listeners.add(f),remove:f=>listeners.delete(f)},
        getCurrentPosition(ok,err){
            if(failure){err(failure===1?'Permission denied':'temporarily unavailable');return}
            ok({timestamp:new Date(1365123),latitude:1,longitude:2,altitude:3,horizontalAccuracy:4,verticalAccuracy:5});
        }};
    const geo={createLocationService(){calls++;return service},getNorthAlignedHeading:q=>q.y};
    const make=new Function('require','GeoLocation','GeoLocationAccuracy',src+'; return polyLensLocation;');
    assert.equal(make(()=>{throw Error('not installed')},geo,modes)(),null);
    const provider=make(name=>module=name,geo,modes)();
    assert.equal(module,'LensStudio:RawLocationModule');
    assert.equal(calls,0);
    const p=provider.open();assert.equal(calls,1);
    for(const [a,d,mode,seconds] of [[5,0,1,0],[20,10,2,10],[25,10,3,15],[100,50,4,30]]){
        assert.equal(p.configure(a,d),seconds);assert.equal(service.accuracy,mode);
    }
    const position=()=>p.position(r=>result=r,e=>error=e);
    position();approx(result.timestamp,1365.123,1e-10);
    assert.deepEqual([result.latitude,result.longitude,result.altitude,result.horizontalAccuracy,result.verticalAccuracy],[1,2,3,4,5]);
    failure=2;position();assert.equal(error,false);
    failure=1;position();assert.equal(error,true);
    p.heading(h=>angle=h);const emit=Array.from(listeners)[0];
    emit({y:-90},1);assert.equal(angle.trueHeading,270);assert.equal(angle.headingAccuracy,-1);
    emit({y:450},4);assert.equal(angle.trueHeading,90);assert.equal(angle.headingAccuracy,0);
    p.close();assert.equal(listeners.size,0);
    emit({y:45},2);assert.equal(angle.trueHeading,90);
});
test('The Lens pose source reads the physical camera, rejects limited tracking and converts cm to m once',()=>{
    const src=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/headMotion.js','utf8');
    let normal=0,mode=2;
    const tracker={getNativeARTrackingState:()=>normal,getActualDeviceTrackingMode:()=>mode};
    const script={getSceneObject:()=>({getComponent:key=>key==='Component.DeviceTracking'?tracker:null})};
    const camera={getTransform:()=>({getWorldPosition:()=>v(100,50,-150),getWorldRotation:()=>q(.1,.2,.3,.9)})};
    const make=new Function('NativeARTrackingState','DeviceTrackingMode','getTime',src+';return polyHeadMotion;');
    const source=make({Normal:1},{World:2},()=>15)(M,camera,script);
    assert.equal(source.read(),null);
    normal=1;const data=source.read();
    assert.equal(data.time,15);
    assert.deepEqual(data.position,v(1,.5,-1.5));
    assert.deepEqual(data.rotation,q(.1,.2,.3,.9));
    mode=0;assert.equal(source.read().position,null);
});

test('Queued sensors retain raw values, elapsed event time and the owner through disconnects',()=>{
    const {call,api,input,gyro,value,step}=rig();
    const a=api('AddDevice','Accelerometer'),b=api('AddDevice','Accelerometer');
    const g=api('AddDevice','Gyroscope');
    const queue=(d,k,v,t)=>api('QueueDeltaStateEvent',call(unity+'InputControl','get_Item',d,k),v,t);
    queue(a,'acceleration',v(1,2,3),.002);
    queue(a,'acceleration',v(4,5,6),.007);
    queue(b,'acceleration',v(7,8,9),.012);
    queue(g,'angularVelocity',v(2,3,4),.012);
    step();
    assert.equal(input('get_accelerationEventCount'),3);
    approx(input('GetAccelerationEvent',1).m_TimeDelta,.005);
    assert.equal(input('GetAccelerationEvent',2).m_TimeDelta,0);
    approx(input('get_acceleration').x,-8);
    approx(value(b,'acceleration',true).x,7);
    approx(value(b,'acceleration').x,-8);
    gyro('setEnabled',1);approx(gyro('rotationRate').y,2);
    assert.equal(input('get_isGyroAvailable'),1);
    api('RemoveDevice',a);approx(input('get_acceleration').x,-8);
    api('RemoveDevice',b);approx(input('get_acceleration').x,0);
    api('RemoveDevice',g);assert.equal(input('get_isGyroAvailable'),0);
    approx(gyro('rotationRate').y,0);
    step();assert.equal(input('get_accelerationEventCount'),0);
});
test('Screen compensation handles orientation changes without modifying raw quaternions',()=>{
    const {s,api,call,step,value}=rig();
    const d=api('AddDevice','AttitudeSensor'),c=call(unity+'InputControl','get_Item',d,'attitude');
    api('QueueDeltaStateEvent',c,q());
    for(const [orientation,z,w] of [[1,0,1],[2,1,0],[3,Math.SQRT1_2,-Math.SQRT1_2],[4,-Math.SQRT1_2,-Math.SQRT1_2]]){
        s.screen.orientation=orientation;step();
        const a=value(d,'attitude');approx(a.z,z);approx(a.w,w);
        approx(value(d,'attitude',true).w,1);
    }
});

test('Queued motion stays in device space across all four display rotations and compensation settings',()=>{
    const {s,api,call,step,value}=rig();
    const sensors=[['Accelerometer','acceleration'],['Gyroscope','angularVelocity'],
        ['GravitySensor','gravity'],['LinearAccelerationSensor','acceleration'],['AttitudeSensor','attitude']]
        .map(([layout,key])=>[api('AddDevice',layout),key]);
    const queue=([d,k],sample)=>api('QueueDeltaStateEvent',call(unity+'InputControl','get_Item',d,k),sample);
    const read=([d,k],raw=false)=>value(d,k,raw);
    const direction=a=>[a.x,a.y,a.z],rotation=a=>[...direction(a),a.w];
    const t=Math.SQRT1_2;
    for(const [orientation,x,y,z,w] of [[1,2,-3,0,1],[2,-2,3,1,0],[3,3,2,t,-t],[4,-3,-2,-t,-t]]){
        s.screen.orientation=orientation;
        for(const active of [true,false]){
            call(settings,'set_compensateForScreenOrientation',s.actions.settings,+active);
            for(let i=1;i<=4;i++)queue(sensors[i-1],v(i*2,-i*3,i*.125));
            queue(sensors[4],q(.25,-.5,.125,1));
            step();
            for(let i=1;i<=4;i++){
                const raw=[i*2,-i*3,i*.125],expected=active?[i*x,i*y,i*.125]:raw;
                assert.deepEqual(direction(read(sensors[i-1],true)),raw);
                direction(read(sensors[i-1])).forEach((a,j)=>approx(a,expected[j]));
            }
            const raw=[.25,-.5,.125,1];
            // Use an asymmetric quaternion to distinguish post- from pre-multiplication.
            const expected=active?[.25*w-.5*z,-.5*w-.25*z,.125*w+z,w-.125*z]:raw;
            assert.deepEqual(rotation(read(sensors[4],true)),raw);
            rotation(read(sensors[4])).forEach((a,j)=>approx(a,expected[j]));
        }
    }
});

test('Text field focus consumes legacy keys until the game explicitly opts out',()=>{
    const {s,input,step}=rig({keyboard:()=>({close(){}})},{},{ui:true,keyboard:true,
        inputManager:{axes:[],names:[],keys:['k']}});
    s.legacy.setKeys(['k']);step();
    assert.equal(input('GetKey','k'),1);
    const field=s.softInput.requestField({text:'',change(){},dismiss(){},error(){}});
    assert.equal(input('get_eatKeyPressOnTextFieldFocus'),1);
    assert.equal(input('get_anyKey'),0);assert.equal(input('GetKey','k'),0);
    input('set_eatKeyPressOnTextFieldFocus',0);
    assert.equal(input('get_anyKey'),1);assert.equal(input('GetKey','k'),1);
    input('set_eatKeyPressOnTextFieldFocus',1);
    field.close();
    assert.equal(input('GetKey','k'),1);
});
