import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {polyMath,polyScene,runtimeSource} from '../tools/runtime.mjs';

const M=polyMath();
const draw=new Script(runtimeSource+'\npolyLensSounds').runInNewContext();
function fixture({auto=false,silent=false,enabled=true}={}){
    const calls=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],mixers:[{name:'Room',values:{Master:0,Foley:-20}}],
        voices:{sampleRate:48000,clips:[
            {name:'Blank',track:silent?null:'a',length:1,samples:48000,frequency:48000,channels:2},
            {name:'Short',track:silent?null:'b',length:.25,samples:6000,frequency:24000,channels:1}
        ],groups:[{mixer:0,name:'Master',path:'Master',route:['Master']},
            {mixer:0,name:'Foley',path:'Master/Foley',route:['Master','Foley']}]},
        nodes:[{id:1,name:'Dock',speakers:[{clip:{$sound:0},enabled,playOnAwake:auto},{clip:{$sound:1},playOnAwake:false}]}]},
        [],{audio:(n,...args)=>calls.push(args),log:x=>calls.push(x)});
    const n=s.map[1],[c,other]=n.speakers;
    const call=(t,key,...args)=>s.call(t.$type,key,t,args);
    const go=(key,...args)=>call(c,key,...args);
    const listen=(key,...args)=>s.call('AudioListener',key,null,args);
    const time=()=>s.call('AudioSettings','get_dspTime',null,[]);
    const tick=(d=1/60)=>s.tick(d);
    return {s,n,c,other,call,go,listen,time,tick,calls};
}
test('audio source references, source-rate metadata, delayed start and independent one shots',()=>{
    const {s,n,c,other,call,go,time,tick,calls}=fixture();
    const clip=go('get_clip'),short=call(other,'get_resource');
    assert.equal(s.decode({$id:1,kind:'AudioSource',$source:1}),other);
    assert.equal(s.component(n,'AudioSource'),c);
    assert.equal(call(clip,'get_samples'),48000);
    assert.equal(call(short,'get_length'),.25);
    assert.equal(call(clip,'get_channels'),2);
    assert.equal(call(short,'get_frequency'),24000);
    go('PlayDelayed',.25);
    assert.equal(go('get_isPlaying'),1);
    tick(.2);
    assert.equal(calls.length,0);
    go('PlayOneShot',short,.45);
    tick(.15);
    assert.equal(go('get_timeSamples'),4800);
    assert.equal(c.sound.voices.length,2);
    assert.deepEqual(calls,[['b',true,.45],['a',true,1]]);
    tick(.1);
    assert.equal(c.sound.voices.length,1);
    assert.equal(go('get_timeSamples'),9600);
    go('Pause');tick(.6);assert.equal(go('get_isPlaying'),0);
    assert.equal(go('get_timeSamples'),9600);
    go('UnPause');
    go('set_time',.875);tick(.125);
    assert.equal(go('get_isPlaying'),0);
    assert.equal(go('get_timeSamples'),0);
    assert(Math.abs(time()-1.175)<1e-12);
});
test('silent build keeps clip identity and gameplay clocks without allocating a player',()=>{
    const {s,n,go,tick,calls}=fixture({auto:true,silent:true});
    const clip=go('get_clip');
    assert.equal(go('get_isPlaying'),1);
    go('set_loop',1);go('set_timeSamples',42000);
    s.time.timeScale=0;tick(.375);
    assert.equal(go('get_time'),.25);
    assert.equal(go('get_clip'),clip);
    assert.equal(go('get_clip').track,null);
    assert.deepEqual(calls,[]);
    s.enable(n,false);assert.equal(go('get_isPlaying'),0);
    s.enable(n,true);assert.equal(go('get_timeSamples'),0);
    assert.equal(go('get_isPlaying'),1);
    const e={obj:{createComponent(){throw Error('silent media')}}};
    draw(e,n,s,{},true);assert.equal(e.channels.size,0);
});
test('mixer group gain, listener pause, scheduling and explicit end times',()=>{
    const {s,c,other,go,listen,time,tick,call}=fixture();
    const group=s.decode({$group:1}),mixer=call(group,'get_audioMixer');
    assert.equal(call(mixer,'FindMatchingGroups','Master').length,2);
    assert.equal(call(mixer,'FindMatchingGroups','Foley')[0],group);
    go('set_outputAudioMixerGroup',group);
    go('set_volume',.6);listen('set_volume',.5);
    const level=()=>s.sounds.level(c.sound);
    assert.equal(level(),.03);
    call(mixer,'SetFloat','Foley',0);
    assert.equal(level(),.3);
    call(mixer,'ClearFloat','Foley');go('set_ignoreListenerVolume',1);
    assert.equal(level(),.06);
    go('set_outputAudioMixerGroup',null);assert.equal(level(),.6);
    go('PlayScheduled',time()+.5);
    go('SetScheduledStartTime',time()+.2);
    go('SetScheduledEndTime',time()+.4);
    call(other,'set_ignoreListenerPause',1);call(other,'Play');
    listen('set_pause',1);tick(.3);
    assert.equal(time(),0);
    assert.equal(call(other,'get_isPlaying'),0);
    listen('set_pause',0);tick(.25);
    assert.equal(go('get_timeSamples'),2400);
    tick(.15);
    assert.equal(go('get_isPlaying'),0);
    go('Play',4410);tick(.2);
    assert.equal(go('get_timeSamples'),4800);
});
test('clone and destroy preserve sibling references and clean temporary spatial emitters',()=>{
    const {s,n,c,other,go,tick,call}=fixture();
    go('set_volume',.4);go('set_outputAudioMixerGroup',s.decode({$group:1}));
    go('Play');
    const clone=s.call('Object','Instantiate',null,[other]);
    assert.equal(clone,clone.$node.speakers[1]);
    const copy=clone.$node.speakers[0];
    assert.equal(call(copy,'get_outputAudioMixerGroup'),go('get_outputAudioMixerGroup'));
    assert.equal(call(copy,'get_clip'),go('get_clip'));
    assert.equal(call(copy,'get_volume'),.4);
    assert.equal(call(copy,'get_isPlaying'),0);
    const added=s.call('GameObject','AddComponent',n.components.GameObject,[],'AudioSource');
    assert.equal(s.call('Component','GetComponents',c,[],'AudioSource').length,3);
    s.call('Object','Destroy',null,[c]);tick();
    assert.equal(s.component(n,'AudioSource'),other);
    assert.equal(n.speakers.length,2);
    assert.equal(n.speakers[1],added);
    s.call('AudioSource','PlayClipAtPoint',null,[other.sound.clip,M.v(1,2,3),.5]);
    const transient=s.find('One shot audio');
    assert.equal(transient.p.x,1);assert.equal(transient.sound.volume,.5);
    assert.equal(transient.sound.spatialBlend,1);
    tick(.25);assert.equal(s.find('One shot audio'),null);
});
test('source mute, simultaneous channels, seek, pause and cleanup reach the Lens component boundary',()=>{
    const {s,n,go,other,call,listen,tick}=fixture({auto:true,enabled:false});
    assert.equal(go('get_isPlaying'),0);
    s.call('Behaviour','set_enabled',n.speakers[0],[1]);
    const parts=[];
    const e={obj:{createComponent(type){
        assert.equal(type,'Component.AudioComponent');
        const audio={spatialAudio:{positionEffect:{},distanceEffect:{}},plays:[],
            play(loops){this.plays.push(loops)},stop(){this.stopped=true},destroy(){this.gone=true},
            pause(){this.paused=true},resume(){this.paused=false}};
        parts.push(audio);return audio;
    }}};
    const sync=()=>draw(e,n,s,{a:1,b:2},true);
    go('set_spatialBlend',1);go('set_loop',1);go('set_minDistance',.25);
    go('PlayOneShot',other.sound.clip,.5);call(other,'Play');sync();
    assert.equal(parts.length,3);
    const [loop,shot,independent]=parts;
    assert.equal(loop.audioTrack,1);assert.equal(shot.audioTrack,2);
    assert.deepEqual(loop.plays,[-1]);assert.deepEqual(shot.plays,[1]);
    assert.equal(loop.spatialAudio.distanceEffect.minDistance,25);
    assert.equal(shot.volume,.5);
    go('set_time',.375);go('set_mute',1);sync();
    assert.equal(loop.position,.375);assert.equal(shot.volume,0);
    assert.equal(independent.volume,1);
    listen('set_pause',1);sync();assert(loop.paused);
    listen('set_pause',0);sync();assert(!loop.paused);
    tick(.25);sync();
    assert(shot.gone&&independent.gone);
    assert(!loop.stopped);
    go('Stop');sync();assert(loop.gone&&loop.stopped);
    assert.equal(e.channels.size,0);
});
test('channel budget favors higher priority components and warns once',()=>{
    const {go,call,other,n,calls}=fixture();
    const clip=go('get_clip');
    go('set_priority',-5);
    assert.equal(go('get_priority'),0);
    for(let i=0;i<35;i++)go('PlayOneShot',clip);
    call(other,'Play');
    assert.equal(n.sound.voices.length,32);
    assert.equal(call(other,'get_isPlaying'),0);
    assert.equal(calls.filter(x=>typeof x==='string').length,1);
    go('Stop');
    call(other,'Play');assert.equal(call(other,'get_isPlaying'),1);
});

