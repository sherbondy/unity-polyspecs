// Runtime PlayableDirectors. Compiled C# owns behaviour and custom mixer
// callbacks. Built-in Timeline tracks use a shared graph clock and asset data.
function polyDirectors(M,S){
    const G=S.playables,registered=new Set();
    const P='Playables.',T='Timeline.',A='Animations.',D=P+'PlayableDirector';
    const graph=P+'PlayableGraph',plain=P+'Playable';
    const fail=message=>{throw S.exception('Timeline: '+message)};
    const handles=t=>t===D||t===P+'PlayableAsset'||t===P+'PlayableBinding'||t.startsWith(T)||
        t==='IExposedPropertyTable'||t==='ExposedReference`1'||t==='PropertyName';
    const matches=(x,k)=>k===P+'PlayableAsset'&&(x.$timeline||x.$track||x.$create!=null)||
        k===T+'TrackAsset'&&x.$track||x.$type===T+'SignalEmitter'&&(k===T+'Marker'||k===T+'IMarker')||
        k==='IExposedPropertyTable'&&x.$type===D;
    const graphRef=d=>G.handle(graph,d.graph);
    const duration=d=>d.asset?.duration||0;
    const target=(binding,type)=>binding?.$node?S.component(binding.$node,type):null;
    const notify=(d,k)=>{if(d[k])S.broadcast(d[k],[d])};
    function attach(n,raw){
        if(raw.director)n.director=S.attach(n,D);
        if(raw.signals)n.signals=S.attach(n,T+'SignalReceiver');
    }
    function hydrate(n,remap){
        if(n.signals){
            const data=S.decode(n.raw.signals,remap);
            n.signals.reactions=data.reactions;n.signals.$enabled=data.enabled!==false;
        }
        if(n.director){
            const data=S.decode(n.raw.director,remap),d=n.director;
            Object.assign(d,{$enabled:data.enabled!==false,autoplay:!!data.playOnAwake,initial:data.initial||0,time:data.initial||0,
                wrap:data.wrap??0,mode:data.mode??1,asset:data.asset,graph:null,playing:false,activated:false,
                links:new Map(data.links.map(v=>[v.key,v.target])),properties:new Map(data.references.map(v=>[v.id,v.value]))});
            registered.add(d);
        }
    }
    function active(d,on){
        const enabled=!!(on&&d.$enabled);
        if(enabled===d.activated)return;
        d.activated=enabled;
        if(!enabled)stop(d);
        else if(d.autoplay)play(d);
    }
    function instance(asset,g,go){
        if(asset?.$create==null)return G.node(g,plain);
        const p=G.raw(S.run(asset.$create,[asset,G.handle(graph,g),go]));
        if(!p?.valid||p.g!==g)fail('asset returned an invalid playable');
        return p;
    }
    function bind(d,row){
        const track=row.track,o=row.output;
        const key=track===d.asset.markerTrack?d.$node.components.GameObject:d.links.get(track);
        row.binding=key;
        if(track.kind==='motion'){
            const rig=target(key,'Animator');
            if(rig!==o.target)o.binding=null;
            o.target=rig;
            o.offset=track;
            if(track.offsetMode==='ApplySceneOffsets'&&rig){
                o.offset={position:M.ar(rig.$node.p),rotation:M.ar(rig.$node.q)};
            }
        }else if(track.kind==='activation'){
            row.object=key?.$node;
            row.initial=!!row.object?.active;
        }else o.user=key;
    }
    function channel(d,track,root,index,output){
        const g=root.g,motion=track.kind==='motion',go=d.$node.components.GameObject;
        const all=track.infinite?[{asset:{clip:track.infinite},start:0,end:d.asset.duration,clipIn:0,timeScale:1,
            pre:'Hold',post:'Hold',duration:d.asset.duration}]:track.clips;
        let mixer;
        if(track.$mixFactory!=null)mixer=G.raw(S.run(track.$mixFactory,[track,G.handle(graph,g),go,all.length]));
        else mixer=G.node(g,motion?A+'AnimationMixerPlayable':plain,all.length);
        if(!mixer?.valid||mixer.g!==g||mixer.inputs.length<all.length)fail('invalid track mixer for '+track.name);
        G.connect(mixer,0,root,index);
        if(!output.source)output.source=mixer;
        const row={track,mixer,output,clips:all,marks:new Set()};
        for(let k=0;k<all.length;k++){
            const c=all[k],n=motion?G.node(g,A+'AnimationClipPlayable'):instance(c.asset,g,go);
            n.duration=c.duration*c.timeScale+c.clipIn;
            if(motion){n.clip=c.asset.clip;n.settings=c;n.foot=true;n.ik=false}
            if(!G.connect(n,0,mixer,k))fail('cannot connect '+track.name+' input '+k);
        }
        return row;
    }
    function lane(d,track,root,index){
        const motion=track.kind==='motion';
        const output=G.outlet(root.g,motion?A+'AnimationPlayableOutput':P+'ScriptPlayableOutput',track.name,null);
        output.reference=track;
        const children=motion?(track.children||[]).filter(t=>!t.mutedInHierarchy&&t.kind==='motion'):[];
        let row;
        if(motion&&(children.length||track.applyAvatarMask&&track.avatarMask)){
            const all=[track,...children];
            const layers=G.node(root.g,A+'AnimationLayerMixerPlayable',all.length);
            layers.layers=true;layers.single=false;layers.masks=new Map();
            G.connect(layers,0,root,index);
            output.source=layers;
            const rows=all.map((t,i)=>{
                if(t.applyAvatarMask&&t.avatarMask){
                    // Timeline binds the root channel separately. A transform
                    // mask on the track filters that channel even if path 0
                    // is flagged active, unlike a running layer mixer edit.
                    const paths=S.clipPlayer.excludedPaths(t.avatarMask);
                    if(t.avatarMask.paths.length)paths.push('');
                    layers.masks.set(i,paths);
                }
                const part=channel(d,t,layers,i,output);
                part.parent=layers;part.index=i;
                return part;
            });
            row=rows[0];row.children=rows.slice(1);
        }else row=channel(d,track,root,index,output);
        bind(d,row);
        return row;
    }
    function build(d){
        if(d.graph?.valid)return d.graph;
        if(!d.asset)return null;
        const h=G.createGraph(d.asset.name),g=G.raw(h);
        g.director=d;g.resolver=d;g.mode=d.mode;g.playing=d.playing;
        d.graph=g;d.sampled=false;d.prior=d.time;d.seeking=true;
        const go=d.$node.components.GameObject;
        try{
            if(d.asset.$timeline){
                const tracks=d.asset.tracks.filter(t=>!(t.mutedInHierarchy??t.muted)&&t.kind!=='unsupported'&&t.kind!=='group');
                if(d.asset.markerTrack&&!tracks.includes(d.asset.markerTrack))tracks.push(d.asset.markerTrack);
                d.root=G.node(g,plain,tracks.length);
                d.lanes=tracks.map((t,i)=>lane(d,t,d.root,i));
            }else{
                d.lanes=[];d.root=instance(d.asset,g,go);
                if(!g.outputs.size){
                    const o=G.outlet(g,P+'ScriptPlayableOutput',d.asset.name,null);
                    o.user=d.links.get(d.asset)||null;o.source=d.root;
                }
            }
            d.root.duration=duration(d);
            d.root.time=d.time;
            return g;
        }catch(e){G.destroy(g);d.graph=null;d.root=null;d.playing=false;throw e}
    }
    function release(d,final){
        const g=d.graph;
        if(g?.valid){
            for(const row of d.lanes||[]){
                if(final&&row.object&&!row.object.dead&&row.track.post!==3)
                    S.enable(row.object,row.track.post===2?row.initial:row.track.post===0);
            }
            G.destroy(g);
        }
        d.lanes=[];d.root=null;d.graph=null;d.deferred=false;
    }
    function play(d,resuming=false){
        if(!d.asset||d.playing||resuming&&!d.graph?.valid)return;
        const g=build(d);
        d.playing=g.playing=true;d.ended=false;
        notify(d,'played');
    }
    function pause(d){
        if(!d.playing)return;
        d.playing=false;
        if(d.graph)d.graph.playing=false;
        notify(d,'paused');
    }
    function stop(d){
        const existed=!!d.graph?.valid;
        d.playing=false;d.ended=false;
        release(d,true);
        d.time=d.initial;d.anchor=d.initial;
        if(existed)notify(d,'stopped');
    }
    function dispose(d){registered.delete(d);stop(d)}
    function remap(clip,t,policy){
        const k=t-clip.start,r=clip.duration;
        if(policy==='Loop')return ((k%r)+r)%r;
        if(policy==='PingPong'){
            const q=((k%(2*r))+2*r)%(2*r);return q<=r?q:2*r-q;
        }
        if(policy==='Hold')return Math.max(0,Math.min(k,r));
        return k;
    }
    function local(clip,t){
        if(t<0)return t;
        const rule=t<clip.start?clip.pre:t>=clip.end?clip.post:null;
        return remap(clip,t,rule)*clip.timeScale+clip.clipIn;
    }
    function blend(clip,t,incoming){
        const key=incoming?'mixIn':'mixOut',span=clip[key+'Duration'];
        if(!span)return 1;
        const at=M.clamp(incoming?(t-clip.start)/span:1-(clip.end-t)/span);
        const curve=clip[key];
        if(!curve)return incoming?at:1-at;
        const i=at*(curve.length-1),k=Math.floor(i);
        return M.clamp(M.mix(curve[k],curve[Math.min(k+1,curve.length-1)],i-k));
    }
    function signal(row,marker){
        if(row.marks.has(marker)&&marker.emitOnce)return;
        const receiver=target(row.binding,T+'SignalReceiver');
        if(!receiver?.$enabled||!S.active(receiver.$node))return;
        row.marks.add(marker);
        for(const e of receiver.reactions)if(marker.asset&&e.asset===marker.asset&&e.reaction)S.listen(e.reaction,'Invoke',[]);
    }
    function apply(row,t){
        const {track,clips,mixer}=row;
        let hits=0;
        G.seek(mixer,t);
        for(let i=0;i<clips.length;i++){
            const clip=clips[i],n=mixer.inputs[i]?.src;
            if(!n)continue;
            const before=t<clip.start,after=t>=clip.end;
            const extend=before&&clip.pre!=='None'&&t>=0&&(!i||t>=clips[i-1].end&&clips[i-1].post==='None')||
                after&&clip.post!=='None'&&(i===clips.length-1||t<clips[i+1].start);
            const on=(!before&&!after)||extend;
            mixer.weights[i]=on?Math.fround(blend(clip,t,true)*blend(clip,t,false)):0;
            if(on){hits++;G.seek(n,local(clip,t))}
            n.state=on?1:0;
        }
        if(row.parent){
            const total=mixer.weights.reduce((sum,w)=>sum+w,0);
            row.parent.weights[row.index]=M.clamp(total);
            if(total>0)for(let i=0;i<mixer.weights.length;i++)mixer.weights[i]/=total;
            if(row.children)for(const child of row.children)apply(child,t);
        }
        if(track.kind==='activation'&&row.object&&!row.object.dead)
            S.enable(row.object,hits>0);
    }
    function advance(d,dt,manual=false,force=false){
        const g=build(d);if(!g)return;
        const n=d.root,span=duration(d),before=d.time;
        const seek=force||d.seeking||n.seek;
        let t=n.seek?n.time:d.time;
        const rate=!manual&&g.mode===1?S.time.timeScale:1;
        if(!seek&&n.state===1)t+=dt*n.speed*rate;
        let wrapped=false;
        if(!seek&&span>0&&t>=span-1e-10){
            if(d.wrap===1){t=((t%span)+span)%span;wrapped=true}
            else{t=span;if(d.wrap===2){d.ended=true;d.playing=false}}
        }
        d.time=t;d.seeking=false;d.deferred=false;
        if(d.asset.$timeline){
            n.previous=before;n.time=t;n.seek=false;n.done=!!d.ended;
            for(const row of d.lanes)apply(row,t);
        }else G.seek(n,t);
        G.evaluate(g,dt,manual);
        if(!manual)for(const row of d.lanes){
            for(const m of row.track.markers){
                const crossed=wrapped?(m.time>d.prior||m.time<=t):m.time>d.prior&&m.time<=t;
                if(crossed||!d.sampled&&(t===m.time||m.retroactive&&t>m.time))signal(row,m);
            }
        }
        d.sampled=true;d.prior=t;
    }
    function tick(){
        for(const d of Array.from(registered)){
            if(!d.activated)continue;
            if(d.deferred)advance(d,0,true,true);
            else if(d.playing&&d.mode!==3)advance(d,S.time.unscaledDeltaTime);
            else if(d.ended&&d.wrap===2&&d.mode!==3)stop(d);
        }
    }
    const property=value=>typeof value==='object'?value?.name||'':String(value);
    function receiverCall(name,x,a,b){
        const list=x.reactions;
        const find=value=>list.findIndex(e=>e.asset===value);
        const check=()=>{if(!Number.isInteger(a)||a<0||a>=list.length)fail('signal index out of range')};
        switch(name){
            case 'Count':return list.length;
            case 'AddEmptyReaction':list.push({asset:null,reaction:a});return list.length-1;
            case 'GetReaction':return list[find(a)]?.reaction||null;
            case 'GetReactionAtIndex':check();return list[a].reaction||null;
            case 'GetSignalAssetAtIndex':check();return list[a].asset;
            case 'GetRegisteredSignals':return list.map(e=>e.asset);
            case 'ChangeReactionAtIndex':check();list[a].reaction=b;return;
            case 'ChangeSignalAtIndex':
                check();
                if(b&&list[a].asset!==b&&find(b)>=0)fail('signal already registered');
                list[a].asset=b;return;
            case 'RemoveAtIndex':check();list.splice(a,1);return;
            case 'Remove':{
                const i=find(a);
                if(i<0)fail('unknown signal');
                list.splice(i,1);return;
            }
            case 'AddReaction':
                if(!a||find(a)>=0)fail('expected a new signal asset');
                list.push({asset:a,reaction:b});return;
        }
        fail('SignalReceiver.'+name);
    }
    function call(type,name,x,args,generic,self){
        const [a,b]=args;
        if(type==='PropertyName'){
            if(name==='op_Implicit'||name==='.ctor'){
                const p={$type:type,$struct:true,name:property(a)};
                if(self?.$ref)S.write(self,p);
                return p;
            }
            if(name==='IsNullOrEmpty')return !property(a);
            if(name==='Equals')return property(x)===property(a);
            return (property(a)===property(b))===(name==='op_Equality');
        }
        if(type==='ExposedReference`1'){
            const id=property(x.exposedName);
            return a?.properties?.has(id)?a.properties.get(id):x.defaultValue;
        }
        if(type===P+'PlayableBinding'){
            if(name.startsWith('get_'))return x[name.slice(4)];
            x[name.slice(4)]=a;return;
        }
        if(type===T+'SignalReceiver')return receiverCall(name,x,a,b);
        if(type===T+'SignalEmitter'&&name.startsWith('set_')){
            const key=name.slice(4);
            x[key]=key==='asset'?a:!!a;return;
        }
        if(type===P+'PlayableAsset'||type.startsWith(T)){
            if(name==='CreatePlayable')return G.handle(plain,instance(x,G.raw(a),b));
            if(name==='GetOutputTracks')return x.tracks.slice();
            if(name==='GetRootTracks')return x.roots.slice();
            if(name==='GetOutputTrack')return x.tracks[a]||null;
            if(name==='GetRootTrack')return x.roots[a]||null;
            if(name==='get_outputTrackCount')return x.tracks.length;
            if(name==='get_rootTrackCount')return x.roots.length;
            if(name==='get_mutedInHierarchy')return x.mutedInHierarchy??x.muted;
            if(name==='get_infiniteClip')return x.infinite||null;
            if(name==='GetChildTracks')return x.children.slice();
            if(name==='GetMarker')return x.markers[a]||null;
            if(name==='GetClips')return x.clips.slice();
            if(name==='get_hasClips')return !!x.clips.length;
            if(name==='GetMarkers')return x.markers.slice();
            if(name==='GetMarkerCount')return x.markers.length;
            if(name==='get_animationClip')return x.asset.clip||null;
            if(name==='get_displayName')return x.name;
            if(name==='ToLocalTime')return local(x,a);
            if(name==='EvaluateMixIn'||name==='EvaluateMixOut')return blend(x,a,name==='EvaluateMixIn');
            if(name.startsWith('get_'))return x[name.slice(4)]??(name.endsWith('Duration')?0:null);
        }
        const d=x;
        switch(name){
            case 'get_state':return d.playing?1:0;
            case 'get_time':return d.time;
            case 'set_time':
                if(!Number.isFinite(a))fail('non-finite time');
                d.time=d.anchor=a;d.seeking=true;d.ended=false;
                if(d.root)G.seek(d.root,a);return;
            case 'get_initialTime':return d.initial;
            case 'set_initialTime':d.initial=a;if(!d.graph)d.time=d.anchor=a;return;
            case 'get_duration':return duration(d);
            case 'get_playOnAwake':return d.autoplay;
            case 'set_playOnAwake':d.autoplay=!!a;return;
            case 'get_extrapolationMode':return d.wrap;
            case 'set_extrapolationMode':d.wrap=a;return;
            case 'get_timeUpdateMode':return d.mode;
            case 'set_timeUpdateMode':d.mode=a;if(d.graph)d.graph.mode=a;return;
            case 'get_playableGraph':return graphRef(d);
            case 'get_playableAsset':return d.asset;
            case 'set_playableAsset':if(a!==d.asset){stop(d);d.asset=a}return;
            case 'Play':
                if(args.length){
                    if(!a)fail('missing playable asset');
                    if(a!==d.asset){stop(d);d.asset=a}
                    if(b!=null)d.wrap=b;
                }
                play(d);return;
            case 'Stop':return stop(d);
            case 'Pause':return pause(d);
            case 'Resume':return play(d,true);
            case 'Evaluate':return advance(d,0,true,true);
            case 'DeferredEvaluate':d.deferred=true;return;
            case 'SetGenericBinding':d.links.set(a,b);return;
            case 'GetGenericBinding':return d.links.get(a)||null;
            case 'ClearGenericBinding':d.links.delete(a);return;
            case 'SetReferenceValue':d.properties.set(property(a),b);return;
            case 'GetReferenceValue':{
                const id=property(a);
                S.write(b,+d.properties.has(id));return d.properties.get(id)||null;
            }
            case 'ClearReferenceValue':d.properties.delete(property(a));return;
            case 'RebindPlayableGraphOutputs':for(const row of d.lanes||[])bind(d,row);return;
            case 'RebuildGraph':{
                const running=d.playing;
                release(d,false);d.time=running?d.anchor??d.initial:d.initial;
                build(d);return;
            }
        }
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const key=name.slice(name.indexOf('_')+1);
            d[key]=S.combine(d[key],a,name.startsWith('remove_'));return;
        }
        fail(type+'.'+name);
    }
    return {handles,matches,call,attach,hydrate,active,dispose,advance,tick};
}
