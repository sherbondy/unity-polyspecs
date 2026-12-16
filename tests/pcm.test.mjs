import {Script} from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene,runtimeSource} from '../tools/runtime.mjs';

function instance(clips=[],extra={}){
    const state=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],mixers:[],
        voices:{sampleRate:48000,clips,groups:[],sampleData:true,output:true},
        nodes:[{id:1,name:'Speaker',speakers:[{enabled:true,playOnAwake:false}]}]},
        [],extra);
    const source=state.map[1].speakers[0];
    const call=(clip,method,...args)=>state.call('AudioClip',method,clip,args);
    const create=(...args)=>call(null,'Create','Data',...args);
    const sound=(method,...args)=>state.call('AudioSource',method,source,args);
    return {state,source,call,create,sound};
}
const callback=f=>({$nativeDelegate:f});
const span=(values,first,length)=>({$type:'System.Span`1',$struct:true,values,first,length});

test('interleaved sample frames, wraparound, complete channels and nonzero Span offsets',()=>{
    const {create,call}=instance();
    const clip=create(4,2,48000,0);
    assert.equal(call(clip,'SetData',[1,-1,.5,-.5,.25,-.25,.125,-.125],0),1);
    const read=Array(10).fill(8);
    assert.equal(call(clip,'GetData',span(read,2,7),3),1);
    assert.deepEqual(read,[8,8,.125,-.125,1,-1,.5,-.5,8,8]);
    assert.equal(call(clip,'SetData',span(read,4,5),3),1);
    const end=Array(4);
    call(clip,'GetData',end,3);
    assert.deepEqual(end,[1,-1,.5,-.5]);
    assert.equal(call(clip,'GetData',null,0),1);
    assert.equal(call(clip,'GetData',end,4),0);
    for(const [data,start] of [[end,4],[end,-1],[null,0],[[],0]])
        assert.throws(()=>call(clip,'SetData',data,start),e=>e.$type==='System.ArgumentException');
    assert.throws(()=>create(1,0,22050,0));
    assert.throws(()=>create(0,1,44100,0));
    assert.throws(()=>create(20,2,0,0));
});

test('Create runs a static generator in Unity-sized blocks and copied voices share mutable clip identity',()=>{
    const {create,call,state,sound,source}=instance(),steps=[];
    const fill=callback(samples=>{steps.push(samples.length);samples.fill(.25)});
    const jump=callback(frame=>steps.push(-100-frame));
    const clip=create(5678,2,44100,0,fill,jump);
    assert.deepEqual(steps,[-100,4096,4096,3164]);
    assert.equal(clip.length,Math.fround(.128));
    const patch=Array(8);
    call(clip,'GetData',patch,4094);
    assert(patch.every(x=>x===.25));
    sound('set_clip',clip);
    sound('Play');
    sound('PlayOneShot',clip);
    assert.equal(source.sound.voices.length,2);
    assert.equal(state.sounds.snapshot(source.$node)[0].clip,clip);
    assert.equal(state.decode(clip),clip);
    assert.equal(call(clip,'UnloadAudioData'),1);
    assert.equal(call(clip,'get_loadState'),2);
    state.call('Object','Destroy',null,[clip]);
    assert.equal(source.sound.voices.length,0);
    assert.equal(source.sound.clip,null);
    assert.equal(clip.samplesData,null);
    assert(clip.$dead);
});

test('loading a readable clip uses exact PCM, isolates byte slices and releases stopped voices',()=>{
    const raw=new Float32Array([1,2,3,4].map(x=>x/8));
    const storage=Buffer.concat([Buffer.alloc(3,255),Buffer.from(raw.buffer),Buffer.alloc(7,255)]);
    const clipDef={name:'Alpha',channels:1,samples:4,frequency:44100,raw:true,loadType:0,track:'a'};
    let reads=0;
    const {state,call,sound,source}=instance([clipDef],{clipData:key=>{
        reads++;assert.equal(key,'a');
        return storage.subarray(3,19);
    }});
    const clip=state.sounds.clips[0];
    const output=Array(4);
    call(clip,'GetData',output,0);
    assert.deepEqual(output,[...raw]);
    call(clip,'SetData',[-.5],1);
    assert.equal(clip.samplesData[1],-.5);
    assert.equal(storage.readFloatLE(7),.25);
    sound('set_clip',clip);
    sound('Play');
    assert.equal(call(clip,'UnloadAudioData'),1);
    assert.equal(call(clip,'get_loadState'),0);
    assert.equal(source.sound.voices.length,0);
    assert.equal(clip.samplesData,null);
    assert.equal(call(clip,'LoadAudioData'),1);
    call(clip,'GetData',output,0);
    assert.equal(reads,2);
    assert.deepEqual(output,[...raw]);
});

