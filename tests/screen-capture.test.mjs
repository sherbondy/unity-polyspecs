import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function view(options={},adapter={},program=[]){
    const frames=[];
    const s=polyScene({v:1,display:true,viewportWidth:4,aspect:2,camera:1,hasDisplay:true,
        storage:{},types:{},targets:{},pixels:true,screenCapture:true,
        nodes:[{id:1,camera:true,p:[0,0,-5]}],...options},program,{
        readGameView:(w,h)=>{
            frames.push([w,h]);
            const data=new Uint8Array(w*h*4);
            for(let i=0;i<w*h;i++)data.set([i%w,Math.floor(i/w),frames.length,255],i*4);
            return data;
        },...adapter});
    const snap=(n,...args)=>s.call('ScreenCapture','CaptureScreenshot'+n,null,args);
    return {s,frames,snap};
}

test('native display frames are inaccessible, including from a stale panel',()=>{
    const {s,frames,snap}=view();
    const image=snap('AsTexture');
    s.doc.display=false;
    assert.throws(()=>snap('AsTexture'),/Game View/);
    assert.throws(()=>snap('','bad.png'),/Game View/);
    assert.throws(()=>s.call('Texture2D','ReadPixels',image,[{x:0,y:0,width:1,height:1},0,0]),/RenderTexture/);
    assert.equal(frames.length,1);
});

test('capture uses the virtual dimensions, copies each result and honors supersampling',()=>{
    const {s,frames,snap}=view();
    const a=snap('AsTexture'),b=snap('AsTexture',1);
    assert.notEqual(a,b);
    assert.deepEqual([a.width,a.height,a.format,a.mipmapCount],[4,2,3,1]);
    assert.deepEqual([...a.data.slice(-3)],[3,1,1]);
    a.data[0]=88;
    assert.equal(b.data[0],0);
    const c=snap('AsTexture',3);
    assert.deepEqual([c.width,c.height],[12,6]);
    assert.deepEqual([...c.data.slice(-3)],[11,5,2]);
    const mono=s.call('ScreenCapture','CaptureScreenshotAsTexture',null,[3],null,'ScreenCapture+StereoScreenCaptureMode',true);
    assert.deepEqual([mono.width,mono.height],[4,2]);
    assert.deepEqual(frames,[[4,2],[12,6],[4,2]]);
    assert.throws(()=>snap('AsTexture',0),/positive/);
    assert.throws(()=>snap('AsTexture',2048),/4096/);
    assert.equal(frames.length,3);
});

test('screen ReadPixels respects subrectangles and the active RenderTexture takes precedence',()=>{
    const {s,frames,snap}=view();
    const image=s.call('Texture2D','.ctor',null,[2,2,4,true]);
    const read=(x,y,offset,mips=true)=>s.call('Texture2D','ReadPixels',image,[{x,y,width:2,height:1},0,offset,mips]);
    read(1,1,0,false);
    assert.deepEqual([...image.data.slice(0,8)],[1,1,1,255,2,1,1,255]);
    assert.equal(image.data.at(-1),0);
    read(0,0,1);
    assert.equal(image.data.at(-1),255);
    assert.throws(()=>read(3,0,0),/outside/);
    const rt=s.call('RenderTexture','.ctor',null,[4,2,0,0]);
    s.call('RenderTexture','set_active',null,[rt]);
    snap('IntoRenderTexture',rt);
    assert.equal(s.targets.active,rt);
    assert.equal(rt.cpu[3],255);
    rt.cpu[0]=100;
    read(0,0,1);
    assert.equal(image.data[8],100);
    assert.equal(snap('AsTexture').data[0],0);
    assert.deepEqual(frames,[[4,2]]);
    assert.throws(()=>snap('IntoRenderTexture',null),/destination/);
});

test('a deferred read waits for the completed display and keeps the logical player frame',()=>{
    let image,fence=0;
    const events=[];
    const {s,frames}=view({types:{Check:{Update:0}},renderSteps:[0],nodes:[
        {id:1,camera:true,p:[0,0,-5]},{id:2,scripts:[{type:'Check',enabled:true}]}]},
    {deferDraw:true,drawReady:t=>t.gameFrame&&++fence===2,
        sync:r=>events.push(r.capture.request?.width||0)},
    [function* (r){
        image=yield* r.pixelCall('ScreenCapture','CaptureScreenshotAsTexture',null,[2]);
        const second=yield* r.pixelCall('ScreenCapture','CaptureScreenshotAsTexture',null,[2]);
        assert.equal(second.data[2],image.data[2]);
    }]);
    assert.deepEqual(events,[0]); // Initial display setup
    events.length=0;
    s.tick(1/60);s.tick(1/60);
    assert.deepEqual(events,[8]);assert.equal(image,undefined);
    s.tick(1/60);
    assert.equal(image.width,8);assert.equal(s.time.frameCount,1);
    assert.deepEqual(frames,[[8,4]]);
    assert.deepEqual(events,[8,0]);assert.equal(s.capture.request,null);
    assert.equal(s.waitingForRender,false);
});

test('capture failure unwinds through the managed caller and restores the presentation size',()=>{
    let message='';
    const {s}=view({types:{Check:{Update:0}},renderSteps:[0],nodes:[
        {id:1,camera:true,p:[0,0,-5]},{id:2,scripts:[{type:'Check',enabled:true}]}]},
    {deferDraw:true,readGameView:()=>null,sync:()=>{}},
    [function* (r){
        try{yield* r.pixelCall('ScreenCapture','CaptureScreenshotAsTexture',null,[])}
        catch(e){message=e.message}
    }]);
    s.tick(1/60);s.tick(1/60);
    assert.match(message,/completed frame/);
    assert.equal(s.capture.request,null);
    assert.equal(s.waitingForRender,false);
    assert.equal(s.exceptionCount,0);
});

test('queued screenshots encode at the end of the frame and only write game files',()=>{
    const {s,frames,snap}=view();
    const encoded=[];
    s.images={call(name,[image]){
        encoded.push([name,image.width,image.height]);
        return [137,80,78,71,image.width];
    }};
    assert.throws(()=>snap('','../bad.png'),/path/);
    assert.throws(()=>snap('','/tmp/bad.png'),/persistentDataPath/);
    assert.throws(()=>snap('','/data/StreamingAssets/old.png'),/read-only/);
    snap('','game.png',2);snap('','/cache/copy.png',2);
    snap('','/persistent/next.png');
    assert.equal(frames.length,0);assert.equal(s.storage.file('Exists',['/persistent/game.png']),0);
    s.tick(1/60);
    assert.deepEqual(encoded,[['EncodeToPNG',8,4],['EncodeToPNG',4,2]]);
    assert.deepEqual(frames,[[8,4],[4,2]]);
    for(const path of ['/persistent/game.png','/cache/copy.png'])
        assert.deepEqual(Array.from(s.storage.file('ReadAllBytes',[path])),[137,80,78,71,8]);
    assert.deepEqual(Object.keys(s.pixels.pool),[]);
    assert.equal(s.capture.writing,false);
});
