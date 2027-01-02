// Logical clip time uses the original imported sample rate, independent of
// mono downsampling or a deliberate silent export. The host receives one
// independently controlled channel for each active playback.
function polySounds(M,S,mixers){
    const {clamp}=M,config=S.doc.voices,active=new Set(),listener={volume:1,pause:false};
    const clips=config.clips.map((item,id)=>({$asset:true,$type:'AudioClip',...item,id,loadState:2}));
    const groups=config.groups.map((item,id)=>{
        const audioMixer=mixers[item.mixer];
        const group={$asset:true,$type:'Audio.AudioMixerGroup',...item,audioMixer,id};
        (audioMixer.groups||(audioMixer.groups=[])).push(group);
        return group;
    });
    const space=config.environment?polyAcoustics(M,S,mixers,groups):null;
    const filters=config.filters?polyAudioFilters(M,S,config.filters,space):null;
    const channels=space?clamp(config.realVoices||32,1,32):32;
    const maxVoices=space?clamp(config.virtualVoices||512,channels,512):channels;
    const memory=config.sampleData?polyClipData(S,config):null;
    const microphone=config.microphone?polyMicrophone(S,memory,config.microphone):null;
    const analysis=config.analysis?polyAudioAnalysis(S):null;
    let now=0,voiceCount=0,warned=false;
    const defaults={playOnAwake:true,volume:1,mute:false,pitch:1,loop:false,minDistance:1,maxDistance:500,
        spatialBlend:0,dopplerLevel:1,velocityUpdateMode:0,spread:0,rolloffMode:0,spatialize:false,
        spatializePostEffects:false,bypassEffects:false,bypassListenerEffects:false,bypassReverbZones:false,
        reverbZoneMix:1,panStereo:0,priority:128,ignoreListenerPause:false,ignoreListenerVolume:false};
    function attach(n,raw={}){
        const speakers=n.speakers||(n.speakers=[]);
        const c=S.attach(n,'AudioSource');
        speakers.push(c);
        n.components.AudioSource=speakers[0];
        c.$enabled=raw.enabled!==false;
        c.sound={...defaults,clip:S.decode(raw.clip)||null,outputAudioMixerGroup:S.decode(raw.outputAudioMixerGroup)||null,
            voices:[],main:null,sample:0,playing:false,enabled:false};
        // Velocity mode belongs to the runtime voice. Fresh components and
        // clones select it on the first audio update after playback starts.
        for(const k of Object.keys(defaults))if(k!=='velocityUpdateMode'&&raw[k]!==undefined)c.sound[k]=raw[k];
        if(space)space.load(c.sound,raw);
        if(raw.generator)c.sound.generator=raw.generator.$asset===true?raw.generator:S.decode(raw.generator);
        n.sound=speakers[0].sound;
        return c;
    }
    // A decoded video track participates in the same mixer, voice budget
    // and native queue as a clip. It must not appear in GetComponents.
    function movie(n,track,length){
        const c={$node:n,$enabled:true};
        const clip={$type:'AudioClip',track,frequency:48000,samples:Math.round(length*48000),length,channels:2};
        c.sound={...defaults,enabled:true,playOnAwake:false,clip,voices:[],main:null,sample:0,playing:false};
        (n.movieVoices||(n.movieVoices=[])).push(c);
        return c;
    }
    function movieClock(c,time,running,pitch,reset){
        const z=c.sound;
        z.pitch=pitch;
        if(!running){
            if(z.main&&!z.main.paused){z.main.paused=true;sync(c)}
            return;
        }
        const sample=Math.max(0,Math.floor(time*z.clip.frequency));
        if(sample>=z.clip.samples)return;
        if(!z.main){z.sample=sample;play(c,z.clip);return}
        if(z.main.paused){z.main.paused=false;sync(c)}
        if(reset||Math.abs(z.main.position-sample)>.08*z.clip.frequency)seek(z,sample);
    }
    function releaseMovie(c){
        stop(c);c.$dead=true;
        const n=c.$node,list=n.movieVoices,i=list?.indexOf(c);
        if(i>=0)list.splice(i,1);
        if(!list?.length)n.movieVoices=null;
    }
    function snapshot(n){
        return n.speakers.map(c=>{
            const z=c.sound,raw={enabled:c.$enabled};
            for(const k of Object.keys(defaults))if(k!=='velocityUpdateMode')raw[k]=z[k];
            if(space)space.capture(raw,z);
            if(z.generator)raw.generator=z.generator;
            if(z.clip)raw.clip=z.clip.$downloaded||z.clip.$runtime?z.clip:{$sound:z.clip.id};
            if(z.outputAudioMixerGroup)raw.outputAudioMixerGroup={$group:z.outputAudioMixerGroup.id};
            return raw;
        });
    }
    function pause(z){return listener.pause&&!z.ignoreListenerPause}
    function sync(c){
        const z=c.sound;
        z.playing=z.voices.some(v=>!v.paused);
        if(!z.voices.length)active.delete(c);
        else active.add(c);
    }
    function end(c,v,natural=false){
        const z=c.sound;
        if(v===z.main){z.main=null;z.sample=0}
        const i=z.voices.indexOf(v);
        if(i<0)return;
        z.voices.splice(i,1);voiceCount--;
        if(v.route)v.route.retire();
        if(v.release)v.release(natural);
        if(v.clip.generator)S.generators.destroy(v.clip.generator);
        if(S.adapter.audio&&v.started&&v.clip.track)S.adapter.audio(c.$node,v.clip.track,false,v.gain);
        sync(c);
    }
    function stop(c){
        const z=c.sound;
        while(z.voices.length)end(c,z.voices[z.voices.length-1]);
        z.sample=0;
    }
    function enable(c,on){
        const z=c.sound;
        on=!!(on&&c.$enabled);
        if(z.enabled===on)return;
        z.enabled=on;
        if(!on)stop(c);
        else if(z.playOnAwake&&(z.clip||z.generator||filters?.generator(c))&&!z.main)play(c,z.clip);
    }
    function detach(c){
        const n=c.$node;
        stop(c);
        c.$dead=true;
        n.speakers.splice(n.speakers.indexOf(c),1);
        if(n.speakers.length){
            n.components.AudioSource=n.speakers[0];n.sound=n.speakers[0].sound;
        }else{
            delete n.components.AudioSource;delete n.sound;
        }
    }
    function admit(c){
        if(voiceCount<maxVoices)return true;
        // Lower numeric priorities win. Within the same priority, retire
        // the oldest transient sound first. Never grow a native pool forever.
        let src,candidate;
        for(const other of active)for(const v of other.sound.voices){
            if(!src||other.sound.priority>src.sound.priority||
                other.sound.priority===src.sound.priority&&(v.shot&&!candidate.shot||
                v.shot===candidate.shot&&v.at<candidate.at)){src=other;candidate=v}
        }
        if(!warned){
            warned=true;
            S.adapter.log?.('PolySpecs: audio voice limit reached. Reusing lower priority channels.');
        }
        if(!src||src.sound.priority<c.sound.priority)return false;
        end(src,candidate);
        if(src.sound.temporary&&!src.sound.voices.length)S.dispose(src.$node);
        return true;
    }
    function start(c,v){
        if(v.started||v.paused||pause(c.sound))return;
        v.started=true;
        if(S.adapter.audio&&v.clip.track)S.adapter.audio(c.$node,v.clip.track,true,v.gain);
    }
    function play(c,clip,shot=false,gain=1,delay=0,route=null){
        const z=c.sound,generated=!shot&&z.generator;
        if(!clip&&!shot&&!generated&&filters?.generator(c))clip=filters.silence();
        if(!c.$enabled||!S.active(c.$node)||!generated&&(!clip||clip.$dead||clip.$type!=='AudioClip'||!(clip.samples>0)||!(clip.frequency>0)))return false;
        if(!shot&&z.main)end(c,z.main);
        if(!admit(c))return false;
        // Layout-only previews intentionally never execute player IL, so
        // play-on-awake cannot construct the generator's control processor.
        if(generated&&S.adapter.layoutOnly)return;
        if(generated)clip=S.generators.open(generated,z.loop);
        if(clip.loadState===0)clip.loadState=2;
        const v={clip,shot,gain:Math.max(0,gain),at:now+Math.max(0,delay),wait:Math.max(0,delay),
            duration:null,started:false,paused:false,position:shot?0:z.sample,revision:0};
        if(route){v.route=route;v.loop=route.loop;v.position=route.position}
        if(!shot)z.main=v;
        z.voices.push(v);voiceCount++;
        if(!v.wait)start(c,v);
        sync(c);
        return route?v:true;
    }
    function point(clip,p,gain){
        if(!clip)return;
        const n=S.makeNode({name:'One shot audio',p:M.ar(p)});
        S.activate(n);
        const c=attach(n,{playOnAwake:false,spatialBlend:1,volume:clamp(gain??1)});
        c.sound.temporary=true;
        enable(c,true);
        if(!play(c,clip))S.dispose(n);
    }
    let allocated=false;
    // A script can schedule another burst after the audio clock has
    // advanced, even between two draws in a single Update. Rank the
    // complete set before binding the first speaker for each display.
    function allocate(){
        if(!space||voiceCount<=channels&&!allocated)return;
        if(voiceCount<=channels){
            for(const c of active)for(const v of c.sound.voices)if(v.virtual){
                v.virtual=false;v.revision++;
            }
            allocated=false;return;
        }
        // Virtual voices retain their sample cursor. Only audible channels
        // reserve a decoder and Lens speaker. Prefer the most audible voice
        // within the same priority band, preserving stable order on ties.
        const candidates=[];
        for(const c of active){
            const z=c.sound,gain=level(z);
            for(const v of z.voices)if(v.started&&!v.paused&&!pause(z))
                candidates.push({v,priority:z.priority,weight:v.gain*(v.route?level(z,v.output):gain)});
        }
        candidates.sort((a,b)=>a.priority-b.priority||b.weight-a.weight);
        const picked=new Set(candidates.slice(0,channels).map(row=>row.v));
        for(const c of active)for(const v of c.sound.voices){
            const virtual=!!(v.started&&!picked.has(v));
            if(virtual&&!v.virtual)v.release?.(false);
            if(!virtual&&v.virtual)v.revision++;
            v.virtual=virtual;
        }
        allocated=true;
    }
    function tick(dt,defer=false){
        microphone?.tick();
        if(space)space.step(dt);
        S.generators?.tick();
        if(!listener.pause)now+=dt;
        for(const c of active){
            const z=c.sound;
            if(!S.active(c.$node)||!c.$enabled){stop(c);continue}
            if(pause(z))continue;
            if(z.velocityUpdateMode===0&&z.voices.some(v=>v.started&&!v.paused))
                z.velocityUpdateMode=c.$node.components.Rigidbody?1:2;
            const pitch=space?space.sample(c,dt).pitch:z.pitch;
            for(let i=z.voices.length-1;i>=0;--i){
                const v=z.voices[i];
                if(v.paused)continue;
                if(v.duration!=null&&(v.duration-=dt)<=1e-9){end(c,v);continue}
                let elapsed=dt;
                if(v.wait>0){
                    elapsed-=v.wait;v.wait=Math.max(0,-elapsed);
                    if(v.wait>1e-9)continue;
                    elapsed=Math.max(0,elapsed);
                }
                start(c,v);
                const length=v.clip.samples;
                const rate=v.route?(space?space.sample(c,dt,v).pitch:pitch*v.rate):pitch;
                v.position+=elapsed*v.clip.frequency*rate;
                if(v.position>=length-1e-7||v.position<0){
                    if(v.route?v.loop:!v.shot&&(z.loop||v.clip.$silence)){
                        v.position=(v.position%length+length)%length;
                        if(length-v.position<1e-7)v.position=0;
                    }else{end(c,v,true);continue}
                }
                if(v===z.main)z.sample=Math.trunc(v.position+1e-7);
            }
            if(z.temporary&&!z.voices.length)S.dispose(c.$node);
        }
        if(!defer)allocate();
    }
    function level(z,output=z.output){
        if(z.mute)return 0;
        let value=z.volume*(z.ignoreListenerVolume?1:listener.volume);
        const group=z.outputAudioMixerGroup;
        if(space)return value*(output?.gain??1)*space.route(group);
        if(group)for(const param of group.route)value*=Math.pow(10,group.audioMixer.values[param]/20);
        return value;
    }
    function seek(z,value){
        if(!z.clip||!Number.isFinite(value))return;
        z.sample=clamp(Math.trunc(value),0,Math.max(0,z.clip.samples-1));
        if(z.main){z.main.position=z.sample;z.main.revision++}
    }
    function call(type,name,x,args){
        const [a,b,d]=args,k=name.slice(4);
        if(type==='AudioClip'){
            if(name==='Create'||name==='GetData'||name==='SetData')return memory.call(x,name,args);
            if(name==='get_isReadyToPlay')return +(x.loadState===2);
            if(name==='LoadAudioData'){x.loadState=2;return 1}
            if(name==='UnloadAudioData'){
                if(!x.$runtime&&!x.$downloaded){
                    for(const source of active){
                        for(const v of source.sound.voices.slice())if(v.clip===x)end(source,v);
                    }
                    x.samplesData=null;x.loadState=0;
                    S.adapter.unloadClip?.(x.track);
                }
                return 1;
            }
            return typeof x[k]==='boolean'?+x[k]:x[k];
        }
        if(type==='AudioSettings'){
            if(name==='GetConfiguration')return {$type:'AudioConfiguration',$struct:true,
                speakerMode:config.mode||2,sampleRate:config.sampleRate,dspBufferSize:config.frames||1024,
                numRealVoices:config.realVoices||32,numVirtualVoices:config.virtualVoices||512};
            if(name==='GetDSPBufferSize'){S.write(a,config.frames||1024);S.write(b,config.buffers||4);return}
            if(k==='driverCapabilities'||k==='speakerMode')return config.mode||2;
            return k==='dspTime'?now:config.sampleRate;
        }
        if(type==='Audio.AudioMixerGroup')return x.audioMixer;
        if(type==='Audio.AudioMixer')return (x.groups||[]).filter(g=>g.path.includes(a));
        if(name==='GetOutputData'||name==='GetSpectrumData')
            return analysis.read(type==='AudioListener'?null:x,name==='GetSpectrumData',args);
        if(type==='AudioListener'){
            if(k==='velocityUpdateMode'){
                if(name==='get_velocityUpdateMode')return x.velocityUpdateMode;
                x.velocityUpdateMode=a;return;
            }
            if(name.startsWith('get_'))return k==='pause'?+listener.pause:listener.volume;
            listener[k]=k==='pause'?!!a:clamp(a);return;
        }
        if(name==='PlayClipAtPoint')return point(a,b,d);
        const z=x.sound;
        switch(name){
            case 'Play':play(x,z.clip,false,1,(a==null?0:typeof a==='number'&&a>=0?a:S.i64.value(a,true))/44100);return;
            case 'PlayDelayed':play(x,z.clip,false,1,a);return;
            case 'PlayScheduled':play(x,z.clip,false,1,a-now);return;
            case 'SetScheduledStartTime':
                if(z.main&&!z.main.started)z.main.wait=Math.max(0,a-now);
                return;
            case 'SetScheduledEndTime':
                if(z.main)z.main.duration=Math.max(0,a-now);
                return;
            case 'PlayOneShot':play(x,a,true,b??1);return;
            case 'Stop':return stop(x);
            case 'Pause':case 'UnPause':
                for(const v of z.voices)v.paused=name==='Pause';
                sync(x);return;
            case 'get_isPlaying':return +z.playing;
            case 'get_timeSamples':return z.sample;
            case 'set_timeSamples':return seek(z,a);
            // A stopped source can store a seek position, but Unity only
            // exposes seconds while that voice is live (including scheduled play).
            case 'get_time':return z.main&&z.clip?Math.fround(z.sample/z.clip.frequency):0;
            case 'set_time':return seek(z,Math.fround(Math.fround(a)*(z.clip?.frequency||0)));
            case 'get_generatorInstance':return S.generators.handle(z.main?.clip?.generator);
            case 'get_generator':return z.generator??null;
            case 'set_generator':
                if(z.generator===a)return;
                if(z.main)end(x,z.main);
                z.clip=null;z.generator=a;z.sample=0;return;
            case 'get_resource':return z.generator||z.clip;
            case 'set_resource':case 'set_clip':
                if(name==='set_resource'&&a&&S.doc.types.$generators?.[a.$type])return call(type,'set_generator',x,args);
                if(a&&a.$type!=='AudioClip')throw S.exception('Unsupported audio resource');
                if(!z.generator&&a===z.clip)return;
                z.generator=null;
                if(z.main)end(x,z.main);
                z.clip=a;z.sample=0;return;
            case 'set_pitch':z.pitch=a;return;
            case 'get_isVirtual':allocate();return +(z.voices.length>0&&z.voices.every(v=>v.virtual));
            case 'SetCustomCurve':return space.assign(z,a,b);
            case 'GetCustomCurve':return space.custom(z,a);
            case 'set_dopplerLevel':z.dopplerLevel=clamp(a,0,5);return;
            case 'set_spread':case 'set_reverbZoneMix':return space.reset(z,k,a);
            case 'GetSpatializerFloat':case 'GetAmbisonicDecoderFloat':
                S.write(b,0);return 0;
            case 'SetSpatializerFloat':case 'SetAmbisonicDecoderFloat':return 0;
            case 'set_panStereo':z.panStereo=clamp(a,-1,1);return;
            case 'set_priority':z.priority=clamp(Math.trunc(a),0,256);return;
            case 'set_minDistance':z.minDistance=clamp(a,0,z.maxDistance);return;
            case 'set_maxDistance':z.maxDistance=Math.max(z.minDistance,a);return;
            case 'set_spatialBlend':
                if(space)return space.reset(z,k,a);
                z.spatialBlend=clamp(a);return;
            case 'set_volume':z.volume=clamp(a);return;
        }
        if(name.startsWith('get_'))return typeof z[k]==='boolean'?+z[k]:z[k];
        if(name.startsWith('set_')){z[k]=typeof z[k]==='boolean'?!!a:a;return}
        throw S.exception('Unsupported AudioSource call '+name);
    }
    function releaseClip(clip){
        microphone?.stop(clip);
        for(const c of Array.from(active)){
            for(const voice of c.sound.voices.slice())if(voice.clip===clip)end(c,voice);
            if(c.sound.clip===clip)c.sound.clip=null;
        }
        clip.$media=clip.samplesData=clip.reader=clip.setPosition=clip.copyFrames=clip.owner=null;
        clip.asset=null;clip.$dead=true;
    }
    function unload(clip){
        const id=clip.id;
        releaseClip(clip);S.adapter.unloadClip?.(clip.track);
        clips[id]={$asset:true,$type:'AudioClip',...config.clips[id],id,loadState:2};
    }
    function trim(){
        const busy=new Set();
        for(const source of active)for(const voice of source.sound.voices)busy.add(voice.clip);
        for(const clip of clips){
            if(!clip||clip.$runtime||clip.$downloaded||clip.edited||busy.has(clip))continue;
            if(clip.raw)clip.samplesData=null;
            if(clip.track)S.adapter.unloadClip?.(clip.track);
        }
    }
    function close(){microphone?.close();for(const c of active)stop(c);S.generators?.close()}
    return {play,end,close,memory,microphone,analysis,space,filters,allocate,unload,trim,movie,movieClock,releaseMovie,playing:()=>Array.from(active).some(c=>c.sound.playing&&!pause(c.sound)),clips,groups,attach,snapshot,enable,detach,stop,pause,level,call,tick,releaseClip};
}

