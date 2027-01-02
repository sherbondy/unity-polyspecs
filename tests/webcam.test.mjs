import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {polyScene} from '../tools/runtime.mjs';

const wc='WebCamTexture',dev='WebCamDevice',ar='XR.ARFoundation.';
function fixture({opt=true,arManager=false,fail=false}={}){
    const tracker={discovery:0,opened:[],stops:0,pixels:0,uploads:0};
    const camera={
        streams(){tracker.discovery++;return [
            {name:'Color',width:4,height:2,fps:30,format:1},
            {name:'Color',width:4,height:2,fps:60,format:1},
            {name:'Color',width:8,height:4,fps:60,format:1},
            {name:'Gray',width:2,height:2,fps:30,format:3}]},
        start(mode,send){
            if(fail)return null;
            const source={mode,send,close(){tracker.stops++}};
            tracker.opened.push(source);return source;
        }
    };
    const doc={v:1,guids:true,int64:true,buffers:true,collections:true,awaitables:true,scheduling:true,
        pointers:true,types:{},valueContracts:true,materialOps:true,ar:{camera:opt?'local':'off',webcam:true},camera:1,
        nodes:[{id:1,camera:{fov:60,near:.1,far:100},ar:arManager?[{type:ar+'ARCameraManager'}]:[]}]};
    const s=polyScene(doc,[],{random:randomBytes,environment:{camera,tracking:()=>({state:7,reason:0})}});
    const call=(x,n,...args)=>s.call(x?.$type||wc,n,x,args);
    const get=(x,n)=>call(x,'get_'+n),set=(x,n,a)=>call(x,'set_'+n,a);
    const create=(...args)=>call(null,'.ctor',...args);
    const tick=()=>s.tick(1/60);
    const send=(ns=1,data=[16,81,145,235,32,64,96,128,240,90,34,54],image={ns},slot=0)=>{
        const source=tracker.opened[slot];
        source.send({...source.mode,timestampNs:ns,readImage(){tracker.pixels++;return new Uint8Array(data)},
            readTexture(){tracker.uploads++;return image}});
        return image;
    };
    return {s,call,get,set,create,tick,send,tracker};
}

test('WebCamTexture discovery, construction and nearest supported mode are local and capability-based',()=>{
    const {s,call,get,set,create,tracker}=fixture();
    const rows=get(null,'devices');
    assert.deepEqual(Array.from(rows,x=>get(x,'name')),['Color','Gray']);
    assert.equal(get(rows[0],'isFrontFacing'),0);
    assert.equal(get(rows[0],'isAutoFocusPointSupported'),0);
    assert.equal(get(rows[0],'kind'),0);
    assert.equal(get(rows[0],'depthCameraName'),null);
    const modes=get(rows[0],'availableResolutions');
    assert.deepEqual(Array.from(modes,q=>[q.width,q.height,call(q,'get_refreshRate')]),[[4,2,30],[4,2,60],[8,4,60]]);
    modes[0].width=0;
    assert.equal(get(get(null,'devices')[0],'availableResolutions')[0].width,4);
    assert.equal(tracker.discovery,1);
    for(const args of [[],['Color'],[4,2],[4,2,60],['Color',4,2],['Color',4,2,60]]){
        const x=create(...args),dims=args.filter(v=>typeof v==='number');
        assert.equal(get(x,'deviceName'),args[0]==='Color'?'Color':'');
        assert.deepEqual(['Width','Height','FPS'].map(k=>get(x,'requested'+k)),[dims[0]||0,dims[1]||0,dims[2]||0]);
        assert.equal(get(x,'isPlaying'),0);
        assert.equal(get(x,'didUpdateThisFrame'),0);
    }
    assert.equal(tracker.opened.length,0);
    const x=create('Color',5,3,53);
    set(x,'autoFocusPoint',{x:.25,y:.75});
    assert.equal(get(x,'autoFocusPoint').x,.25);
    set(x,'autoFocusPoint',null);assert.equal(get(x,'autoFocusPoint'),null);
    call(x,'Play');call(x,'Play');
    assert.deepEqual(tracker.opened.map(q=>[q.mode.width,q.mode.height,q.mode.fps]),[[4,2,60]]);
    set(x,'requestedWidth',8);set(x,'deviceName','Gray');
    assert.equal(get(x,'requestedWidth'),5);assert.equal(get(x,'deviceName'),'Color');
    call(x,'Pause');
    assert.equal(get(x,'isPlaying'),0);
    set(x,'requestedWidth',8);set(x,'requestedHeight',4);set(x,'requestedFPS',30);
    call(x,'Play');
    assert.equal(tracker.opened[1].mode.width,8);
    call(x,'Stop');
    s.ar.close();
    assert.equal(tracker.stops,2);
});

