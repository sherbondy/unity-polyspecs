import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pkg,polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),ar='XR.ARFoundation.',sub='XR.ARSubsystems.',cpu=sub+'XRCpuImage';
const array='Unity.Collections.NativeArray`1',manager=ar+'ARCameraManager';
function scene(mode='local',override=null){
    const doc={v:1,guids:true,int64:true,buffers:true,collections:true,awaitables:true,scheduling:true,
        pointers:true,types:{},valueContracts:true,materialOps:true,ar:{camera:mode},camera:1,
        nodes:[{id:1,camera:{fov:60,near:.1,far:100},ar:[{type:manager}]},
            {id:2,ar:[{type:ar+'ARSession'}]}]};
    const source={opened:[],closed:0,reads:0,asset:{frame:true}};
    const camera=override||{
        streams(){source.reads++;return [
            {width:4,height:2,fps:30,format:1},
            {width:2,height:2,fps:45,format:3}]},
        start(cap,receive){
            source.opened.push({cap,receive});
            if(source.reject)return null;
            return source.session={close(){source.closed++}};
        }
    };
    const s=polyScene(doc,[],{random:randomBytes,environment:{camera,tracking:()=>({state:7,reason:0})}});
    const call=(x,n,...args)=>s.call(x.$type,n,x,args);
    const get=(x,n)=>call(x,'get_'+n);
    const m=s.component(s.map[1],manager),svc=get(m,'subsystem');
    const tick=()=>s.tick(1/60);
    function push(ns=12345678901234,data=[16,81,145,235,32,64,96,128,240,90,34,54],extra={}){
        const {cap,receive}=source.opened.at(-1);
        receive({...cap,texture:source.asset,timestampNs:ns,exposureNs:2000000,data:new Uint8Array(data),...extra});
    }
    const acquire=(c=m)=>{
        const out={};
        const ok=call(c,'TryAcquireLatestCpuImage',s.ref(out,'image'));
        assert.equal(!!ok,!!get(out.image,'valid'));
        return out.image;
    };
    const settings=(img,f=63,t=0)=>s.call(cpu+'+ConversionParams','.ctor',null,[img,f,t]);
    return {s,m,svc,call,get,tick,source,push,acquire,settings};
}

test('A manager alone cannot open a camera. Missing, denied and disabled streams report no frame',()=>{
    for(const mode of [true,'off','local']){
        const {s,m,svc,get,acquire,tick,source,call}=scene(mode);
        source.reject=true;
        tick();tick();
        assert.equal(source.reads,+(mode==='local'));
        assert.equal(source.opened.length,+(mode==='local'));
        assert.equal(get(m,'permissionGranted'),0);
        assert.equal(get(svc,'currentConfiguration'),null);
        assert.equal(get(acquire(),'valid'),0);
        const dst={};
        assert.equal(call(m,'TryGetIntrinsics',s.ref(dst,'calibration')),0);
        assert.equal(get(dst.calibration,'resolution').x,0);
    }
    const {get,svc,tick}=scene('local',{streams:()=>[]});
    tick();assert.equal(get(svc,'running'),0);
});

test('World camera shares a frame across manager, subsystem, material and event, with no fabricated calibration',()=>{
    const {s,m,svc,call,get,tick,source,push,acquire}=scene();
    const seen=[],cb={$nativeDelegate:x=>seen.push(x)};
    call(m,'add_frameReceived',cb);
    tick();
    assert.equal(get(m,'currentFacingDirection'),1);
    assert.equal(get(m,'permissionGranted'),1);
    assert.equal(get(get(m,'currentConfiguration'),'width'),4);
    assert.equal(get(acquire(),'valid'),0);
    push(999);push(5147483648);
    assert.equal(seen.length,0);
    tick();tick();
    assert.equal(seen.length,1);
    const [frame]=seen;
    assert.equal(frame.$type,ar+'ARCameraFrameEventArgs');
    assert.equal(s.i64.string(get(frame,'timestampNs')),'5147483648');
    assert.equal(get(frame,'exposureDuration'),.002);
    assert.equal(get(frame,'displayMatrix'),null);
    assert.equal(get(frame,'projectionMatrix'),null);
    assert.equal(get(get(frame,'lightEstimation'),'averageBrightness'),null);
    const map=s.collections.items(get(frame,'textures'))[0];
    assert.equal(map.width,4);
    assert.equal(s.visual.texture(map.id),map);
    assert.equal(s.collections.items(get(frame,'propertyNameIds'))[0],s.call('Shader','PropertyToID',null,['_MainTex']));
    const pass={},white={},dest={};
    s.ar.camera.bind(map.id,pass,'image',white);
    assert.equal(pass.image,source.asset);
    assert.equal(call(svc,'TryGetLatestFrame',{},s.ref(dest,'f')),1);
    assert.equal(get(dest.f,'properties'),129);
    assert.equal(call(dest.f,'TryGetTimestamp',s.ref(dest,'time')),1);
    assert.equal(s.i64.string(dest.time),'5147483648');
    assert.equal(call(dest.f,'TryGetAverageBrightness',s.ref(dest,'value')),0);
    assert.equal(dest.value,0);
    assert.equal(get(acquire(svc),'timestamp'),5.147483648);
    call(m,'remove_frameReceived',cb);
    push();tick();assert.equal(seen.length,1);
    const first=source.opened[0];
    s.pause(true);assert.equal(source.closed,1);
    assert.equal(pass.image,white);
    assert.equal(s.visual.texture(map.id),null);
    s.pause(false);tick();
    first.receive({...first.cap,timestampNs:8452});
    tick();
    assert.equal(get(acquire(),'valid'),0);
    assert.equal(source.opened.length,2);
});