const effects=new Script(runtimeSource+'\n;({draw:polyLensSounds,stream:polySoundStream})').runInNewContext({
    vec3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}},
    Audio:{PlaybackMode:{LowLatency:1}}
});
function voices(count=4){
    const made=[],queued=[],packets=[];
    let need=1600,generation=0;
    const outputs=Array.from({length:count},(_,id)=>({id,control:{
        maxFrameSize:2048,getPreferredFrameSize:()=>need,
        enqueueAudioFrame(samples,shape){
            const n=shape.x*2;
            assert(n<=samples.length);
            queued.push({id,x:samples[0],y:samples[n-1],n});
        }
    }}));
    const tracks={$stream:{driver:effects.stream({},outputs)}};
    for(const key of ['a','b']){
        tracks[key]={encoded:true,decoded:{frequency:48000,frames:48000,channels:2,spawn(){
            const token=++generation;
            return (params,data)=>{
                const p=new Float64Array(params);
                packets.push({token,offset:p[3],pan:p[6],speed:p[4]});
                new Float32Array(data).fill(key==='a'?.2:.8,0,2*p[0]);
                p[8]=p[0];return p[0];
            };
        }}};
    }
    const entry=()=>({obj:{enabled:true,createComponent(){
        const audio={playbackMode:0,spatialAudio:{positionEffect:{},distanceEffect:{}},plays:0,
            play(n){assert.equal(n,-1);this.plays++},
            isPlaying(){return !this.paused&&!this.stopped},
            isPaused(){return !!this.paused},
            pause(){this.paused=true;return true},resume(){this.paused=false;return true},
            stop(){this.stopped=true},destroy(){this.gone=true}};
        made.push(audio);
        return audio;
    }}});
    const ctx=fixture(),e=entry(),driver=tracks.$stream.driver;
    const render=(dt=1/30,node=e)=>{
        effects.draw(node,ctx.n,ctx.s,tracks,true);
        driver.quiet(dt);
    };
    const later=()=>{ctx.tick(.25);render();};
    return {...ctx,e,entry,driver,render,later,need:n=>{need=n},outputs,tracks,made,queued,packets};
}