test('generated streams reuse overlapping filter windows and seek across both ends',()=>{
    const {state,call,create}=instance();
    let cursor=0,reads=0;
    const clip=create(120000000,1,48000,1,callback(samples=>{
        for(let i=0;i<samples.length;i++)samples[i]=(cursor++%128)/128;
        reads+=samples.length;
    }),callback(index=>{cursor=index}));
    assert.equal(clip.samplesData,undefined);
    assert.equal(call(clip,'SetData',[0],0),0);
    assert.equal(call(clip,'GetData',[0],0),0);
    const track=state.sounds.memory.track(clip),voice={};
    for(const [start,pitch,seek] of [[0,1,true],[64,1,false],[128,.5,false],[120000000-8,1,true],[120000000+56,-1,false],[11,-1,true]]){
        const settings=new Float64Array([64,2,48000,start,pitch,1,0,0,0,track.frames,1,48000]);
        const data=track.buffer(voice,settings,seek);
        assert(data.length<=4096);
        for(let i=0;i<64;i++){
            const frame=((Math.floor(start+pitch*i)%track.frames)+track.frames)%track.frames;
            assert.equal(data[Math.floor(settings[3]+pitch*i)],(frame%128)/128);
        }
    }
    assert(reads<410);
});

test('audio output waits on empty queues, pauses, seeks once and returns handles to the pool',()=>{
    const createDriver=new Script(runtimeSource+'\npolySoundStream').runInNewContext({
        vec3:class {constructor(x,y,z){Object.assign(this,{x,y,z})}}
    });
    let pending=0;
    const events=[];
    const output={control:{maxFrameSize:16384,getPreferredFrameSize:()=>pending,
        enqueueAudioFrame:(samples,shape)=>events.push([samples.length,shape.x,shape.y])}};
    const module={renderPCM:(request,input,destination)=>{
        const p=new Float64Array(request);
        events.push([p[3],p[4],p[5]]);
        assert.equal(input.byteLength,4000);
        assert.equal(destination.byteLength,16384*2*4);
        p[8]=p[3]+p[0]*p[4];
        return p[0];
    }};
    const {state,create}=instance(),clip=create(1000,1,48000,0);
    const track=state.sounds.memory.track(clip);
    const driver=createDriver(module,[output]);
    const stream=driver.acquire(track);
    assert.throws(()=>driver.acquire(track),/queues/);
    const slot={audio:{play:()=>events.push('play'),pause:()=>events.push('pause'),resume:()=>events.push('resume')}};
    const voice={position:10.5,clip,revision:0},sound={pitch:.5,panStereo:0,spatialBlend:0};
    const go=paused=>driver.pump(stream,slot,voice,sound,true,paused);
    go(false);
    assert.deepEqual(events,['play']);
    pending=43;
    go(false);go(true);go(false);
    voice.revision++;voice.position=22;
    go(false);
    assert.deepEqual(events,['play',[10.5,.5,1],[32768,43,2],'pause','resume',[32,.5,1],
        [32768,43,2],[22,.5,1],[32768,43,2]]);
    pending=16385;
    assert.throws(()=>go(false));
    driver.release(stream);driver.release(stream);
    assert.equal(driver.acquire(track).output,output);
    assert.throws(()=>driver.acquire(track));
});

test('the signed Simulator received managed playback plus the Unity sample reference',()=>{
    const p=JSON.parse(readFileSync(new URL('../Validation/simulator/sample-data.json',import.meta.url)));
    assert(p.signatureVerified&&p.packageBytes>0&&p.packageBytes<25000000);
    assert.equal(p.runner,'Lens Studio Simulator');
    assert.equal(p.errors,0);
    assert(p.checkpoints.some(s=>s.includes('171 checks, 269 float values, 7 simultaneous voices')&&s.endsWith('PASS')));
});

// Independent RIFF builder. Exercise byte offsets and an odd-length
// metadata chunk before the format and data chunks.
function wave(bits,channels,rate,values,{ext=false,float=false}={}){
    const width=bits/8,fmt=ext?40:16,p=32+fmt,t=p+8;
    const file=Buffer.alloc(t+width*values.length+(width*values.length&1)+13,0);
    const b=file.subarray(7,file.length-6);
    b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEJUNK',8);b.writeUInt32LE(3,16);
    b.write('fmt ',24);b.writeUInt32LE(fmt,28);
    b.writeUInt16LE(ext?65534:float?3:1,32);b.writeUInt16LE(channels,34);
    b.writeUInt32LE(rate,36);b.writeUInt32LE(rate*width*channels,40);
    b.writeUInt16LE(width*channels,44);b.writeUInt16LE(bits,46);
    if(ext){
        b.writeUInt16LE(22,48);b.writeUInt16LE(bits,50);
        Buffer.from((float?'03':'01')+'00000000001000800000aa00389b71','hex').copy(b,56);
    }
    b.write('data',p);b.writeUInt32LE(values.length*width,p+4);
    values.forEach((x,i)=>{
        const j=t+i*width;
        if(float&&bits===64)b.writeDoubleLE(x,j);
        else if(float)b.writeFloatLE(x,j);
        else if(bits===8)b.writeUInt8(x+128,j);
        else b.writeIntLE(x,j,width);
    });
    return b;
}