test('A borrowed NV21 image exposes Y, U and V in order and invalidates every plane on disposal',()=>{
    const {s,call,get,tick,push,acquire}=scene();
    tick();push();tick();
    const x=acquire(),twin=M.copy(x);
    assert.equal(get(x,'format'),1);
    assert.equal(get(x,'planeCount'),3);
    const planes=[0,1,2].map(n=>call(x,'GetPlane',n));
    for(const p of planes)assert.equal(get(p,'rowStride'),4);
    assert.deepEqual(planes.map(p=>get(p,'pixelStride')),[1,2,2]);
    const [y,u,v]=planes.map(p=>get(p,'data'));
    assert.equal(s.buffers.get(y,3),235);
    assert.equal(s.buffers.get(u,2),54);
    assert.equal(s.buffers.get(v,0),240);
    assert.throws(()=>s.buffers.put(y,0,9));
    assert.throws(()=>call(x,'GetPlane',3));
    call(twin,'Dispose');
    assert.equal(get(x,'valid'),0);
    assert.throws(()=>s.buffers.get(y,3));
    assert.throws(()=>call(x,'GetPlane',0));
    call(x,'Dispose');
});

test('Image conversion respects crop, both mirror axes, slice offsets, NV21 color and size guards',()=>{
    const {s,call,get,tick,push,acquire,settings}=scene();
    tick();push();tick();
    const img=acquire(),p=settings(img,63,3);
    assert.equal(call(img,'GetConvertedDataSize',p),8);
    const dst=s.buffers.make(array,12,4,0,1);
    const window={...dst,start:2,size:8,owns:false,$type:'Unity.Collections.NativeSlice`1'};
    call(img,'Convert',p,window);
    assert.deepEqual(Array.from(s.buffers.toArray(dst)),[0,0,128,96,64,32,235,145,81,16,0,0]);
    const rgba=settings(img,4);
    call(rgba,'set_inputRect',{x:1,y:0,width:1,height:1});
    call(rgba,'set_outputDimensions',M.v2(1,1));
    call(img,'Convert',rgba,window);
    assert.deepEqual(Array.from(s.buffers.toArray(dst)).slice(2,6),[255,0,0,255]);
    assert.throws(()=>call(img,'Convert',settings(img,4),window));
    assert.throws(()=>call(img,'Convert',{...p,transformation:4},window));
    assert.throws(()=>call(img,'Convert',{...rgba,outputDimensions:M.v2(2,1)},window));
    assert.throws(()=>call(img,'GetConvertedDataSize',M.v2(5,2),63));
    assert.equal(call(img,'FormatSupported',10),0);
    s.buffers.dispose(dst);
    call(img,'Dispose');
});

test('Queued conversion keeps the source alive, releases typed views and limits callback lifetime',()=>{
    const {s,call,get,tick,push,acquire,settings}=scene();
    tick();push();tick();
    const img=acquire(),p=settings(img,63);
    const request=call(img,'ConvertAsync',p);
    const replies=[];
    const send=(status,format,bytes)=>replies.push([status,format.outputFormat,s.buffers.get(bytes,1),bytes]);
    call(img,'ConvertAsync',p,{$nativeDelegate:send});
    p.outputFormat=4;
    call(img,'Dispose');
    assert.equal(get(request,'status'),1);
    assert.throws(()=>call(request,'GetData'));
    tick();
    assert.equal(get(request,'status'),3);
    assert.equal(get(request,'conversionParams').outputFormat,63);
    assert.deepEqual(replies[0].slice(0,3),[3,63,81]);
    assert.throws(()=>s.buffers.get(replies[0][3],1));
    const data=s.call(request.$type,'GetData',request,[],'System.Byte');
    assert.equal(s.buffers.get(data,1),81);
    const words=s.call(request.$type,'GetData',request,[],'System.UInt16');
    assert.equal(s.buffers.get(words,0),16+81*256);
    call(request,'Dispose');
    assert.throws(()=>s.buffers.get(data,0));
    assert.equal(get(request,'status'),0);
});

