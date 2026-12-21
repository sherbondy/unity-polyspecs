import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function stage(){
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],playables:true,directors:true,curves:true,
        voices:{sampleRate:48000,playables:true,effects:true,environment:true,groups:[],clips:[
            {name:'Kick',track:'a',length:1.5,samples:72000,frequency:48000,channels:1},
            {name:'Pedal',track:'b',length:.75,samples:18000,frequency:24000,channels:1}
        ]},
        nodes:[{id:1,name:'Deck',speakers:[{clip:{$sound:0},enabled:true,playOnAwake:false},
            {clip:{$sound:1},enabled:true,playOnAwake:false}]}]},[]);
    const [left,right]=s.map[1].speakers,[first,second]=s.sounds.clips;
    const call=(x,key,...args)=>s.call(x.$type,key,x,args);
    const make=(type,...args)=>s.call('Audio.Audio'+type,'Create',null,args);
    const ext=(method,...args)=>s.call('Playables.PlayableExtensions',method,null,args);
    const sink=(method,...args)=>s.call('Playables.PlayableOutputExtensions',method,null,args);
    const graph=s.call('Playables.PlayableGraph','Create',null,['Jukebox']);
    const go=(op,...args)=>call(graph,op,...args);
    const source=(clip,loop=false)=>make('ClipPlayable',graph,clip,loop);
    const output=(target,p)=>{
        const out=make('PlayableOutput',graph,'Pair',target);
        sink('SetSourcePlayable',out,p);
        return out;
    };
    go('SetTimeUpdateMode',3);
    s.tick(1/30);
    return {s,left,right,first,second,call,make,ext,sink,graph,go,source,output};
}
test('retiring one graph path preserves the other output and unrelated one-shots on the source',()=>{
    const {s,left,right,first,second,call,go,source,output}=stage();
    call(left,'PlayOneShot',second,.5);
    const a=source(first),b=source(second,true);
    const x=output(left,a),y=output(left,b);
    go('Play');go('Evaluate',.125);
    assert.equal(left.sound.voices.length,3);
    assert.ok(call(a,'IsChannelPlaying')&&call(b,'IsChannelPlaying'));
    call(y,'SetTarget',right);
    assert.equal(left.sound.voices.length,2);
    go('Evaluate',0);
    assert.equal(right.sound.voices.length,1);
    assert.equal(right.sound.voices[0].clip,second);
    go('DestroyOutput',x);
    assert.equal(left.sound.voices.length,1);
    assert.equal(left.sound.voices[0].gain,.5);
    assert.ok(!call(a,'IsChannelPlaying')&&call(b,'IsChannelPlaying'));
    go('Destroy');
    assert.equal(right.sound.voices.length,0);
    assert.equal(left.sound.voices.length,1);
    s.tick(.1);
    assert.equal(right.sound.voices.length,0);
});
test('an output computes weights across nested mixers and allocates one voice per audible leaf',()=>{
    const {left,first,second,call,make,ext,sink,graph,go,source,output}=stage();
    const a=source(first),b=source(second);
    const mix=make('MixerPlayable',graph,2,true);
    const top=make('MixerPlayable',graph,1,false);
    const x=output(left,top);
    assert.ok(go('Connect',a,0,mix,0)&&go('Connect',b,0,mix,1)&&go('Connect',mix,0,top,0));
    ext('SetInputWeight',mix,0,.75);ext('SetInputWeight',mix,1,.75);
    ext('SetInputWeight',top,0,.5);ext('SetSpeed',top,2);sink('SetWeight',x,.25);
    go('Play');go('Evaluate',.125);
    assert.equal(left.sound.voices.length,2);
    for(const voice of left.sound.voices){
        assert.equal(voice.output.pitch,2);
        assert.equal(voice.gain,.0625);
        assert.equal(voice.position,voice.clip.frequency/4);
    }
    call(a,'SetClip',second);
    assert.equal(left.sound.voices.length,1);
    go('Evaluate',0);
    assert.ok(left.sound.voices.every(v=>v.clip===second));
    go('Disconnect',mix,1);assert.ok(ext('GetInput',mix,1).$handle===null);
    go('Evaluate',0);
    assert.equal(left.sound.voices.length,1);
    assert.equal(left.sound.voices[0].gain,.09375);
    sink('SetSourcePlayable',x,{$type:'Playables.Playable',$handle:null});
    assert.equal(left.sound.voices.length,0);
});
test('delays follow clip time, seeking at double speed, loop phase and explicit scrub policy',()=>{
    const {left,first,ext,call,go,source,output}=stage();
    const a=source(first,true),o=output(left,a);
    ext('SetSpeed',a,2);
    call(a,'Seek',1.375,.25,.5);
    go('Evaluate',.125);
    assert.equal(call(a,'GetStartDelay'),.25);
    assert.equal(call(a,'GetPauseDelay'),.75);
    assert.equal(left.sound.voices.length,0);
    go('Evaluate',.125);
    assert.equal(call(a,'GetStartDelay'),0);
    assert.equal(left.sound.voices[0].position,66000);
    go('Evaluate',.125);
    assert.equal(left.sound.voices[0].position,6000);
    assert.equal(call(a,'GetPauseDelay'),.25);
    go('Evaluate',.125);
    assert.equal(ext('GetPlayState',a),0);
    assert.equal(left.sound.voices.length,0);
    call(a,'Seek',.75,0);call(o,'SetEvaluateOnSeek',false);
    go('Evaluate',0);assert.equal(left.sound.voices.length,0);
    call(o,'SetEvaluateOnSeek',true);go('Evaluate',0);
    assert.equal(left.sound.voices[0].position,36000);
    go('Stop');assert.equal(left.sound.voices.length,0);
});

