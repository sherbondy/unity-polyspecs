// Runtime PlayableDirectors. Compiled C# owns behaviour and custom mixer
// callbacks. Built-in Timeline tracks use a shared graph clock and asset data.
function polyDirectors(M,S){
    const G=S.playables,registered=new Set(),reserved=new Set(),pending=new Map();
    const P='Playables.',T='Timeline.',A='Animations.',D=P+'PlayableDirector';
    const graph=P+'PlayableGraph',plain=P+'Playable';
    const fail=message=>{throw S.exception('Timeline: '+message)};
    const handles=t=>t===D||t===P+'PlayableAsset'||t===P+'PlayableBinding'||t.startsWith(T)||
        t==='IExposedPropertyTable'||t==='ExposedReference`1'||t==='PropertyName';
    const matches=(x,k)=>k===P+'PlayableAsset'&&(x.$timeline||x.$track||x.$audio||x.$control||x.$create!=null)||
        k===T+'TrackAsset'&&x.$track||(x.$type===T+'SignalEmitter'||x.$marker)&&(k===T+'Marker'||k===T+'IMarker')||
        x.$type===T+'SignalEmitter'&&(k===P+'INotification'||k===T+'INotificationOptionProvider')||
        x.$type===T+'SignalReceiver'&&k===P+'INotificationReceiver'||
        k==='IExposedPropertyTable'&&x.$type===D;
    const graphRef=d=>G.handle(graph,d.graph);
    // The managed TimelineClip methods and the graph refer to the same
    // mutable record. Restore track links after resolving asset references.
    const rules=['None','Hold','Loop','PingPong','Continue'];
    const wired=new WeakSet(),dirty=new Set(),clipFields=Object.create(null);
    function changed(track){
        if(!track)return;
        track.blendsValid=false;
        dirty.add(track);
    }
    function alias(name,key,timing=false){
        clipFields['m_'+name]={get(){return this[key]},set(v){
            if(v===this[key])return;
            this[key]=v;
            if(timing){this.end=this.start+this.duration;changed(this.m_ParentTrack)}
        }};
    }
    alias('Asset','asset');alias('DisplayName','name');alias('AnimationCurves','curves');
    alias('TimeScale','timeScale');alias('ClipIn','clipIn');
    alias('Start','start',true);alias('Duration','duration',true);
    for(const side of ['In','Out']){
        alias('Mix'+side+'Curve','mix'+side);
        const ease='m_Ease'+side+'Duration',blend='m_Blend'+side+'Duration';
        const opposite='m_Blend'+(side==='In'?'Out':'In')+'Duration';
        clipFields['mix'+side+'Duration']={enumerable:true,get(){
            if(this.caps!=null&&!(this.caps&16))return 0;
            if(this[blend]>0)return this[blend];
            return Math.min(Math.max(0,this[ease]),this.duration-Math.max(0,this[opposite]));
        }};
    }
    function wire(track,c){
        if(wired.has(c))return;
        wired.add(c);
        c.m_ParentTrack=track;
        c.m_Recordable=+!!c.recordable;
        c.m_PreExtrapolationMode=Math.max(0,rules.indexOf(c.pre));
        c.m_PostExtrapolationMode=Math.max(0,rules.indexOf(c.post));
        c.m_PreExtrapolationTime=0;c.m_PostExtrapolationTime=0;
        for(const side of ['In','Out']){
            c['m_Blend'+side+'CurveMode']=c['curveMode'+side]||0;
            c['m_Ease'+side+'Duration']=c['ease'+side]??(c.caps==null?c['mix'+side+'Duration']||0:0);
            c['m_Blend'+side+'Duration']=c['blend'+side]??-1;
        }
        Object.defineProperties(c,clipFields);
    }
    // Compute continuation windows over sorted clips without moving their
    // mixer ports. A following clip can own an empty gap only when the
    // preceding clip has no post-extrapolation.
    function intervals(track){
        const items=track.clips;
        if(!items?.some(c=>c.pre!=='None'||c.post!=='None'))return;
        const order=items.slice().sort((x,y)=>x.start-y.start);
        // The last end among all clips starting before this boundary
        // also accounts for a longer clip that contains this one.
        const furthest=new Array(order.length);
        for(let i=0;i<order.length;i++)
            furthest[i]=i?Math.max(furthest[i-1],order[i].end):order[i].end;
        let last=null;
        for(let i=0;i<order.length;i++){
            const item=order[i],end=item.end;
            let pre=i===0?item.start:last.post==='None'?item.start-last.end:0;
            item.m_PreExtrapolationTime=pre>1e-11?pre:0;
            let lo=i+1,hi=order.length;
            while(lo<hi){
                const k=(lo+hi)>>1;
                if(order[k].start<end-1e-14)lo=k+1;else hi=k;
            }
            let post=lo<order.length?order[lo].start-end:Infinity;
            if(furthest[lo-1]>end)post=0;
            item.m_PostExtrapolationTime=post>1e-11?post:0;
            if(!last||end>=last.end)last=item;
        }
    }
    function trackFields(track){
        if(!track.$track||!track.clips)return;
        for(const c of track.clips)wire(track,c);
        intervals(track);
    }
    function refresh(){
        if(!dirty.size)return;
        const timelines=new Set();
        for(const track of dirty){
            intervals(track);
            let start=Infinity,end=-Infinity;
            if(track.curves&&!track.curves.empty){start=0;end=track.curves.length}
            for(const item of track.clips){
                start=Math.min(start,item.start);end=Math.max(end,item.end);
            }
            for(const m of track.markers||[])if(m?.$notification&&m.time!=null){
                start=Math.min(start,m.time);end=Math.max(end,m.time);
            }
            track.start=Number.isFinite(start)?tickAt(start)*1e-12:0;
            track.end=Number.isFinite(end)?tickAt(end)*1e-12:0;
            track.duration=track.end-track.start;
            let root=track.parent;
            while(root?.$track)root=root.parent;
            if(root?.$timeline&&!root.fixedDuration)timelines.add(root);
        }
        dirty.clear();
        for(const a of timelines){
            const seen=new Set(),pending=a.tracks.slice();
            let end=0;
            while(pending.length){
                const t=pending.pop();
                if(!t||seen.has(t)||t.mutedInHierarchy)continue;
                seen.add(t);end=Math.max(end,tickAt(t.end||0));
                if(t.children)for(const child of t.children)pending.push(child);
            }
            a.duration=Math.max(0,end-1)*1e-12;
        }
    }
    const duration=d=>{refresh();return d.asset?.duration||0};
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
        if(asset?.$audio)return asset.clip?G.audio.channel(g,asset.clip,asset.loop):null;
        if(asset?.$create==null)return G.node(g,plain);
        const p=G.raw(S.run(asset.$create,[asset,G.handle(graph,g),go]));
        if(!p?.valid||p.g!==g)fail('asset returned an invalid playable');
        return p;
    }
    function bind(d,row){
        const track=row.track,o=row.output;
        const key=track===d.asset.markerTrack?d.$node.components.GameObject:d.links.get(track);
        row.binding=key;
        const n=key?.$node;
        if(row.boundReceivers)o.receivers=o.receivers.filter(r=>!row.boundReceivers.includes(r));
        row.boundReceivers=[];
        if(n){
            const signal=n.signals||target(key,T+'SignalReceiver');
            if(signal)row.boundReceivers.push(signal);
            for(const code of n.scripts||[])if(S.serviceMethod(P+'INotificationReceiver',code,'OnNotify')!=null)
                row.boundReceivers.push(code);
            for(const r of row.boundReceivers)if(!o.receivers.includes(r))o.receivers.push(r);
        }
        if(track.kind==='motion'){
            const rig=target(key,'Animator');
            if(rig!==o.target)o.binding=null;
            o.target=rig;
            o.offset=track;
            if(track.offsetMode==='ApplySceneOffsets'&&rig){
                o.offset={position:M.ar(rig.$node.p),rotation:M.ar(rig.$node.q)};
            }
        }else if(track.kind==='audio'){
            const speaker=key?.$type==='AudioSource'?key:target(key,'AudioSource');
            if(o.target!==speaker)G.audio.release(o);
            o.target=speaker||null;
        }else if(track.kind==='activation'){
            row.object=key?.$node;
            row.initial=!!row.object?.active;
        }else o.user=key;
    }
    // The asset duration can end one discrete Timeline tick before
    // its last marker. Normalize the boundary on graph construction
    // so that a non-looping director fires it before retiring.
    function notificationTime(t,span){
        const tick=1e-12,k=Math.round(t/tick),end=Math.round(span/tick);
        if(end>0&&k>=end&&k<=end+1)return (end-1)*tick;
        return k*tick;
    }
    // An edited track keeps its explicit mix values until graph
    // compilation. Rebuild port order and overlap windows together.
    function compileMix(track){
        if(!track.clips||track.blendsValid!==false)return;
        const supports=c=>c.caps==null||!!(c.caps&16);
        const epsilon=1e-14;
        // Don't rearrange the ports of another live director using
        // this asset. The new graph captures its own sorted array.
        const items=track.clips=track.clips.slice().sort((a,b)=>
            Math.abs(a.start-b.start)<epsilon?a.duration-b.duration:a.start-b.start);
        for(const c of items)c.m_BlendInDuration=c.m_BlendOutDuration=supports(c)?-1:0;
        for(let i=1;i<items.length;i++){
            const l=items[i-1],r=items[i];
            if(!supports(l)||!supports(r)||l===r||r.start>=l.end||
                r.start-l.start<l.duration-r.duration)continue;
            r.m_BlendInDuration=l.m_BlendOutDuration=Math.max(0,l.end-r.start);
            const left=l.m_BlendOutCurveMode===1,right=r.m_BlendInCurveMode===1;
            // Keep manual curves. On the other side reflect values and
            // slopes while retaining the time, weights and step edges.
            if(!left)l.mixOut=right?complement(r.mixIn):null;
            if(!right)r.mixIn=left?complement(l.mixOut):null;
        }
        // Sorting equal starts by duration changes the owner of the
        // pre-roll window as well as the mixer order.
        intervals(track);
        track.blendsValid=true;
    }
    function complement(curve){
        if(Array.isArray(curve))return curve.map(y=>1-y);
        if(!curve?.keys||curve.keys.length<2)return null;
        const reverse=t=>t===Infinity?t:-t;
        return S.curves.call('AnimationCurve','.ctor',null,[curve.keys.map(k=>({
            ...k,value:Math.fround(1-k.value),inTangent:reverse(k.inTangent),outTangent:reverse(k.outTangent)
        }))]);
    }
    function channel(d,track,root,index,output){
        compileMix(track);
        const g=root.g,motion=track.kind==='motion',go=d.$node.components.GameObject;
        const all=track.infinite?[{...track.infiniteOffset,asset:{clip:track.infinite,applyFootIK:track.infiniteFootIK},start:0,end:d.asset.duration,clipIn:0,timeScale:1,
            pre:'Hold',post:'Hold',duration:d.asset.duration}]:track.clips;
        let mixer;
        if(track.$mixFactory!=null)mixer=G.raw(S.run(track.$mixFactory,[track,G.handle(graph,g),go,all.length]));
        else mixer=G.node(g,motion?A+'AnimationMixerPlayable':track.kind==='audio'?G.audio.mixer:plain,all.length);
        if(!mixer?.valid||mixer.g!==g||mixer.inputs.length<all.length)fail('invalid track mixer for '+track.name);
        G.connect(mixer,0,root,index);
        if(!output.source)output.source=mixer;
        if(track.kind==='script'&&track.curves)G.parameters(mixer,track.curves);
        const row={track,mixer,output,clips:all};
        // Preserve asset iteration order in GetMarkers. Cache notification
        // order and flags only for this graph, like the Timeline package.
        row.events=(track.markers||[]).filter(m=>m&&m.$notification!==false)
            .map(marker=>({marker,time:notificationTime(marker.time,duration(d)),flags:options(marker),fired:false}))
            .sort((a,b)=>a.time-b.time);
        if(track.kind==='control')row.controls=all.map(c=>c.asset.$control?controlled(d,c):null);
        for(let k=0;k<all.length;k++){
            const c=all[k],n=motion?G.node(g,A+'AnimationClipPlayable'):instance(c.asset,g,go);
            if(!n)continue;
            n.duration=c.duration*c.timeScale+c.clipIn;
            if(track.kind==='script'){
                n.speed=c.timeScale;
                if(c.curves)G.parameters(n,c.curves);
            }
            if(track.kind==='audio'){n.speed=c.timeScale;n.state=0}
            if(motion){n.clip=c.asset.clip;n.settings=c;n.foot=c.asset.applyFootIK!==false;n.ik=false}
            if(!G.connect(n,0,mixer,k))fail('cannot connect '+track.name+' input '+k);
        }
        return row;
    }
    function lane(d,track,root,index){
        const motion=track.kind==='motion';
        const output=G.outlet(root.g,motion?A+'AnimationPlayableOutput':track.kind==='audio'?G.audio.output:P+'ScriptPlayableOutput',track.name,null);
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
        refresh();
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
                d.lanes=[];d.root=instance(d.asset,g,go)||G.node(g,plain);
                if(d.asset.$audio){
                    const o=G.outlet(g,G.audio.output,d.asset.name,d.links.get(d.asset)||null);
                    o.reference=d.asset;o.source=d.root;
                }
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
                if(row.controls)for(const v of row.controls)endControl(v,true);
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
        if(d.graph){G.audio?.stop(d.graph);d.graph.playing=false}
        for(const row of d.lanes||[])if(row.controls)for(const v of row.controls)endControl(v,false);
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
        const rule=t<clip.start&&(!wired.has(clip)||t>=clip.start-clip.m_PreExtrapolationTime)?clip.pre:
            t>clip.end&&(!wired.has(clip)||t<clip.end+clip.m_PostExtrapolationTime)?clip.post:null;
        return remap(clip,t,rule)*clip.timeScale+clip.clipIn;
    }
    function blend(clip,t,incoming){
        const key=incoming?'mixIn':'mixOut',span=clip[key+'Duration'];
        if(!span)return 1;
        const at=M.clamp(incoming?(t-clip.start)/span:1-(clip.end-t)/span);
        const curve=clip[key];
        if(!curve||!Array.isArray(curve)&&curve.keys?.length<2){
            const eased=clip.caps==null?at:at*at*(3-2*at);
            return incoming?eased:1-eased;
        }
        // Keep weighted keys and instantaneous cuts, including very short fades.
        if(!Array.isArray(curve))return M.clamp(S.curves.evaluate(curve,Math.fround(at)));
        const i=at*(curve.length-1),k=Math.floor(i);
        return M.clamp(M.mix(curve[k],curve[Math.min(k+1,curve.length-1)],i-k));
    }
    function react(receiver,marker){
        if(!receiver?.$enabled||!S.active(receiver.$node)||!marker?.asset)return;
        if(marker.$type&&marker.$type!==T+'SignalEmitter')return;
        for(const e of receiver.reactions)if(e.asset===marker.asset&&e.reaction)S.listen(e.reaction,'Invoke',[]);
    }
    function options(m){
        if(!m.$marker)return 1|(m.emitOnce?4:0)|(m.retroactive?2:0);
        const id=S.serviceMethod(T+'INotificationOptionProvider',m,'get_flags');
        return id==null?2:S.run(id,[m]);
    }
    function notifications(row,start,end,span,loops){
        if(!row.events.length)return;
        if(loops>4096||!Number.isFinite(loops))fail('notification loop count exceeded');
        const origin=G.handle(plain,row.mixer);
        for(let i=0;i<=loops&&row.output.valid;i++){
            const a=i?0:start,b=i===loops?end:span;
            for(const e of row.events){
                if(i>0&&!(e.flags&4))e.fired=false;
                if(a>b){
                    if(b<=e.time&&!(e.flags&4))e.fired=false;
                    continue;
                }
                if(!e.fired&&(a<=e.time&&e.time<=b||e.flags&2&&e.time<b)){
                    e.fired=true;
                    G.send(row.output,origin,e.marker,null);
                }
            }
        }
    }
    const timeControl=T+'ITimeControl';
    const owners=new Map(),creating=new Set();
    function controlled(d,c){
        const a=c.asset,ref=a.sourceGameObject;
        const key=property(ref.exposedName),source=(d.properties.has(key)?d.properties.get(key):ref.defaultValue)?.$node;
        const prefab=a.prefabGameObject?.$node;
        let root=source;
        if(prefab){
            if(creating.has(prefab))fail('recursive control prefab');
            creating.add(prefab);
            try{root=S.duplicate(prefab,source?[source.components.Transform]:[],n=>{n.active=false})}
            finally{creating.delete(prefab)}
        }
        if(!root||root.dead)return null;
        const channels=[],fx=[],clocks=[];
        function visit(n){
            if(n.dead)return;
            if(a.updateITimeControl)for(const s of n.scripts||[])
                if(S.serviceMethod(timeControl,s,'SetTime')!=null)channels.push(s);
            if(n===root||a.searchHierarchy){
                if(a.updateParticle&&n.fx)fx.push(n.fx);
                const child=n.director;
                if(a.updateDirector&&child&&child!==d&&child.asset&&child.asset!==d.asset)clocks.push(child);
            }
            if(a.searchHierarchy||a.updateITimeControl)for(const k of S.childNodes(n))visit(k);
        }
        visit(root);
        return {root,spawned:!!prefab,toggle:!!prefab||root!==d.$node&&a.active,initial:!!root.active,
            channels,fx,clocks,asset:a,owner:d,live:false,started:false,previous:null};
    }
    function clockEvent(v,name,t){
        for(const script of v.channels)if(!script.$dead&&!script.$node?.dead){
            const id=S.serviceMethod(timeControl,script,name);
            if(id!=null)S.run(id,t==null?[script]:[script,t]);
        }
    }
    function endControl(v,final){
        if(!v)return;
        const {root,asset}=v;
        if(!final&&!v.started){
            // A future control clip pauses its activation playable on the
            // first evaluation. No time callback has started yet.
            v.started=true;
            if(v.toggle&&!root.dead)S.enable(root,false);
        }
        if(v.live){
            v.live=false;
            clockEvent(v,'OnControlTimeStop');
            for(const child of v.clocks)if(owners.get(child)===v){
                owners.delete(child);
                if(asset.directorOnClipEnd===1&&!final)pause(child);else stop(child);
            }
            if(v.toggle&&!root.dead)S.enable(root,false);
            v.previous=null;
        }
        if(!final||root.dead)return;
        if(v.spawned)S.dispose(root);
        else if(v.toggle)S.enable(root,asset.postPlayback===2?v.initial:asset.postPlayback===0);
    }
    function setControl(v,t,manual){
        if(!v||v.root.dead)return;
        if(!v.live){
            v.live=v.started=true;
            if(v.toggle)S.enable(v.root,true);
            clockEvent(v,'OnControlTimeStart');
        }
        for(const child of v.clocks){
            if(!child.activated||!child.asset||child.$node.dead)continue;
            let owner=v.owner;
            while(owner&&owner!==child)owner=owners.get(owner)?.owner;
            if(owner)fail('circular nested director');
            owners.set(child,v);
            const span=duration(child);
            const pt=span>0&&child.wrap===1?t%span:Math.min(span,t);
            if(!child.playing&&!manual)play(child);
            const nested=build(child);
            if(!nested)continue;
            child.root.seek=false;child.time=pt;
            advance(child,0,manual,true);
        }
        let seed=v.asset.particleRandomSeed||1;
        for(const f of v.fx){
            if(f.n.dead||!S.active(f.n))continue;
            const particle=f.c;
            const reset=v.previous==null||t<v.previous||f.controlClock!==f.clock;
            if(reset&&S.particles.call('ParticleSystem','get_useAutoRandomSeed',particle,[]))
                S.particles.call('ParticleSystem','set_randomSeed',particle,[seed]);
            seed=(seed+1)>>>0;
            if(reset||t!==v.previous)S.particles.call('ParticleSystem','Simulate',particle,[reset?t:t-v.previous,false,reset,false]);
            f.controlClock=f.clock;
        }
        clockEvent(v,'SetTime',t);
        v.previous=t;
    }
    // Timeline indexes clip intervals as integer ticks (a picosecond).
    // Comparing accumulated binary seconds turns exact endpoints into
    // off-by-one-frame activation, including on seek and loop boundaries.
    const tickAt=t=>Math.trunc(t/1e-12+.5);
    function apply(row,t,manual,seek=false){
        refresh();
        const {track,clips,mixer}=row;
        let hits=0;
        G.seek(mixer,t);
        if(track.kind==='motion')row.output.timelineSeek=seek||manual;
        if(track.kind==='audio')return G.audio.apply(row,t,manual||seek,blend,local);
        for(let i=0;i<clips.length;i++){
            const clip=clips[i],n=mixer.inputs[i]?.src;
            if(!n)continue;
            const before=tickAt(t)<tickAt(clip.start),after=tickAt(t)>=tickAt(clip.end);
            const extend=wired.has(clip)?
                before&&clip.pre!=='None'&&tickAt(t)>=tickAt(clip.start-clip.m_PreExtrapolationTime)||
                after&&clip.post!=='None'&&tickAt(t)<tickAt(clip.end+clip.m_PostExtrapolationTime):
                before&&clip.pre!=='None'&&t>=0&&(!i||tickAt(t)>=tickAt(clips[i-1].end)&&clips[i-1].post==='None')||
                after&&clip.post!=='None'&&(i===clips.length-1||tickAt(t)<tickAt(clips[i+1].start));
            const on=(!before&&!after)||extend;
            mixer.weights[i]=on?Math.fround(blend(clip,t,true)*blend(clip,t,false)):0;
            if(n.settings)n.timelineSeek=seek||manual||n.state!==1;
            if(on){hits++;G.seek(n,local(clip,t))}
            n.state=on?1:0;
        }
        if(row.controls){
            // Retire old clips before starting new clips on the same object.
            for(let i=0;i<clips.length;i++)if(!mixer.inputs[i]?.src?.state)endControl(row.controls[i],false);
            for(let i=0;i<clips.length;i++)if(mixer.inputs[i]?.src?.state)setControl(row.controls[i],local(clips[i],t),manual);
        }
        if(row.parent){
            const total=mixer.weights.reduce((sum,w)=>sum+w,0);
            row.parent.weights[row.index]=M.clamp(total);
            if(total>0)for(let i=0;i<mixer.weights.length;i++)mixer.weights[i]/=total;
            if(row.children)for(const child of row.children)apply(child,t,manual,seek);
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
        let loops=0;
        if(!seek&&span>0&&t>=span-1e-10){
            if(d.wrap===1){loops=Math.floor((t+1e-10)/span);t=Math.max(0,t-loops*span)}
            else{t=span;if(d.wrap===2){d.ended=true;d.playing=false}}
        }
        d.time=t;d.seeking=false;d.deferred=false;
        if(d.asset.$timeline){
            n.previous=before;n.time=t;n.seek=false;n.done=!!d.ended;
            for(const row of d.lanes)apply(row,t,manual,seek||loops>0);
        }else G.seek(n,t);
        G.evaluate(g,dt,manual);
        if(!manual&&d.graph===g){
            for(const row of d.lanes)if(d.graph===g)notifications(row,d.prior,t,span,loops);
            if(d.graph===g){d.sampled=true;d.prior=t}
        }
    }
    // When a director and a controller animate the same actor, evaluate
    // both before committing motion. Only one OnAnimatorMove is due.
    function reserveMotion(){
        reserved.clear();
        for(const d of registered){
            if(!d.activated||!d.playing||d.mode===3||owners.has(d))continue;
            for(const row of d.lanes||[]){
                const rig=row.output?.target;
                if(row.track.kind==='motion'&&rig?.human)reserved.add(rig);
            }
        }
    }
    function deferMotion(c,dt,culled){
        if(!reserved.has(c))return false;
        reserved.delete(c);
        pending.set(c,{dt,culled});
        return true;
    }
    function takeMotion(c){
        const value=pending.get(c);
        pending.delete(c);
        return value;
    }
    function tick(){
        reserved.clear();
        try{advanceDirectors()}
        finally{
            // An earlier event may have paused the director or rebound
            // its output. Its controller still has a move to finish.
            for(const [c,m] of pending){
                pending.delete(c);
                if(!c.$dead&&!c.$node.dead&&c.$enabled)S.animation.humans.commit(c,m.dt,m.culled);
            }
        }
    }
    function advanceDirectors(){
        for(const d of Array.from(registered)){
            if(!d.activated||owners.has(d))continue;
            if(d.deferred)advance(d,0,true,true);
            else if(d.playing&&d.mode!==3)advance(d,Math.fround(S.time.unscaledDeltaTime));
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
        if(type===timeControl)return S.run(S.serviceMethod(type,x,name),[x,...args]);
        if(type===T+'SignalReceiver')return name==='OnNotify'?react(x,b):receiverCall(name,x,a,b);
        if(type===T+'INotificationOptionProvider')return options(x);
        if(type===T+'Marker'||type===T+'IMarker'){
            const method=type===T+'IMarker'&&S.serviceMethod(type,x,name);
            if(method!==false&&method!=null)return S.run(method,[x,...args]);
            if(name==='set_time'){x.time=Math.max(0,a);return}
            if(name==='Initialize'){
                if(x.parent==null){
                    x.parent=a;
                    if(x.$initialize!=null)S.run(x.$initialize,[x,a]);
                }
                return;
            }
            if(name==='OnInitialize')return;
        }
        if(type===T+'SignalEmitter'&&name.startsWith('set_')){
            const key=name.slice(4);
            x[key]=key==='asset'?a:!!a;return;
        }
        if(type===P+'PlayableAsset'||type.startsWith(T)){
            if(name==='OnClipMove'){changed(x);return}
            if(name==='set_blendsValid'){x.blendsValid=!!a;return}
            if(name==='get_blendsValid')return x.blendsValid!==false;
            refresh();
            if(type===T+'TimelineClip'){
                if(name==='get_clipCaps')return x.asset?.$audio?G.audio.timeline(x.asset,name):x.caps??16;
                if(name==='get_clipAssetDuration')return x.assetDuration??x.asset?.duration??Number.MAX_VALUE;
            }
            if(name==='CreatePlayable')return G.handle(plain,instance(x,G.raw(a),b));
            if(x.$audio||x.kind==='audio'&&(name==='CreateClip'||name==='get_outputs'))
                return G.audio.timeline(x,name,a);
            if(name==='get_hasCurves')return +(x.curves?!x.curves.empty:!!x.hasCurves);
            if(name==='get_curves')return x.curves||null;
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
            if(name==='get_animationClip')return x.asset?.clip?.$type==='AnimationClip'?x.asset.clip:null;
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
    return {react,handles,matches,call,attach,hydrate,trackFields,wire,active,dispose,advance,tick,reserveMotion,deferMotion,takeMotion};
}