test('finished effects can share a warm output, with a fresh cursor and independent gain, pan and clock',()=>{
    const {go,other,s,call,listen,render,later,made,queued,packets,driver,e}=voices();
    const clip=other.sound.clip;
    go('PlayOneShot',clip,.4);
    render();
    assert.equal(made.length,1);
    assert.equal(made[0].volume,.4);
    assert.equal(made[0].playbackMode,1);
    assert(queued[0].y>.79);
    later();
    assert.equal(e.channels.size,0);
    assert.equal(go('get_isPlaying'),0);
    assert.equal(made[0].volume,0);
    assert.deepEqual(queued.at(-1),{id:0,x:0,y:0,n:3200});
    call(other,'set_panStereo',-.5);
    call(other,'set_pitch',1.5);
    call(other,'set_spatialBlend',1);
    call(other,'PlayOneShot',s.sounds.clips[0],.7);
    render();
    assert.equal(made.length,1);
    assert.equal(made[0].plays,1);
    assert.equal(made[0].volume,.7);
    assert(made[0].spatialAudio.enabled);
    assert(queued.at(-1).y>.19&&queued.at(-1).y<.21);
    assert.deepEqual(packets,[{token:1,offset:0,speed:1,pan:0},{token:2,offset:0,speed:1.5,pan:-.5}]);
    listen('set_pause',1);render();
    assert(made[0].paused);
    listen('set_pause',0);render();
    assert(!made[0].paused);
    call(other,'Stop');
    assert(made[0].gone);
    driver.clear();
});

