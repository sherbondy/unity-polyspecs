// Clip identity is shared. Time, native resources, callbacks and output
// bindings belong to a player, including each instance of a prefab.
function polyVideo(M,S){
    const players=new Set(),textures=new Map(),outputs=new Map(),surfaces=new Map(),clips=new Map();
    const metadata=['width','height','frameCount','frameRate','length','pixelAspectRatioNumerator','pixelAspectRatioDenominator'];
    const kind='Video.VideoPlayer';
    let serial=0,revision=0;
    function clip(key,raw){
        const c={$asset:true,$type:'Video.VideoClip',key,...raw,audio:raw.audio||[]};
        c.audioTrackCount=c.audio.length;
        clips.set(key,c);
        return c;
    }
    for(const key of Object.keys(S.doc.movies||{}))clip(key,S.doc.movies[key]);
    function defaults(){
        return {enabled:true,playOnAwake:true,source:0,clip:null,url:'',renderMode:2,aspectRatio:2,
            targetCamera:null,targetCameraAlpha:1,targetCamera3DLayout:0,targetTexture:null,targetMaterialRenderer:null,
            targetMaterialProperty:'',audioOutputMode:2,settings:[{}],timeUpdateMode:2,timeReference:0,
            externalReferenceTime:0,playbackSpeed:1,skipOnDrop:true,sendFrameReadyEvents:false,
            isLooping:false,waitForFirstFrame:true};
    }
    function trackSetting(raw){
        return {enabled:true,volume:1,mute:false,source:null,...raw};
    }
    function attach(n,data){
        const c=S.attach(n,kind);
        const list=n.videoPlayers||(n.videoPlayers=[]);
        list.push(c);
        n.video=n.components[kind]=list[0];
        c.$enabled=data.enabled!==false;
        players.add(c);
        return c;
    }
    function add(n){
        const c=attach(n,{});
        init(c,{});
        c.live=S.active(n);
        return c;
    }
    function describe(c,media){
        c.media=media;
        for(const key of metadata)c[key]=media?.[key]||0;
        c.audio=media?.audio||[];
        c.audioTrackCount=c.audio.length;
    }
    function resize(c,count){
        if(!Number.isInteger(count)||count<0||count>64)throw S.exception('Invalid controlled audio track count');
        while(c.settings.length<count)c.settings.push(trackSetting());
        c.settings.length=count;
        c.controlledAudioTrackCount=count;
    }
    function init(c,data){
        // Scene format before per-asset video stored the clip on a player.
        if(data.id&&!data.clip&&data.frameRate){
            const {id,name,width,height,length,frameRate,frameCount}=data;
            data={...data,clip:clips.get(id)||clip(id,{name,width,height,length,frameRate,frameCount})};
        }
        Object.assign(c,defaults(),data);
        c.settings=c.settings.map(trackSetting);
        resize(c,c.settings.length);
        c.channels=[];c.epoch=0;c.loaded=false;
        describe(c,c.source===0?c.clip:null);
        reset(c);
    }
    function hydrate(n,remap){
        const records=n.raw.videoPlayers||[n.raw.video];
        for(let i=0;i<records.length;i++)init(n.videoPlayers[i],S.decode(records[i],remap));
    }
    function snapshot(c){
        const raw=defaults();
        for(const k of Object.keys(raw))raw[k]=c[k];
        raw.enabled=c.$enabled;
        raw.clip=c.clip?{$movie:c.clip.key}:null;
        raw.targetTexture=c.targetTexture?{$texture:c.targetTexture.id}:null;
        for(const key of ['targetMaterialRenderer','targetCamera']){
            const item=c[key];
            raw[key]=item&&!item.$dead?{$id:item.$node.id,kind:item.$type}:null;
        }
        raw.settings=c.settings.map(setting=>{
            const a=setting.source;
            return {...setting,source:a&&!a.$dead?{$id:a.$node.id,$source:a.$node.speakers.indexOf(a)}:null};
        });
        return raw;
    }
    function releaseOutput(id){
        if(outputs.delete(id))revision++;
    }
    function unbind(c){
        if(c.link||c.renderer)revision++;
        if(c.link&&outputs.get(c.link)===c.id)outputs.delete(c.link);
        if(c.renderer){
            const attached=surfaces.get(c.renderer);
            if(attached&&attached.delete(c)&&!attached.size)surfaces.delete(c.renderer);
        }
        c.link=c.renderer=null;
    }
    function bind(c){
        unbind(c);
        if(!c.texture)return;
        revision++;
        if(c.renderMode===2&&c.targetTexture){
            c.link=c.targetTexture.id;
            outputs.set(c.link,c.id);
        }else if(c.renderMode===3){
            const dst=c.targetMaterialRenderer;
            const node=dst?(dst.$dead?null:dst.$node):c.$node;
            if(node&&!node.dead){
                c.renderer=node;
                let attached=surfaces.get(node);
                if(!attached)surfaces.set(node,attached=new Set());
                attached.add(c);
            }
        }
    }
    // Resolve at draw time. A video must never replace the texture on
    // the shared Material or a neighboring renderer using that material.
    function resolve(node,source,property='_MainTex',primary='_MainTex'){
        const group=surfaces.get(node);
        let value=S.doc.hasDisplay?source:outputs.get(source)||source;
        if(group){
            const standard=primary==='_MainTex'||primary==='_BaseMap';
            for(const c of group){
                const slot=c.targetMaterialProperty||primary;
                if(slot===property||(standard&&property===primary&&(slot==='_BaseMap'||slot==='_MainTex')))
                    value=c.id;
            }
        }
        return value;
    }
    function reset(c){
        c.isPrepared=c.isPlaying=c.isPaused=c.announced=c.loaded=c.nativeReady=false;
        c.time=c.clockTime=c.waited=0;c.frame=c.presented=-1;c.pending=null;
        c.starting=c.waitingStart=c.initialSeek=c.earlyStart=false;
        c.opening=false;c.failure=null;c.startDelay=null;
        c.texture=c.request=c.control=c.clean=c.saved=null;
    }
    function dropAudio(c){
        for(const active of c.channels)if(active)S.sounds.releaseMovie(active);
        c.channels.length=0;
    }
    function unload(ctrl){
        if(!ctrl)return;
        if(ctrl.status===VideoStatus.Playing||ctrl.status===VideoStatus.Paused)ctrl.stop();
        if(ctrl.status!==VideoStatus.Unloaded)ctrl.unload();
    }
    function release(c){
        ++c.epoch;
        if(c.request)S.requests.dispose(c.request);
        dropAudio(c);
        unbind(c);
        if(c.texture)textures.delete(c.id);
        if(c.clean)c.clean();
        else unload(c.control);
        reset(c);
        if(c.source!==0)describe(c,null);
    }
    function dispose(c){
        release(c);players.delete(c);
        const n=c.$node;
        const list=n.videoPlayers,index=list.indexOf(c);
        if(index!==-1)list.splice(index,1);
        n.video=list[0]||null;
        if(n.video)n.components[kind]=n.video;
        else delete n.components[kind];
        c.$dead=true;
    }
    function fail(c,message){
        release(c);
        S.broadcast(c.errorReceivedListeners,[c,message]);
        if(!c.errorReceivedListeners)S.adapter.log?.('VideoPlayer: '+message);
    }
    function speed(c){
        return c.playbackSpeed*(c.timeUpdateMode===1?Math.max(0,S.time.timeScale):1);
    }
    function audio(c,reset=false){
        if(!c.isPrepared)return;
        const enabled=!S.doc.movieMute&&(c.audioOutputMode===1||c.audioOutputMode===2);
        const playing=c.isPlaying&&speed(c)>0&&c.nativeReady&&c.pending==null;
        let gain=0;
        for(let i=0;i<Math.max(c.audio.length,c.channels.length);i++){
            const setting=c.settings[i],info=c.audio[i];
            const dst=c.audioOutputMode===1&&setting?.source;
            const active=enabled&&info&&setting?.enabled&&
                (c.audioOutputMode===2||dst?.sound?.enabled&&dst.$enabled&&!dst.$dead);
            let voice=c.channels[i];
            const node=dst?.$node||c.$node;
            if(voice&&(!active||voice.$node!==node)){
                S.sounds.releaseMovie(voice);
                c.channels[i]=voice=null;
            }
            if(!active)continue;
            const source=dst?.sound;
            if(!info.track){
                if(i===0&&c.media?.embeddedAudio)
                    gain=source?(S.sounds.pause(source)?0:S.sounds.level(source)):setting.mute?0:setting.volume;
                continue;
            }
            if(!voice)c.channels[i]=voice=S.sounds.movie(node,info.track,c.length);
            const z=voice.sound;
            if(source){
                for(const prop of ['volume','mute','panStereo','spatialBlend','minDistance','maxDistance','priority',
                                   'outputAudioMixerGroup','ignoreListenerPause','ignoreListenerVolume'])z[prop]=source[prop];
            }else{
                z.ignoreListenerPause=z.ignoreListenerVolume=true;
                z.volume=setting.volume;z.mute=setting.mute;
                z.panStereo=z.spatialBlend=0;z.outputAudioMixerGroup=null;
            }
            S.sounds.movieClock(voice,c.time,playing,speed(c),reset);
        }
        if(c.control&&c.control.volume!==gain)c.control.volume=M.clamp(gain,0,1);
    }
    function rate(c){return M.clamp(speed(c)||c.playbackSpeed||1,.1,4)}
    function loadNative(c){
        const ctrl=c.control;
        if(!ctrl)return;
        unload(ctrl);
        ctrl.volume=0;ctrl.mixToSnap=false;
        c.appliedRate=ctrl.playbackRate=rate(c);
        c.appliedLoop=!!c.isLooping;
        ctrl.load(c.appliedLoop);
        c.nativeReady=false;c.waited=0;
    }
    function open(c,bytes){
        const epoch=c.epoch;
        c.id='movie:'+ ++serial;
        if(!S.adapter.openMovie)return;
        c.opening=true;
        c.clean=S.adapter.openMovie(c.media.key,c.id,bytes,ctrl=>{
            if(c.epoch!==epoch)return;
            c.opening=false;
            c.control=ctrl;
            try{loadNative(c)}
            catch{c.failure='The video decoder could not prepare this stream'}
        },()=>{
            if(c.epoch===epoch)c.failure='The Lens host could not decode this movie';
        });
    }
    function prepare(c){
        if(c.loaded)return;
        c.loaded=true;c.waited=0;
        try{
            if(c.source===1){
                if(!c.url)c.failure='No video URL was assigned';
                else if(!S.requests)c.failure='No video server was configured';
                else c.request=S.requests.movie(c.url);
            }else if(!c.clip)c.failure='No VideoClip was assigned';
            else open(c,null);
        }catch{c.failure='Could not open video source'}
    }
    function received(c){
        const r=c.request;
        if(!r.isDone)return false;
        const bytes=r.downloadHandler?.bytes;
        const ok=r.result===1&&bytes?.length;
        S.requests.dispose(r);c.request=null;
        if(!ok){fail(c,'Video download failed'+(r.responseCode?' ('+r.responseCode+')':''));return false}
        const media=typeof polyMovieData==='function'?polyMovieData(bytes):null;
        if(!media){fail(c,'Expected a complete MP4 with a video track');return false}
        describe(c,media);
        c.waited=0;open(c,bytes);
        return true;
    }
    function sync(c){
        const ctrl=c.control;
        if(!ctrl||!c.nativeReady)return;
        if(Math.abs(c.appliedRate-rate(c))>1e-4||c.appliedLoop!==!!c.isLooping){
            // The provider reads rate only on load. Preserve a user seek
            // across the reload and don't send a second prepare callback.
            c.saved=c.time;
            loadNative(c);
            return;
        }
        if(c.isPlaying&&speed(c)>0){
            if(ctrl.status===VideoStatus.Paused)ctrl.resume();
            else if(ctrl.status===VideoStatus.Stopped)ctrl.play(c.isLooping?-1:1);
        }else if(ctrl.status===VideoStatus.Playing)ctrl.pause();
    }
    function play(c){
        prepare(c);
        if(c.isPlaying||c.waitingStart)return;
        c.waitingStart=!c.isPrepared&&!!c.waitForFirstFrame;
        c.earlyStart=!c.isPrepared&&!c.waitForFirstFrame;
        // Unity 6.7 sends an initial seek between prepare and the
        // first frame when starting a non-looping URL directly.
        c.initialSeek=!c.isPrepared&&c.source===1&&!c.isLooping&&!c.pending;
        c.isPlaying=!c.waitingStart;c.isPaused=false;
        if(c.time>=c.length&&c.length>0)seek(c,0);
        c.starting=true;c.announced=false;
        sync(c);
    }
    function enable(c,on){
        if(!!c.live===!!on)return;
        c.live=!!on;
        if(!on)release(c);
        else if(c.playOnAwake&&(c.source===1?c.url:c.clip)){
            play(c);
            if(!c.waitForFirstFrame&&!c.isPrepared)c.startDelay=0;
        }
    }
    function seek(c,value,frame=false){
        if(!Number.isFinite(value))return;
        prepare(c);
        c.initialSeek=false;c.pending={value,frame};c.waited=0;
    }
    function at(c,t){
        c.time=t;
        c.frame=M.clamp(Math.floor(t*c.frameRate+1e-6),0,c.frameCount-1);
    }
    function present(c){
        if(c.frame<0||c.presented===c.frame)return;
        const previous=c.presented;
        c.presented=c.frame;
        const epoch=c.epoch;
        if(previous>=0&&c.frame>previous+1)S.broadcast(c.frameDroppedListeners,[c]);
        if(c.epoch===epoch&&c.sendFrameReadyEvents)S.broadcast(c.frameReadyListeners,[c,c.frame]);
    }
    function ready(c){
        const ctrl=c.control;
        if(ctrl&&(!ctrl.isPlaybackReady||ctrl.status===VideoStatus.Preparing||ctrl.status===VideoStatus.Unloaded))return false;
        c.nativeReady=true;c.waited=0;
        if(!c.isPrepared){
            c.isPrepared=true;
            c.texture={$type:'Texture',id:c.id,width:c.width,height:c.height,name:c.media.name||'Video'};
            textures.set(c.id,c.texture);
            bind(c);
            const epoch=c.epoch;
            S.broadcast(c.prepareCompletedListeners,[c]);
            if(c.epoch!==epoch||!c.nativeReady)return false;
            if(c.initialSeek){
                c.initialSeek=false;
                S.broadcast(c.seekCompletedListeners,[c]);
                if(c.epoch!==epoch||!c.nativeReady)return false;
            }
            if(c.waitingStart){c.waitingStart=false;c.isPlaying=true}
        }
        sync(c);
        return c.nativeReady;
    }
    function tickPlayer(c){
        enable(c,c.$enabled&&S.active(c.$node));
        if(!c.live||!c.loaded)return;
        if(c.earlyStart){
            const epoch=c.epoch;
            c.earlyStart=c.starting=false;c.announced=true;
            S.broadcast(c.startedListeners,[c]);
            if(c.epoch!==epoch)return;
        }
        if(c.failure){fail(c,c.failure);return}
        const dt=S.time.unscaledDeltaTime;
        if(c.startDelay!=null&&c.isPlaying)c.startDelay+=dt*speed(c);
        if(c.request&&!received(c))return;
        if(c.opening||!c.nativeReady||c.pending||c.saved!=null){
            if((c.waited+=dt)>15){fail(c,'Video preparation or seek timed out');return}
        }
        if(c.opening||!c.nativeReady&&!ready(c))return;
        const ctrl=c.control,epoch=c.epoch;
        if(c.startDelay!=null){
            const delay=c.startDelay;
            c.startDelay=null;
            // A user seek from prepareCompleted has precedence over the
            // clock used for playOnAwake. Don't synthesize a seek event.
            if(!c.pending&&c.saved==null&&c.skipOnDrop&&delay>=1/c.frameRate)
                c.saved=c.isLooping?delay%c.length:delay;
        }
        if(c.pending||c.saved!=null){
            const op=c.pending;
            const t=op?(op.frame?op.value/c.frameRate:op.value):c.saved;
            const destination=M.clamp(t,0,Math.max(0,(c.frameCount-1)/c.frameRate));
            if(ctrl&&!ctrl.seek(destination))return;
            c.pending=c.saved=null;c.waited=0;
            // The seek completes before the new image is presented.
            // Stop, replace or seek again from inside the callback safely.
            if(op)S.broadcast(c.seekCompletedListeners,[c]);
            if(c.epoch!==epoch||c.pending)return;
            at(c,destination);c.clockTime=c.time;c.presented=-1;
            audio(c,true);
            if(c.epoch===epoch)present(c);
            return;
        }
        if(!c.isPlaying||speed(c)<=0){sync(c);audio(c);return}
        const finished=ctrl&&ctrl.status===VideoStatus.Stopped&&c.announced&&c.frame>=0;
        if(!finished)sync(c);
        if(!c.nativeReady){audio(c);return}
        if(c.starting){
            c.announced=true;c.starting=false;
            if(c.frame<0)at(c,0);
            S.broadcast(c.startedListeners,[c]);
            if(c.epoch!==epoch||!c.isPlaying||c.pending)return;
        }
        const advance=c.timeUpdateMode===1?S.time.deltaTime:dt;
        c.clockTime+=advance*c.playbackSpeed;
        let t=ctrl?ctrl.currentTime:c.time+advance*c.playbackSpeed;
        if(c.timeReference===2){
            const ref=M.clamp(c.externalReferenceTime,0,c.length);
            if(Math.abs(t-ref)>.1&&(!ctrl||ctrl.seek(ref))){
                t=c.clockTime=ref;
                S.broadcast(c.clockResyncOccurredListeners,[c,t]);
                if(c.epoch!==epoch)return;
            }
        }
        // In frame-preserving mode, drive the decoder back to the next
        // frame after a long host tick. Seeking a provider is best effort.
        const step=(c.frame+1)/c.frameRate;
        if(!c.skipOnDrop&&c.timeReference!==2&&step<c.length&&
            (t>=step+1/c.frameRate||finished||c.isLooping&&ctrl&&t+2/c.frameRate<c.time)){
            if(!ctrl||ctrl.seek(step)){
                if(ctrl&&ctrl.status===VideoStatus.Stopped)sync(c);
                c.clockTime=step;
                at(c,step);audio(c,true);present(c);return;
            }
        }
        const wrapped=c.isLooping&&ctrl&&t+2/c.frameRate<c.time;
        if(t>=c.length||wrapped||finished){
            if(c.isLooping){
                t%=c.length;c.clockTime=t;
                if(finished)sync(c);
            }else{
                t=c.length;c.isPlaying=false;c.announced=false;
            }
            at(c,t);
            S.broadcast(c.loopPointReachedListeners,[c]);
            if(c.epoch!==epoch)return;
        }else at(c,t);
        audio(c);
        present(c);
    }
    function tick(){
        for(const c of players)if(!c.$dead&&!c.$node.prefab)tickPlayer(c);
    }
    function select(c,field,value){
        const source=field==='source'?value:field==='clip'?0:1;
        if(source===c.source&&c[field]===value)return;
        release(c);
        c.source=source;c[field]=value;
        if(field==='clip')c.url='';
        describe(c,source===0?c.clip:null);
        if(source===0&&c.clip)resize(c,Math.min(64,c.audioTrackCount));
    }
    function setting(c,i){
        if(!Number.isInteger(i)||!c.settings[i])throw S.exception('Audio track index outside controlled tracks');
        return c.settings[i];
    }
    // Return the fraction of the viewport covered by the movie and the
    // centered UV span to sample. Crop out-of-frame pixels, never stretch
    // unless requested. Non-square source pixels affect display width.
    function layout(c,width,height,camera=true){
        const w=c.width*(c.pixelAspectRatioNumerator||1)/(c.pixelAspectRatioDenominator||1);
        const x=w/width/(camera&&c.targetCamera3DLayout===1?2:1);
        const y=c.height/height/(camera&&c.targetCamera3DLayout===2?2:1);
        if(c.aspectRatio===5)return [1,1,1,1];
        const scale=c.aspectRatio===0?1:c.aspectRatio===1?1/y:c.aspectRatio===2?1/x:
            c.aspectRatio===3?1/Math.max(x,y):1/Math.min(x,y);
        return [Math.min(1,x*scale),Math.min(1,y*scale),Math.min(1,1/(x*scale)),Math.min(1,1/(y*scale))];
    }
    // Game View and offscreen targets have one color image. Select
    // the right region for an explicit right-only camera, left otherwise.
    function eye(c,right){
        if(c.targetCamera3DLayout===1)return [right? .75:.25,.5,.5,1];
        if(c.targetCamera3DLayout===2)return [.5,right? .25:.75,1,.5];
        return [.5,.5,1,1];
    }
    function call(type,name,x,args){
        const [a,b]=args;
        switch(name){
            case 'Prepare':return prepare(x);
            case 'Play':return play(x);
            case 'Pause':
                x.isPaused=x.isPlaying||x.isPaused||x.waitingStart;
                x.isPlaying=x.waitingStart=x.initialSeek=x.earlyStart=x.starting=false;
                x.startDelay=null;
                sync(x);return audio(x);
            case 'Stop':return release(x);
            case 'StepForward':return seek(x,x.frame+1,true);
            case 'get_canSetTime':case 'get_canStep':case 'get_canSetSkipOnDrop':
            case 'get_canSetDirectAudioVolume':return +x.loaded;
            case 'get_canSetPlaybackSpeed':case 'get_canSetTimeUpdateMode':return 1;
            // Unity 6.7 keeps this deprecated property read-only even
            // after Prepare. Only timeUpdateMode selects the active clock.
            case 'get_canSetTimeSource':return 0;
            case 'get_timeSource':return 1;
            case 'set_timeSource':return;
            case 'set_time':return seek(x,a);
            case 'set_frame':return seek(x,Number(a),true);
            case 'set_playbackSpeed':x.playbackSpeed=M.clamp(a,0,4);return sync(x);
            case 'set_source':case 'set_url':case 'set_clip':return select(x,name.slice(4),a);
            case 'set_targetCameraAlpha':x.targetCameraAlpha=M.clamp(a,0,1);return;
            case 'get_controlledAudioTrackMaxCount':return 64;
            case 'set_controlledAudioTrackCount':resize(x,a);return audio(x);
            case 'GetAudioChannelCount':return x.audio[a]?.channels||0;
            case 'GetAudioSampleRate':return x.audio[a]?.rate||0;
            case 'GetAudioLanguage':case 'GetAudioLanguageCode':return x.audio[a]?.language||'';
            case 'GetDirectAudioVolume':return setting(x,a).volume;
            case 'SetDirectAudioVolume':setting(x,a).volume=M.clamp(b,0,1);return audio(x);
            case 'GetDirectAudioMute':return +setting(x,a).mute;
            case 'SetDirectAudioMute':setting(x,a).mute=!!b;return audio(x);
            case 'IsAudioTrackEnabled':return +setting(x,a).enabled;
            case 'EnableAudioTrack':setting(x,a).enabled=!!b;return audio(x);
            case 'GetTargetAudioSource':return setting(x,a).source;
            case 'SetTargetAudioSource':setting(x,a).source=b;return audio(x);
        }
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_')){
            x[name.slice(4)]=a;
            if(name.startsWith('set_target')||name==='set_renderMode')bind(x);
            if(name==='set_audioOutputMode')audio(x);
            return;
        }
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const remove=name.startsWith('remove_'),key=name.slice(remove?7:4)+'Listeners';
            x[key]=S.combine(x[key],a,remove);return;
        }
        throw Error(type+'.'+name);
    }
    function close(){for(const c of players)release(c)}
    return {attach,hydrate,add,snapshot,dispose,enable,tick,call,close,textures,outputs,surfaces,clips,players,layout,eye,resolve,releaseOutput,get revision(){return revision}};
}