// Output reuse never changes the host-independent voice clock or source
// lifetime. Silent builds need no track or playback device.
function polySpeaker(obj,effect){
    const audio=obj.createComponent('Component.AudioComponent');
    if(!audio)throw Error('Audio output unavailable');
    try{
        if(effect&&typeof Audio!=='undefined'&&Audio.PlaybackMode?.LowLatency!==undefined&&
           audio.playbackMode!==undefined)audio.playbackMode=Audio.PlaybackMode.LowLatency;
        return audio;
    }catch(error){
        audio.destroy();
        throw error;
    }
}
function polyLensSounds(entry,node,state,tracks,visible){
    const manager=state.sounds;
    const channels=entry.channels||(entry.channels=new Map());
    for(const [voice,slot] of channels){
        if(visible&&!voice.virtual&&!slot.source.$dead&&slot.source.sound.voices.includes(voice))continue;
        voice.release();
    }
    if(!visible)return;
    const sources=node.movieVoices?(node.speakers?node.speakers.concat(node.movieVoices):node.movieVoices):node.speakers;
    for(const source of sources){
        const sound=source.sound;
        if(!sound.voices.length){
            if(state.doc.voices?.primeEffect&&!manager.primed&&!state.adapter.layoutOnly&&state.time.frameCount<=1&&
               sound.enabled&&!sound.clip&&!sound.playOnAwake&&!sound.temporary&&!sound.mute){
                manager.primed=true;
                tracks.$stream?.driver?.prime?.(entry.obj,polySpeaker);
            }
            continue;
        }
        const level=manager.level(sound);
        for(const voice of sound.voices){
            const memory=manager.memory?.track(voice.clip);
            const track=memory||(voice.clip.$downloaded?voice.clip.asset:tracks[voice.clip.track]);
            if(!voice.started||voice.virtual||!track)continue;
            const stream=(memory||track.encoded)&&tracks.$stream?.driver;
            if((memory||track.encoded)&&!stream)continue;
            const paused=voice.paused||manager.pause(sound);
            let slot=channels.get(voice);
            if(!slot){
                if(paused)continue;
                const queued=stream&&stream.acquire(track,voice.shot?entry.obj:null);
                if(stream&&!queued)continue;
                try{
                    slot={source,stream:queued,audio:queued?.speaker||polySpeaker(entry.obj,voice.shot)};
                    if(queued?.speaker)slot.paused=false;
                }catch(error){
                    if(queued)stream.release(queued);
                    throw error;
                }
                channels.set(voice,slot);
                voice.release=natural=>{
                    channels.delete(voice);
                    voice.release=null;
                    try{
                        const retained=natural&&voice.shot&&slot.stream&&!sound.temporary&&!slot.paused&&slot.stream.queued&&
                            stream.park(slot.stream,entry.obj,slot.audio,!!state.doc.voices?.primeEffect);
                        if(!retained&&(typeof isNull!=='function'||!isNull(slot.audio))){
                            try{slot.audio.stop(false)}finally{slot.audio.destroy()}
                        }
                    }finally{
                        if(slot.stream)stream.release(slot.stream);
                    }
                };
            }
            const a=slot.audio;
            const output=voice.output||sound.output;
            const volume=Math.max(0,Math.min(1,voice.gain*(voice.output?manager.level(sound,output):level)));
            if(slot.volume!==volume)a.volume=slot.volume=volume;
            const spatial=output?output.positioned:sound.spatialBlend>=.5;
            if(slot.spatial!==spatial||spatial&&(slot.min!==sound.minDistance||slot.max!==sound.maxDistance)){
                const sa=a.spatialAudio;
                sa.enabled=slot.spatial=spatial;
                if(spatial){
                    slot.min=sound.minDistance;slot.max=sound.maxDistance;
                    sa.positionEffect.enabled=true;
                    // The authored attenuation has already been included in volume.
                    sa.distanceEffect.enabled=!output;
                    sa.distanceEffect.minDistance=Math.max(.01,slot.min)*state.doc.scale;
                    sa.distanceEffect.maxDistance=Math.max(.01,slot.min,slot.max)*state.doc.scale;
                }
            }
            const loop=voice.route?voice.loop:!voice.shot&&(sound.loop||!!voice.clip.$silence);
            if(stream){
                const frames=stream.pump(slot.stream,slot,voice,output||sound,loop,paused,manager.filters);
                if(frames)manager.analysis?.add(source,slot.stream,frames,volume);
                continue;
            }
            const restart=slot.loop!==loop;
            if(restart){
                if(slot.loop!==undefined)a.stop(false);
                a.audioTrack=track;
                a.play(loop?-1:1);
                slot.loop=loop;slot.paused=false;
            }
            if(restart||voice.revision!==slot.revision){
                const cursor=voice.position/voice.clip.frequency;
                if(!restart||cursor>0)a.position=cursor;
                slot.revision=voice.revision;
            }
            if(paused!==slot.paused){
                if(paused)a.pause();else a.resume();
                slot.paused=paused;
            }
        }
    }
}