test('simultaneous effects keep independent voices, bounded idle outputs and the full active voice budget',()=>{
    const {go,other,render,later,made,driver,e}=voices(32);
    const play=n=>{for(let i=0;i<n;i++)go('PlayOneShot',other.sound.clip);render()};
    play(32);
    assert.equal(new Set(made.map(a=>a.audioTrack)).size,32);
    assert.equal(e.channels.size,32);
    later();
    assert.equal(made.filter(a=>!a.gone).length,2);
    play(32);
    assert.equal(made.length,62);
    assert.equal(e.channels.size,32);
    assert.equal(new Set(made.filter(a=>!a.gone).map(a=>a.audioTrack)).size,32);
    later();
    driver.quiet(2);
    assert(made.every(a=>a.gone));
    play(2);
    later();
    driver.clear();
    assert(made.every(a=>a.gone));
});

test('warm outputs never follow a different source object or deliver pending sound after an early stop',()=>{
    const {go,other,render,later,made,need,driver,e,entry}=voices(1);
    const play=()=>go('PlayOneShot',other.sound.clip);
    play();render();need(0);later();
    play();render();
    assert.equal(made.length,2);
    assert(made[0].stopped);
    need(1600);render();later();
    play();render(1/30,entry());
    assert.equal(made.length,3);
    assert(made[1].gone);
    go('Stop');
    assert(made[2].gone);
    play();render();later();
    e.obj.enabled=false;
    driver.quiet(.01);
    assert(made.every(a=>a.gone));
});

test('queue errors release reservations, including failed decoder starts',()=>{
    const {driver,tracks,outputs}=voices(1),a=tracks.a;
    const start=a.decoded.spawn;
    a.decoded.spawn=()=>{throw Error('bad data')};
    assert.throws(()=>driver.acquire(a),/bad data/);
    a.decoded.spawn=start;
    outputs[0].control.maxFrameSize=0;
    assert.throws(()=>driver.acquire(a),/size/);
    outputs[0].control.maxFrameSize=2048;
    const live=driver.acquire(a);
    assert(live.output);
    driver.release(live);
    driver.release(live);
    assert(driver.acquire(a));
    assert.throws(()=>driver.acquire(a),/queues/);
});

test('one empty effects speaker can start silent, leaving the game clock and available channels alone',()=>{
    const {s,c,go,render,made,queued,packets,other,driver}=voices(1);
    s.doc.voices.primeEffect=true;
    c.sound.clip=null;
    render();
    assert.equal(made.length,1);
    const a=made[0];
    assert(a.isPlaying());
    assert.equal(a.volume,0);
    assert.equal(go('get_isPlaying'),0);
    assert.equal(packets.length,0);
    assert.equal(queued[0].x,0);
    assert.equal(queued[0].y,0);
    go('PlayOneShot',other.sound.clip,.6);
    render();
    assert.equal(a.volume,.6);
    assert.equal(made.length,1);
    assert.equal(a.plays,1);
    assert(queued.at(-1).x>.79);
    go('Stop');render();
    assert.equal(made.length,1);
    driver.clear();
});

test('deferred, muted, assigned and disabled sources do not speculatively start output',()=>{
    for(const reason of ['deferred','mute','assigned','disabled','auto','absent']){
        const {s,c,render,made,tick}=voices();
        if(reason!=='absent')s.doc.voices.primeEffect=true;
        if(reason!=='assigned')c.sound.clip=null;
        if(reason==='mute')c.sound.mute=true;
        if(reason==='disabled')c.sound.enabled=false;
        if(reason==='auto')c.sound.playOnAwake=true;
        if(reason==='deferred'){tick();tick()}
        render();
        assert.equal(made.length,0,reason);
    }
});