test('Configuration changes invalidate the old stream, handle interruptions, and preserve independent grayscale bytes',()=>{
    const {s,m,svc,call,get,tick,push,source,acquire,settings}=scene();
    tick();
    const configs=call(svc,'GetConfigurations',2);
    assert.equal(s.buffers.count(configs),2);
    const mono=s.buffers.get(configs,1);
    call(m,'set_currentConfiguration',mono);
    assert.equal(source.closed,1);tick();
    push(6,[1,2,3,4]);tick();
    const img=acquire();
    assert.equal(get(img,'format'),3);
    assert.equal(get(img,'planeCount'),1);
    const request=call(img,'ConvertAsync',settings(img,14));
    tick();
    assert.deepEqual(Array.from(s.buffers.toArray(call(request,'GetData'))).slice(0,4),[1,1,1,255]);
    source.session.interrupted=true;
    tick();assert.equal(get(acquire(),'valid'),0);
    source.session.interrupted=false;
    source.session.failed=true;
    tick();tick();assert.equal(source.closed,2);
    assert.equal(get(m,'permissionGranted'),0);
    call(img,'Dispose');call(request,'Dispose');
});

test('The Lens adapter filters live world capabilities and balances native callbacks on stop and restart',()=>{
    const source=readFileSync(resolve(pkg,'Runtime~/lensCamera.js'),'utf8');
    const signal=()=>{const entries=new Set();return {
        add:f=>entries.add(f),remove:f=>entries.delete(f),fire:v=>{for(const f of entries)f(v)},entries}};
    const count={requirements:[],starts:[],stops:0};
    const api={CameraFacing:{World:2,User:3},ImageFormat:{Yuv420:7,Y8:8,Jpeg:9},Operation:{Streaming:4,Capture:5},
        StreamConfig:class {},StreamStatus:{Interrupted:7,Resumed:9,Disconnected:10},Result:{Success:0},
        MetadataKey:{TimestampNs:'stamp',ExposureTimeNs:'exp'}};
    const rgb={operation:4,imageFormat:7,width:4,height:2,maxFrameRate:60};
    const native={getCameras:()=>[
        {facing:3,getStreams(){throw Error('A user camera should never be opened')}},
        {facing:2,getStreams:()=>[{...rgb,width:32},{...rgb,imageFormat:8},{...rgb,operation:5},{...rgb,imageFormat:9},rgb]}
    ],createStreamingSession(){
        const session={onNewFrame:signal(),onStatusChanged:signal(),start(c){count.starts.push(c.stream);return 0},
            stop(){count.stops++;return 0}};
        count.current=session;return session;
    }};
    const load=vm.runInNewContext(source+';polyLensCamera',{CameraModule:api,require(name){
        count.requirements.push(name);return native;
    }});
    const driver=load(assert.fail);
    assert.deepEqual(count.requirements,['LensStudio:CameraModule']);
    assert.deepEqual(Array.from(driver.streams(),x=>x.format),[1,1,3]);
    const {s,m,tick,call,get,acquire}=scene('local',driver);
    const got=[];
    call(m,'add_frameReceived',{$nativeDelegate:e=>got.push(e)});
    tick();
    const first=count.current;
    assert.equal(count.starts[0],rgb);
    let pixels=0,textures=0;
    const row={width:4,height:2,get imageData(){pixels++;return new Uint8Array(12)},
        get texture(){textures++;return {}},getMetadata:k=>k==='stamp'?900001002:null};
    first.onNewFrame.fire(row);
    first.onNewFrame.fire(row);
    assert.deepEqual([pixels,textures],[0,0],'do not upload or copy dropped frames in the native callback');
    tick();
    assert.equal(got.length,1);
    assert.equal(get(got[0],'exposureDuration'),null);
    assert.deepEqual([pixels,textures],[0,1],'texture-only use has no CPU copy');
    const img=acquire();assert.equal(get(img,'valid'),1);
    const second=acquire();assert.equal(get(second,'valid'),1);
    call(second,'Dispose');
    assert.deepEqual([pixels,textures],[1,1],'all leases share the same CPU read');
    first.onStatusChanged.fire(api.StreamStatus.Interrupted);
    tick();
    assert.equal(get(acquire(),'valid'),0);
    first.onStatusChanged.fire(api.StreamStatus.Resumed);
    first.onNewFrame.fire(row);tick();
    assert.equal(got.length,2);
    first.onStatusChanged.fire(api.StreamStatus.Disconnected);tick();tick();
    assert.equal(first.onNewFrame.entries.size,0);
    assert.equal(first.onStatusChanged.entries.size,0);
    assert.equal(count.stops,1);
    assert.equal(count.starts.length,1);
    call(img,'Dispose');
    s.pause(true);s.pause(false);tick();
    assert.equal(count.starts.length,2);
    const idle=scene('local',driver);idle.tick();
    const third=count.current;
    third.onNewFrame.fire(row);idle.tick();
    assert.deepEqual([pixels,textures],[1,2],'no read until a consumer asks');
    const cpuOnly=idle.acquire();
    assert.equal(idle.get(cpuOnly,'valid'),1);
    assert.deepEqual([pixels,textures],[2,2],'CPU-only consumers need no GPU upload');
    idle.call(cpuOnly,'Dispose');
    third.onNewFrame.fire({width:4,height:2,get imageData(){throw Error('expired frame')},
        getMetadata:k=>k==='stamp'?900001003:null});
    idle.tick();assert.equal(idle.get(idle.acquire(),'valid'),0);
    idle.s.ar.close();
    s.ar.close();
    assert.equal(count.stops,3);
    assert.equal(count.current.onNewFrame.entries.size,0);
});