import {Script} from 'node:vm';
import {runtimeSource} from '../tools/runtime.mjs';

// Capture frames before the host volume control. The Preview decoder,
// resampler and output path are identical whether Studio is muted or not.
function queue(){
    const mix=new Script(runtimeSource+'\n;({polyLensSounds,polySoundStream,polyPreviewSound})').runInNewContext({
        vec3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}}
    });
    const slices=[],components=[];
    const frames=96;
    const controls=Array.from({length:4},()=>({control:{maxFrameSize:frames,getPreferredFrameSize:()=>frames,
        enqueueAudioFrame(data,size){
            assert.equal(size.x,frames);assert.equal(size.y,2);slices.push(Array.from(data));
        }}}));
    function wave(count,frequency){
        const b=Buffer.alloc(44+count*2);
        b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
        b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
        b.writeUInt32LE(frequency,24);b.writeUInt32LE(frequency*2,28);
        b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(count*2,40);
        for(let j=0;j<count;j++)b.writeInt16LE((j%128)*128,44+j*2);
        return {encoded:true,bytes:b};
    }
    const tracks={a:wave(72000,48000),b:wave(18000,24000),$stream:{driver:mix.polySoundStream(mix.polyPreviewSound(),controls)}};
    const entry={obj:{createComponent(){
        const audio={play(){},stop(){},destroy(){this.disposed=true},pause(){},resume(){},spatialAudio:{}};
        components.push(audio);
        return audio;
    }}};
    return {components,slices,pump(s,source){mix.polyLensSounds(entry,source.$node,s,tracks,true)}};
}
test('a delayed cue feeds real stereo PCM from the right sample and stops cleanly while muted',()=>{
    const {s,left,first,call,ext,sink,source,output,go}=stage();
    const a=source(first,false),o=output(left,a),q=queue();
    call(left,'set_panStereo',.5);
    call(a,'Seek',.25,.125,.5);
    ext('SetSpeed',a,2);sink('SetWeight',o,.75);go('Play');go('Evaluate',0);
    q.pump(s,left);
    assert.equal(q.slices.length,0);
    go('Evaluate',.0625);q.pump(s,left);
    assert.equal(q.components[0].volume,.75);
    const stereo=(index,start,rate)=>{
        assert.equal(q.slices.length,index+1);
        const pcm=q.slices[index];
        for(let i=0;i<96;i++){
            const sample=((start+rate*i)%128)/256;
            assert.equal(pcm[2*i],sample/2);
            assert.equal(pcm[2*i+1],sample);
        }
    };
    stereo(0,12000,2);
    ext('SetTime',a,.5);ext('SetSpeed',a,1);go('Evaluate',0);
    q.pump(s,left);stereo(1,24000,1);
    call(left,'set_mute',true);go('Evaluate',.002);q.pump(s,left);
    assert.equal(q.components[0].volume,0);
    stereo(2,24096,1);
    go('Stop');q.pump(s,left);
    assert.equal(q.slices.length,3);
    assert.ok(q.components.every(c=>c.disposed));
});
