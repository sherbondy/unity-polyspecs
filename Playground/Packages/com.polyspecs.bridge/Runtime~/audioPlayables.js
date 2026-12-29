// An AudioSource can receive voices from several graph outputs alongside
// its own clip and one-shots. Each path owns only the channels it starts.
function polyAudioPlayables(M,S,G){
    const clip='Audio.AudioClipPlayable',mixer='Audio.AudioMixerPlayable',output='Audio.AudioPlayableOutput',
        binding='Audio.AudioPlayableBinding',asset='Timeline.AudioPlayableAsset';
    const handles=t=>t===clip||t===mixer||t===output||t===binding;
    const length=c=>c?.frequency>0?c.samples/c.frequency:Number.MAX_VALUE;
    function channel(g,c,loop){
        const n=G.node(g,clip);
        n.clip=c||null;n.loop=!!loop;n.duration=c?(c.length??length(c)):Number.MAX_VALUE;
        n.startDelay=n.pauseDelay=0;n.channels=new Set();
        return n;
    }
    function release(owner){
        if(!owner?.channels)return;
        for(const r of owner.channels.values())if(r.voice)S.sounds.end(r.target,r.voice);
    }
    function stop(g){
        for(const o of g.outputs)release(o);
    }
    // Both delays are in clip seconds. An explicit seek holds for one
    // evaluation, even when the graph is advanced manually with a delta.
    function schedule(n,start,delay,duration=0){
        G.finite(start);G.finite(delay);G.finite(duration);
        n.startDelay=Math.max(0,delay);
        n.pauseDelay=duration>0?n.startDelay+duration:0;
        n.duration=duration>0?start+duration:Number.MAX_VALUE;
        G.seek(n,start);
        n.state=1;
        n.restart=true;
    }
    function advance(n,delta){
        let move=delta;
        n.previous=n.time;
        if(n.pauseDelay>0){
            move=Math.min(move,n.pauseDelay);
            n.pauseDelay=Math.max(0,n.pauseDelay-move);
            if(!n.pauseDelay)n.state=0;
        }
        if(n.startDelay>0){
            const waiting=Math.min(move,n.startDelay);
            n.startDelay-=waiting;move-=waiting;
        }
        n.time+=move;
        if(n.time>n.duration){n.time=n.duration;n.done=true}
    }
    function bound(name,source){
        return {$type:'Playables.PlayableBinding',$struct:true,streamName:name,sourceObject:source,outputTargetType:'AudioSource'};
    }
    function call(t,name,x,args){
        const [a,b,c]=args;
        if(name==='Create'){
            if(t===binding)return bound(a,b);
            const g=G.graphOf(a);
            if(t===clip)return G.handle(t,channel(g,b,c));
            if(t===mixer){
                const n=G.node(g,t,b);
                n.normalize=!!c;
                return G.handle(t,n);
            }
        }
        if(t===output){
            if(name==='GetEvaluateOnSeek')return G.destination(x).scrub!==false;
            if(name==='SetEvaluateOnSeek'){G.destination(x).scrub=!!a;return}
        }
        if(t===clip){
            const n=G.playable(x);
            switch(name){
                case 'GetClip':return n.clip;
                case 'SetClip':
                    if(n.clip!==a){release(n);n.clip=a||null}
                    return;
                case 'GetLooped':return n.loop;
                case 'SetLooped':n.loop=!!a;return;
                case 'IsChannelPlaying':{
                    for(const r of n.channels)if(r.voice.started&&!r.voice.paused&&!r.voice.virtual&&
                        !S.sounds.pause(r.target.sound))return true;
                    return false;
                }
                case 'GetStartDelay':return n.startDelay;
                case 'GetPauseDelay':return n.pauseDelay;
                case 'Seek':return schedule(n,a,b,c);
            }
        }
        G.fail('unknown audio playable method '+name);
    }
    function evaluate(o,manual){
        const target=o.target,speaker=target?.sound;
        if(!o.source?.valid||!speaker||target.$dead||!target.$enabled||!S.active(target.$node)||
            !o.g.valid||manual&&o.scrub===false){release(o);return}
        const channels=o.channels||(o.channels=new Map());
        const stamp=o.g.frame;
        const paths=new Map();
        // Traverse only connected inputs of this output. A shared subgraph
        // accumulates weights before it reaches the decoder.
        const ordered=[],seen=new Set();
        function order(n){
            if(!n.valid||seen.has(n)||n.state!==1)return;
            seen.add(n);
            for(let i=0;i<n.inputs.length;i++)if(n.inputs[i]&&(!n.traversal||i===o.port))
                order(n.inputs[i].src);
            ordered.push(n);
        }
        order(o.source);
        paths.set(o.source,o.weight);
        for(let j=ordered.length-1;j>=0;j--){
            const n=ordered[j],gain=paths.get(n)||0;
            if(n.type===clip){
                if(gain>0&&n.startDelay<=0&&n.clip?.samples>0&&!n.clip.$dead)emit(n,gain);
                continue;
            }
            let scale=gain;
            if(n.normalize){
                let sum=0;
                for(let i=0;i<n.inputs.length;i++)if(n.inputs[i])sum+=Math.max(0,n.weights[i]);
                if(sum>1)scale/=sum;
            }
            for(let i=0;i<n.inputs.length;i++){
                const e=n.inputs[i];
                if(e&&(!n.traversal||i===o.port))paths.set(e.src,(paths.get(e.src)||0)+Math.max(0,n.weights[i])*scale);
            }
        }
        for(const r of channels.values())if(r.stamp!==stamp)S.sounds.end(r.target,r.voice);
        function emit(n,gain){
            const rate=n.frame?.effectiveSpeed??1;
            if(!rate||!Number.isFinite(gain))return;
            const c=n.clip,count=c.samples,seconds=n.time;
            let position=seconds*c.frequency;
            if(n.loop)position=(position%count+count)%count;
            if(position<0||position>=count-1e-7)return;
            const volume=gain*(n.level??1);
            let r=channels.get(n);
            if(r&&(r.target!==target||r.voice.clip!==c)){S.sounds.end(r.target,r.voice);r=null}
            if(!r){
                r={target,position,loop:n.loop,retire(){channels.delete(n);n.channels.delete(r)}};
                const voice=S.sounds.play(target,c,true,volume,0,r);
                if(!voice)return;
                r.voice=voice;channels.set(n,r);n.channels.add(r);
            }
            r.stamp=stamp;
            const v=r.voice;
            // Preserve the native queue during contiguous playback. A real
            // seek, a wrap or a discontinuity must rebase the sample cursor.
            if(n.restart||n.frame?.seekOccurred&&!n.timelineStep||Math.abs(position-v.position)>c.frequency*.075){
                v.position=position;v.revision++;
            }
            v.rate=rate;v.gain=volume;v.loop=n.loop;v.pan=n.pan;v.blend=n.blend;
            if(S.sounds.space)S.sounds.space.sample(target,0,v);
            else v.output={pitch:speaker.pitch*rate,panStereo:M.clamp(speaker.panStereo+(v.pan||0),-1,1),
                spatialBlend:M.clamp(speaker.spatialBlend+(v.blend||0))};
            // A manual scrub without a running clock must not leave a
            // continuous voice after the graph stops receiving evaluations.
            v.duration=manual&&!o.g.playing ? .1 : null;
        }
    }
    const curve=(data,key,t,fallback)=>data[key]?S.curves.evaluate(data[key],t):fallback;
    function apply(row,t,seek,blend,local){
        const {track,clips,mixer}=row;
        const volume=curve(track,'volumeCurve',t,track.volume??1);
        const pan=M.clamp(curve(track,'stereoPanCurve',t,track.pan||0),-1,1);
        const spatial=M.clamp(curve(track,'spatialBlendCurve',t,track.blend||0));
        for(let i=0;i<clips.length;i++){
            const c=clips[i],n=mixer.inputs[i]?.src;
            if(!n)continue;
            const active=t>=c.start-(c.asset.buffer??.1)&&t<c.end&&!!n.clip;
            if(!active){
                n.state=0;mixer.weights[i]=0;n.entered=false;
                continue;
            }
            const at=local(c,Math.max(t,c.start));
            const delay=Math.max(0,c.start-t)*c.timeScale;
            const restart=seek||!n.entered;
            if(restart){
                schedule(n,at,delay,c.duration*c.timeScale);
                n.entered=true;
            }else{
                G.seek(n,at);
                n.startDelay=delay;
                n.pauseDelay=Math.max(0,(c.end-t)*c.timeScale);
                n.state=1;
            }
            n.timelineStep=!restart;n.speed=c.timeScale;
            n.level=M.clamp(volume*curve(c,'volumeCurve',at,c.asset.volume??1));
            n.pan=pan;n.blend=spatial;
            mixer.weights[i]=Math.fround(blend(c,t,true)*blend(c,t,false));
        }
    }
    function timeline(x,op,a){
        if(op==='get_outputs')return [bound(x.name,x)];
        if(op==='CreateClip'){
            if(!a)return null;
            let start=0;
            for(const c of x.clips)start=Math.max(start,c.end);
            const data={$type:asset,$asset:true,$audio:true,name:'AudioPlayableAsset',clip:a,
                loop:false,buffer:.1,volume:1,duration:length(a)};
            const duration=a.length??length(a);
            const clip={$type:'Timeline.TimelineClip',asset:data,name:a.name,start,duration,end:start+duration,
                pre:'None',post:'None',timeScale:1,clipIn:0};
            clip.caps=28;
            S.directors?.wire(x,clip);
            if(!x.clips.length)x.start=start;
            x.clips.push(clip);x.end=clip.end;x.duration=x.end-x.start;
            let owner=x.parent;
            while(owner?.$track)owner=owner.parent;
            if(owner?.$timeline&&!owner.fixedDuration)owner.duration=Math.max(owner.duration,clip.end-1e-12);
            return clip;
        }
        if(op==='get_clipCaps')return 28+(x.loop?1:0);
        if(op==='set_loop'){x.loop=!!a;return}
        if(op==='set_clip'){x.clip=a||null;x.duration=a?length(a):0;return}
        if(op==='get_duration')return x.clip?length(x.clip):x.duration;
        if(op==='get_clip')return x.clip||null;
        if(op==='get_loop')return !!x.loop;
        G.fail('unknown Timeline audio method '+op);
    }
    return {handles,clip,mixer,output,call,channel,evaluate,advance,release,stop,apply,timeline};
}