test('Asynchronous conversion spans frames, handles cancellation and prevents stale reads after scene teardown',()=>{
    const source={streams:()=>[{width:400,height:400,fps:30,format:3}],start(cap,send){
        source.emit=()=>send({...cap,timestampNs:123,data:new Uint8Array(160000).fill(42)});
        return {close(){}};
    }};
    const {s,call,get,tick,acquire,settings}=scene('local',source);
    tick();source.emit();tick();
    const image=acquire();
    const cancelled=call(image,'ConvertAsync',settings(image,3));
    const pixels=call(image,'ConvertAsync',settings(image,63));
    tick();
    assert.equal(get(cancelled,'status'),2);
    assert.equal(get(pixels,'status'),1);
    call(cancelled,'Dispose');
    tick();tick();tick();
    assert.equal(get(cancelled,'status'),0);
    assert.equal(get(pixels,'status'),3);
    const data=call(pixels,'GetData');
    assert.equal(s.buffers.get(data,159999),42);
    const plane=get(call(image,'GetPlane',0),'data');
    s.ar.close();
    assert.equal(get(image,'valid'),0);
    assert.throws(()=>s.buffers.get(data,1));
    assert.throws(()=>s.buffers.get(plane,1));
    call(pixels,'Dispose');
});

test('Frame flags and authored metadata distinguish a measured zero from a missing channel',()=>{
    const {s,get,call}=scene();
    const args=[44,0,4100,M.color(.2,.3,.4,1),{}, {},2,0,1|2|4|1024,23,.2,0,100,M.color(.1,.2,.3,1),M.v(1,2,3),{}, {},.4];
    const x=s.call(sub+'XRCameraFrame','.ctor',null,args);
    const out={},ref=s.ref(out,'value');
    assert.equal(call(x,'TryGetTimestamp',ref),1);assert.equal(out.value,44);
    assert.equal(call(x,'TryGetAverageBrightness',ref),1);assert.equal(out.value,0);
    assert.equal(call(x,'TryGetAverageColorTemperature',ref),1);assert.equal(out.value,4100);
    assert.equal(call(x,'TryGetMainLightColor',ref),1);assert.equal(out.value.g,.2);
    assert.equal(call(x,'TryGetExposureDuration',ref),0);assert.equal(out.value,0);
    const light=s.zero(ar+'ARLightEstimationData');
    call(light,'set_averageBrightness',.25);
    assert.equal(get(light,'averageIntensityInLumens'),500);
    call(light,'set_mainLightIntensityLumens',3000);
    assert.equal(get(light,'averageMainLightBrightness'),1);
    const intrinsics=s.call(sub+'XRCameraIntrinsics','.ctor',null,[M.v2(448,448),M.v2(180,120),M.v2(360,240)]);
    const point=get(intrinsics,'principalPoint');
    point.x=7;
    assert.equal(get(intrinsics,'principalPoint').x,180);
});

test('Malformed stream data cannot enter a CPU lease or consume conversion capacity',()=>{
    const {s,call,get,acquire,tick,push}=scene();
    tick();push(1,[1,2,3]);tick();
    assert.equal(get(acquire(),'valid'),0);
    push(2);tick();
    const active=Array.from({length:8},()=>acquire());
    assert.equal(get(acquire(),'valid'),0);
    call(active[0],'Dispose');
    assert.equal(get(acquire(),'valid'),1);
    s.ar.close();
    assert.equal(active.every(row=>!get(row,'valid')),true);
});
