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