function downloaded(bytes,options={}){
    const decode=new Script(runtimeSource+'\npolyLensWebAudio').runInNewContext({});
    let packet;
    decode(bytes,{finish:p=>{packet=p}},20,'audio/wav','file:///cache/sound.wav',{output:true,...options});
    return packet;
}
test('downloaded WAV retains every channel, precision and source frame, even on sliced buffers',()=>{
    const {call,state}=instance();
    for(const bits of [8,16,24,32,64]){
        const scale=2**(bits-1);
        for(const float of bits===64?[true]:bits===32?[false,true]:[false]){
            const channels=bits===8?1:3;
            const inputs=float?[-.76,.34,.8,.2,Infinity,NaN]:[-scale,scale-1,0,-1,-scale/2,scale/4];
            const pcm=wave(bits,channels,24000,inputs,{ext:bits>=24,float});
            const {clip}=downloaded(pcm);
            assert.equal(clip.loadType,0);
            assert.equal(clip.samples,inputs.length/channels);
            assert.equal(clip.channels,channels);
            assert.equal(clip.frequency,24000);
            assert.equal(clip.name,'');
            const y=inputs.map(x=>Number.isFinite(x)?Math.fround(float?x:x/scale):0);
            const into=new Array(inputs.length+3).fill(99);
            assert.equal(call(clip,'GetData',span(into,1,6),clip.samples-1),1);
            assert.deepEqual(into,[99,...y.slice(-channels),...y.slice(0,-channels),99,99]);
            const track=state.sounds.memory.track(clip);
            const p=new Float64Array([4,2,48000,0,1,1,0,0,0,track.frames,channels,24000]);
            const window=track.buffer({},p,true);
            assert.deepEqual([...window.slice(p[3]*channels,p[3]*channels+6)],y);
            assert(!clip.samplesData);
            assert.equal(call(clip,'SetData',Array(channels).fill(.125),clip.samples-1),1);
            assert(!clip.copyFrames);
            assert.equal(track.buffer({},p,true).at(-1),.125);
            assert.equal(downloaded(pcm,{stream:true}).clip.streamOnly,true);
            assert.equal(call(downloaded(pcm,{stream:true}).clip,'GetData',into,0),0);
        }
    }
});

test('wave chunk boundaries and invalid channel layouts report a processing error',()=>{
    const wav=wave(16,2,48000,[1,2,3,4]);
    for(const broken of [wav.subarray(0,wav.length-1),...[[34,0],[34,9],[44,2],[46,14],[36,0]].map(([p,n])=>{
        const b=Buffer.from(wav);
        if(p===36)b.writeUInt32LE(n,p);else b.writeUInt16LE(n,p);
        return b;
    })]){
        assert.match(downloaded(broken).processing,/Unable to decode/);
    }
});

test('seeking a managed stream starts its reader on the requested sample and wraps at the boundary',()=>{
    const {create,state}=instance();
    let cursor=0;
    const positions=[];
    const clip=create(500000,1,48000,1,callback(data=>{
        for(let i=0;i<data.length;i++)data[i]=(cursor++%80)/100;
    }),callback(frame=>{cursor=frame;positions.push(frame)}));
    const track=state.sounds.memory.track(clip),voice={};
    for(const start of [0,900,499996]){
        const p=new Float64Array([8,2,48000,start,1,1,0,0,0,track.frames,1,48000]);
        const pcm=track.buffer(voice,p,true);
        assert.equal(pcm[p[3]],Math.fround(start%80/100));
    }
    assert.deepEqual(positions,[0,900,499996,0]);
});

test('interactive Preview reads stereo PCM with independent pitch, loop state and channel gain',()=>{
    const module=new Script(runtimeSource+'\npolyPreviewSound()').runInNewContext({});
    const input=new Float32Array([1,-1,.5,-.5,0,0,-.5,.5]);
    const p=new Float64Array([5,2,48000,3,-.5,1,-1,0,0,4,2,48000]);
    const out=new Float32Array(10);
    assert.equal(module.renderPCM(p.buffer,input.buffer,out.buffer),5);
    assert.deepEqual([...out],[-.5,0,-.25,0,0,0,.25,0,.5,0]);
    assert.equal(p[8],.5);
    p[3]=3;p[4]=1;p[5]=0;p[6]=0;
    assert.equal(module.renderPCM(p.buffer,input.buffer,out.buffer),1);
    assert.deepEqual([...out],[-.5,.5,0,0,0,0,0,0,0,0]);
    const bytes=wave(16,2,48000,[-32768,8192,16384,0]);
    const raw=Buffer.concat([bytes.subarray(0,12),bytes.subarray(24)]);
    const song=module.prepare(raw);
    assert.equal(song.frames,2);
    const left=song.spawn(),right=song.spawn();
    p[0]=1;p[3]=0;p[5]=1;
    for(const [render,level] of [[left,-1],[left,.5],[right,-1],[left,-1]]){
        assert.equal(render(p.buffer,out.buffer),1);
        assert.equal(out[0],level);
        p[3]=-1;
    }
});