test('a missing Lens speaker cannot strand a reserved output',()=>{
    const {go,render,made,other,e}=voices(1);
    const create=e.obj.createComponent;
    e.obj.createComponent=()=>null;
    go('PlayOneShot',other.sound.clip);
    assert.throws(()=>render(),/output unavailable/);
    assert.equal(e.channels.size,0);
    e.obj.createComponent=create;
    render();
    assert.equal(made.length,1);
    assert.equal(made[0].plays,1);
    go('Stop');
});

test('an idle effects source waits in pause and wakes with no old samples or stale clip position',()=>{
    const {s,c,go,render,made,queued,packets,other,driver,later}=voices(1);
    s.doc.voices.primeEffect=true;
    c.sound.clip=null;
    render();
    const a=made[0];
    driver.quiet(3);
    assert(a.isPaused());
    const count=queued.length;
    for(let i=0;i<240;i++)driver.quiet(1/30);
    assert.equal(queued.length,count);
    assert.equal(go('get_isPlaying'),0);
    go('PlayOneShot',other.sound.clip);
    render();
    assert(a.isPlaying());
    assert(queued.at(-1).x>.79);
    assert.equal(packets[0].offset,0);
    later();
    driver.quiet(4);
    assert(a.isPaused());
    a.resume=()=>false;
    go('PlayOneShot',s.sounds.clips[0]);
    render();
    assert(a.gone);
    assert.equal(made.length,2);
    assert(made[1].isPlaying());
    assert(queued.at(-1).x<.21);
    assert.equal(packets.at(-1).offset,0);
    go('Stop');
});

test('a paused output does not block an unrelated source and can be cleared on scene exit',()=>{
    for(const close of [false,true]){
        const {s,c,go,render,made,other,driver,entry}=voices(1);
        s.doc.voices.primeEffect=true;
        c.sound.clip=null;
        render();driver.quiet(4);
        assert(made[0].isPaused());
        if(close)driver.clear();
        else{
            go('PlayOneShot',other.sound.clip);
            render(1/60,entry());
            assert(made[1].isPlaying());
            go('Stop');
        }
        assert(made[0].gone);
    }
});

test('successful Lens pause and resume transitions can return false',()=>{
    const {s,c,render,go,other,made,driver,queued}=voices(1);
    s.doc.voices.primeEffect=true;
    c.sound.clip=null;
    render();
    const audio=made[0];
    audio.pause=function(){this.paused=true;return false};
    audio.resume=function(){this.paused=false;return false};
    audio.isPlaying=function(){return !this.stopped};
    driver.quiet(3);
    const before=queued.length;
    driver.quiet(1);
    assert(audio.isPaused()&&!audio.gone);
    assert.equal(queued.length,before);
    go('PlayOneShot',other.sound.clip);
    render();
    assert(!audio.isPaused()&&audio.isPlaying());
    assert.equal(made.length,1);
    assert(queued.at(-1).x>.79);
    go('Stop');
});

test('Seeking a stopped clip preserves the sample offset until scheduled playback starts',()=>{
    const {go,call,other,time,tick}=fixture({silent:true});
    // 0.1025f * 48000 rounds to 4920 in float arithmetic, but truncating a double gives 4919.
    go('set_time',Math.fround(.1025));
    assert.equal(go('get_timeSamples'),4920);
    assert.equal(go('get_time'),0);
    go('PlayDelayed',.5);
    assert.equal(go('get_time'),Math.fround(4920/48000));
    tick(.125);
    assert.equal(go('get_timeSamples'),4920);
    go('set_timeSamples',10001);
    go('Pause');
    assert.equal(go('get_time'),Math.fround(10001/48000));
    go('Stop');
    assert.equal(go('get_timeSamples'),0);
    assert.equal(go('get_time'),0);
    call(other,'set_time',Math.fround(.1025));
    assert.equal(call(other,'get_timeSamples'),2460);
    assert.equal(call(other,'get_time'),0);
    call(other,'PlayScheduled',time()+.25);
    assert.equal(call(other,'get_time'),Math.fround(2460/24000));
});