test('WebCamTexture supplies Unity row order, float subrects, shared CPU reads and reusable byte arrays',()=>{
    const {s,call,get,create,tick,send,tracker}=fixture();
    const x=create('Gray');
    call(x,'Play');
    assert.throws(()=>call(x,'GetPixels'),/frame/i);
    send(1,[0,127,254,255]);tick();
    assert.equal(get(x,'didUpdateThisFrame'),1);
    assert.deepEqual(['width','height','updateCount'].map(k=>s.call('Texture','get_'+k,x,[])),[2,2,1]);
    const old=new Array(4);
    assert.equal(call(x,'GetPixels32',old),old);
    assert.deepEqual(old.map(c=>c.r),[254,255,0,127]);
    assert.deepEqual({...old[2]},{r:0,g:0,b:0,a:255});
    assert.deepEqual(Array.from(call(x,'GetPixels',1,0,1,2),c=>c.g),[1,Math.fround(127/255)]);
    assert.equal(call(x,'GetPixel',0,1).r,0);
    assert.equal(call(x,'GetPixels').length,4);
    assert.equal(tracker.pixels,1);
    assert.equal(tracker.uploads,0);
    assert.throws(()=>call(x,'GetPixels32',new Array(3)),/array/i);
    assert.throws(()=>call(x,'GetPixels',1,0,2,2),/rectangle/i);
    tick();assert.equal(get(x,'didUpdateThisFrame'),0);
    send(1,[10,20,30,40]);tick();
    assert.equal(get(x,'didUpdateThisFrame'),0);
    send(2,[1,2,3,4]);tick();
    assert.deepEqual(Array.from(call(x,'GetPixels32'),c=>c.b),[3,4,1,2]);
    assert.equal(tracker.pixels,2);
    call(x,'Stop');
    assert.throws(()=>call(x,'GetPixel',0,0),/frame/i);
    s.ar.close();
});

test('WebCamTexture material bound before Play follows first frame, stop, restart and replacement',()=>{
    const {s,call,create,tick,send,tracker}=fixture(),camera=s.ar.camera;
    const x=create('Color'),y=create('Gray'),white={},pass={baseTex:white},other={};
    camera.bind(x.id,pass,'baseTex',white);
    assert.equal(pass.baseTex,white);
    call(x,'Play');call(y,'Play');
    const rgb=send();send(5,[1,2,3,4],{},1);tick();
    assert.equal(pass.baseTex,rgb);
    assert.equal(tracker.uploads,1);
    assert.equal(tracker.pixels,0);
    call(x,'Pause');assert.equal(pass.baseTex,white);
    call(x,'Play');
    const next=send(2,undefined,{},2);tick();
    assert.equal(pass.baseTex,next);
    pass.baseTex=other;
    send(3,undefined,{},2);tick();
    assert.equal(pass.baseTex,other);
    camera.bind(y.id,pass,'baseTex',white);
    const gray=pass.baseTex;
    call(x,'Stop');
    assert.equal(pass.baseTex,gray);
    s.pause(true);assert.equal(pass.baseTex,white);
    s.pause(false);tick();
    assert.equal(tracker.opened.length,4);
    const last=send(4,[8,9,10,11],{},3);tick();
    assert.equal(pass.baseTex,last);
    s.call('Object','Destroy',null,[y]);
    assert.equal(pass.baseTex,white);
    assert.equal(camera.lookup(y.id),null);
    s.ar.close();
    assert.equal(tracker.stops,4);
});

test('AR Foundation and multiple WebCamTexture consumers share one native feed, CPU array and texture',()=>{
    const {s,call,create,tick,send,tracker}=fixture({arManager:true}),camera=s.ar.camera;
    const x=create(),y=create('Color',4,2,30),white={},pass={};
    const m=s.component(s.map[1],ar+'ARCameraManager');
    const events=[];
    call(m,'add_frameReceived',{$nativeDelegate:e=>events.push(e)});
    tick();call(x,'Play');call(y,'Play');tick();
    assert.equal(tracker.opened.length,1);
    camera.bind(x.id,pass,'baseTex',white);
    const image=send();tick();
    assert.equal(pass.baseTex,image);
    assert.equal(events.length,1);
    const t=events[0].textures;
    const arTex=s.collections.items(t)[0];
    assert.equal(camera.asset(arTex.id),image);
    assert.equal(tracker.uploads,1);
    const saved={};
    assert.equal(call(m,'TryAcquireLatestCpuImage',s.ref(saved,'img')),1);
    assert.deepEqual(Array.from(call(x,'GetPixels32').slice(4,8),c=>c.a),[255,255,255,255]);
    assert.deepEqual({...call(y,'GetPixels32')[5]},{r:255,g:0,b:0,a:255});
    assert.equal(tracker.pixels,1);
    call(x,'Stop');assert.equal(tracker.stops,0);
    s.call('Behaviour','set_enabled',m,[false]);tick();
    assert.equal(tracker.stops,0);
    call(y,'Stop');assert.equal(tracker.stops,1);
    assert.equal(call(saved.img,'get_valid'),1);
    call(saved.img,'Dispose');
    s.ar.close();
});

test('WebCamTexture handles no device, interrupted, expired and failed streams without fabricating pixels',()=>{
    for(const config of [{opt:false},{fail:true},{}]){
        const {s,call,get,create,tracker}=fixture(config);
        if(config.opt===false)assert.equal(get(null,'devices').length,0);
        const x=create(config.fail||config.opt===false?'Color':'Unrecognized');
        call(x,'Play');assert.equal(get(x,'isPlaying'),0);
        if(config.opt===false)assert.equal(tracker.discovery,0);
        s.ar.close();
    }
    const {s,call,get,create,tick,send,tracker}=fixture();
    const x=create('Gray');
    call(x,'Play');send(1,[0,1]);tick();
    assert.throws(()=>call(x,'GetPixels32'),/available/i);
    const session=tracker.opened[0];
    session.interrupted=true;
    send(2,[1,2,3,4]);tick();
    assert.equal(get(x,'didUpdateThisFrame'),0);
    assert.throws(()=>call(x,'GetPixels32'),/camera frame/i);
    session.interrupted=false;
    send(3,[4,5,6,7]);tick();
    assert.equal(get(x,'didUpdateThisFrame'),1);
    session.failed=true;tick();
    assert.equal(get(x,'isPlaying'),0);
    assert.equal(tracker.stops,1);
    s.ar.close();
});
