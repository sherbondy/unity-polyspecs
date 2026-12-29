// The Lens plays captured planar effect states. Graph metadata and typed
// exposed parameters belong to the asset. Playback, overrides and event
// selection belong to each component, including pooled instances.
function polyGraphs(M,S){
    const {v,copy,color}=M;
    const active=new Set(),assets=new Map(),templates=new Map(),unmatched=new Set();
    const kind='VFX.VisualEffect',assetKind='VFX.VisualEffectAsset';
    const id=name=>S.call('Shader','PropertyToID',null,[name]);
    const keyOf=k=>S.visual.propertyName(k);
    let step=S.doc.graphTime?.step??1/60,limit=S.doc.graphTime?.limit??Infinity;
    function typed(kind,x){
        if(!x)return x;
        if(kind==='Gradient')return {...x,colorKeys:x.colorKeys.map(copy),alphaKeys:x.alphaKeys.map(copy)};
        if(kind==='AnimationCurve')return {...x,keys:x.keys.map(copy)};
        return copy(x);
    }
    function equal(kind,x,y){
        if(x===y)return true;
        if(x==null||y==null||typeof x!=='object'||typeof y!=='object')return false;
        if(kind==='Vector2'||kind==='Vector3'||kind==='Vector4')
            return x.x===y.x&&x.y===y.y&&(kind==='Vector2'||x.z===y.z)&&(kind!=='Vector4'||x.w===y.w);
        if(kind==='Matrix4x4'||kind==='AnimationCurve'||kind==='Gradient')return JSON.stringify(x)===JSON.stringify(y);
        return false;
    }
    function values(data){
        const result=Object.create(null);
        for(const [k,item] of Object.entries(data||{}))result[k]=S.decode(item);
        return result;
    }
    function asset(k){
        if(!k)return null;
        if(assets.has(k))return assets.get(k);
        const row=S.doc.graphAssets?.[k];
        if(!row)return null;
        const obj={$type:assetKind,$asset:true,name:row.name,key:k,row,
            fields:new Map(row.properties.map(p=>[p.name,p])),variants:[]};
        assets.set(k,obj);
        obj.defaults=values(row.defaults);
        for(const [key,item] of Object.entries(S.doc.graphs))if(item.asset===k)obj.variants.push(key);
        return obj;
    }
    function template(key){
        if(templates.has(key))return templates.get(key);
        const doc=S.doc.graphs[key];
        if(!doc)return null;
        const t={key,clip:doc.clip,silent:!!doc.silent,initial:doc.initial??'OnPlay',values:values(doc.values)};
        templates.set(key,t);
        return t;
    }
    function overrides(obj,set,names){
        const out=new Set(names||[]);
        if(obj&&!names)for(const [k,p] of obj.fields)
            if(!equal(p.kind,set[k],obj.defaults[k]))out.add(k);
        return out;
    }
    function attach(n,raw){
        const c=S.attach(n,kind),entry=S.doc.graphs[raw.key],obj=asset(raw.asset||entry?.asset);
        const t=template(raw.key);
        c.$enabled=raw.enabled!==false;
        c.pause=+!!raw.pause;c.playRate=raw.speed??1;c.startSeed=raw.seed||0;
        c.initialEventName=raw.initial??'OnPlay';
        c.initialEventID=raw.initialID??id(c.initialEventName);
        c.visualEffectAsset=obj;
        c.resetSeedOnPlay=+(raw.resetSeed!==false);
        c.releaseInstanceWhenDisabled=+!!raw.release;
        c.allowInstancing=+(raw.instancing!==false);
        c.values=Object.assign(Object.create(null),obj?.defaults,t?.values,raw.live||values(raw.values));
        const cfg={align:'Local',scale:'Hierarchy',frames:[{texture:t?.clip?.texture,uv:[0,0,1,1]}]};
        n.fx={n,c,cfg,key:raw.key,fallback:raw.fallback??raw.key,clip:t?.clip,graph:true,auto:raw.auto!==false,items:[],
            overrides:overrides(obj,c.values,raw.overrides),clock:0,count:0,enabled:false,stop:false};
    }
    function snapshot(f){
        const c=f.c,live=Object.create(null);
        for(const [key,val] of Object.entries(c.values))
            live[key]=typed(c.visualEffectAsset?.fields.get(key)?.kind,val);
        return {key:f.key,fallback:f.fallback,enabled:c.$enabled,asset:c.visualEffectAsset?.key,initial:c.initialEventName,
            initialID:c.initialEventID,auto:f.auto,pause:c.pause,speed:c.playRate,seed:c.startSeed,
            instancing:!!c.allowInstancing,resetSeed:!!c.resetSeedOnPlay,release:!!c.releaseInstanceWhenDisabled,
            overrides:[...f.overrides],live};
    }
    function add(n){
        if(n.kind||n.fx)throw S.exception('A renderer is already attached to '+n.name);
        n.parts=[{color:color(),transparent:true}];n.kind='VFX.VFXRenderer';n.visible=true;
        S.attach(n,n.kind);
        attach(n,{});enable(n,S.active(n));return n.fx.c;
    }
    function hide(f){
        active.delete(f);f.waiting=false;f.ended=f.repeated=false;f.advance=false;f.remainder=0;f.items.length=0;f.count=0;f.clock=0;
    }
    function show(f){
        const clip=f.clip,length=clip.frames.length*clip.seconds;
        if(f.clock>=length){
            if(!clip.loop||f.stop){hide(f);f.ended=true;return}
            f.repeated=true;
            const period=length+(clip.gap||0);
            f.clock=(f.clock-length)%period-(clip.gap||0);
        }
        if(f.clock<0){f.items.length=0;f.count=0;return}
        if(!f.items.length)f.items.push(f.quad);
        const idx=Math.min(clip.frames.length-1,Math.floor(f.clock/clip.seconds));
        f.cfg.frames[0].uv=clip.frames[idx];
        f.count=Math.max(0,clip.counts?.[idx]??1);
    }
    function play(f){
        hide(f);f.stop=false;
        const clip=f.clip;
        if(!f.c.$enabled||!S.active(f.n))return;
        // A graph can begin with a fully transparent state. Keep its
        // playback intent so the first visible override can begin, but
        // never report an active system based on a missing capture.
        if(!clip){f.waiting=true;return}
        f.clock=-(clip.delay||0);
        if(!f.quad)f.quad={p:v(...clip.center),spin:0,width:clip.size[0],height:clip.size[1],
            age:0,life:1,start:0,k:0,base:color()};
        active.add(f);show(f);
    }
    function enable(n,on){
        const f=n.fx;
        on=!!(on&&f.c.$enabled);
        if(f.enabled===on)return;
        f.enabled=on;
        if(!on)hide(f);
        else if(f.auto)play(f);
    }
    function advance(f,elapsed){
        if(!active.has(f)||!(elapsed>0&&Number.isFinite(elapsed)))return;
        f.clock+=elapsed;
        show(f);
    }
    function tick(){
        for(const f of active){
            if(f.n.dead){hide(f);continue}
            const c=f.c,info=c.visualEffectAsset?.row;
            if(c.pause&&!f.advance)continue;
            if((info?.culling&1)&&(!f.n.visible||f.n.forceRenderingOff||f.n.culled))continue;
            f.advance=false;
            const mode=info?.update??1;
            let dt=mode&2?S.time.unscaledDeltaTime:S.time.deltaTime;
            dt=Math.min(limit,dt);
            if(!(mode&1)){
                // Fixed-time sheets have no intermediate GPU side effects.
                // Coalesce N exact steps into the same final time sample.
                const t=f.remainder+dt;
                dt=Math.floor(t/step)*step;
                f.remainder=t-dt;
            }
            advance(f,dt*Math.max(0,c.playRate));
        }
    }
    function warnOnce(key,message){
        if(unmatched.has(key)||unmatched.size>=64)return;
        unmatched.add(key);S.adapter.log?.('PS513 '+message);
    }
    function choose(f){
        // Seek the corresponding capture without restarting the clock.
        // Parameter edits are visible when that combination was captured.
        const x=f.c,a=x.visualEffectAsset;
        if(!a)return;
        const accepts=t=>{
            if(!t||!t.clip&&!t.silent)return false;
            // OnStop suppresses automatic playback. Explicit Play still
            // consumes the same play sheet as an OnPlay-initialized graph.
            if(t.initial!==x.initialEventName&&
                !(x.initialEventName==='OnStop'&&t.initial==='OnPlay'))return false;
            for(const [key,p] of a.fields)if(!equal(p.kind,x.values[key],t.values[key]))return false;
            return true;
        };
        let row=template(f.key);
        if(!accepts(row)){
            row=null;
            for(const key of a.variants){
                const item=template(key);
                if(accepts(item)){row=item;break}
            }
        }
        if(!row){
            warnOnce('variant/'+a.key,'No capture for this state of '+a.name+'. Properties update, but playback uses the authored fallback.');
            row=template(f.fallback)||a.variants.map(template).find(t=>t.clip);
        }
        if(row?.key===f.key)return;
        const running=active.has(f)||f.waiting,elapsed=f.clock+(f.clip?.delay||0);
        f.key=row?.key;f.clip=row?.clip;
        f.cfg.frames[0].texture=f.clip?.texture;
        f.items.length=0;f.quad=null;
        if(running){
            const stop=f.stop;
            play(f);
            if(active.has(f)){f.stop=stop;f.clock+=elapsed;show(f)}
            else if(stop)f.waiting=false;
        }
    }
    function assign(f,a){
        const x=f.c,last=x.visualEffectAsset;
        if(last===a)return;
        hide(f);
        const next=Object.assign(Object.create(null),a?.defaults),keys=new Set();
        for(const k of f.overrides){
            const field=a?.fields.get(k),old=last?.fields.get(k);
            if(!field||field.type!==old?.type||field.dimension!==old.dimension)continue;
            next[k]=x.values[k];keys.add(k);
        }
        x.visualEffectAsset=a;
        x.values=next;
        f.overrides=keys;
        f.key=f.fallback=f.clip=f.quad=null;
        f.cfg.frames[0].texture=null;
        if(a){
            choose(f);
            if(f.enabled&&f.auto)play(f);
        }
    }
    function names(list,items){
        if(!list)throw S.exception('Expected a destination list','System.ArgumentNullException');
        S.collections.call('System.Collections.Generic.List`1','Clear',list,[]);
        for(const item of items||[])S.collections.addList(list,item);
    }
    function metadata(a,name,arg){
        if(name==='GetExposedProperties')
            return names(arg,a.row.properties.map(p=>({$type:'VFX.VFXExposedProperty',$struct:true,name:p.name,type:p.type})));
        if(name==='GetEvents')return names(arg,a.row.events);
        const field=a?.fields.get(keyOf(arg));
        if(name==='GetTextureDimension')return field?.dimension??-1;
        if(name==='GetExposedSpace')return field?.space??-1;
        throw Error('Unsupported effect asset query '+name);
    }
    function manager(name,arg){
        switch(name){
            case 'GetComponents':return S.nodes.filter(n=>n.fx?.graph&&n.fx.enabled&&!n.dead&&!n.prefab).map(n=>n.fx.c);
            case 'get_fixedTimeStep':return step;
            case 'set_fixedTimeStep':if(Number.isFinite(arg)&&arg>0)step=arg;return;
            case 'get_maxDeltaTime':return limit;
            case 'set_maxDeltaTime':if(Number.isFinite(arg)&&arg>0)limit=arg;return;
        }
        throw Error('Unsupported VFX manager call '+name);
    }
    function zero(type){
        switch(type){
            case 'Vector2':return M.v2();
            case 'Vector3':return v();
            case 'Vector4':return M.q(0,0,0,0);
            case 'Matrix4x4':return S.values.zero('Matrix4x4');
            case 'AnimationCurve':case 'Gradient':case 'Mesh':case 'Texture':case 'SkinnedMeshRenderer':return null;
            default:return 0;
        }
    }
    function property(f,name,arg,b){
        const k=keyOf(arg),c=f.c,obj=c.visualEffectAsset,field=obj?.fields.get(k);
        if(name==='ResetOverride'){
            if(field&&f.overrides.delete(k)){
                c.values[k]=obj.defaults[k];
                choose(f);
            }
            return;
        }
        const type=name.slice(3),op=name.slice(0,3);
        if(op==='Set'&&b==null&&['Texture','Mesh','Gradient','AnimationCurve'].includes(type))
            throw S.exception('A '+type+' is required','System.ArgumentNullException');
        const found=field?field.kind===type:!obj&&Object.prototype.hasOwnProperty.call(c.values,k);
        if(op==='Has')return +found;
        if(!found){
            warnOnce('field/'+obj?.key+'/'+k+'/'+type,'No '+type+' property '+k+' in '+(obj?.name||'this effect')+'.');
            return op==='Get'?zero(type):undefined;
        }
        if(op==='Get')return typed(type,c.values[k]??zero(type));
        if(op!=='Set')throw Error('Unsupported effect property '+name);
        if(type==='Texture'&&field?.dimension>0&&field.dimension!==(b.dimension??2)){
            warnOnce('shape/'+obj.key+'/'+k,'Texture dimension mismatch for '+k+'.');
            return;
        }
        f.overrides.add(k);
        if(equal(type,c.values[k],b))return;
        c.values[k]=typed(type,b);
        choose(f);
    }
    const spawnType='VFX.VFXSpawnerState';
    const spawnFields=['loopState','newLoop','spawnCount','deltaTime','totalTime','delayBeforeLoop',
        'loopDuration','delayAfterLoop','loopIndex','loopCount'];
    function restoreSpawn(row,out){
        if(!out)out={$type:spawnType};
        if(out.$disposed)throw S.exception('The spawner state is disposed.','System.ObjectDisposedException');
        if(!row)throw S.exception('No spawner snapshot in this bake.','System.NotSupportedException');
        for(let i=0;i<spawnFields.length;i++){
            const t=row[i];
            out[spawnFields[i]]=t==='+'?Infinity:t==='-'?-Infinity:t==='?'?NaN:+t;
        }
        return out;
    }
    function spawner(x,name,a){
        // A reusable destination starts idle. Only a snapshot populated by
        // GetSpawnSystemInfo describes an actual graph.
        if(name==='.ctor')return restoreSpawn([0,false,0,0,0,0,'+',0,0,-1]);
        if(name==='Dispose'){x.$disposed=true;return}
        if(x.$disposed)throw S.exception('The spawner state is disposed.','System.ObjectDisposedException');
        if(name==='get_playing')return +(x.loopState===2);
        if(name==='set_playing'||name==='set_loopState'){
            let phase=name==='set_playing'?(a?2:0):a;
            // A phase with no duration is crossed immediately. The end
            // of a loop can advance once, even on an infinite loop with
            // all three durations set to zero.
            if(phase===1&&x.delayBeforeLoop<=0)phase=2;
            if(phase===2&&x.loopDuration<=0)phase=3;
            // The snapshot may cross one loop boundary per simulation
            // tick. Further writes can select a phase but cannot cause
            // an unbounded cascade of zero-duration loops in that tick.
            if(phase===3&&x.delayAfterLoop<=0&&!x.newLoop){
                x.loopIndex++;
                const next=x.loopCount<0||x.loopIndex<x.loopCount;
                if(next)x.newLoop=1;
                // With no delay a positive-duration loop can begin
                // immediately. An empty loop defers the next transition.
                phase=next?(x.delayBeforeLoop<=0&&x.loopDuration>0?2:1):0;
            }
            x.loopState=phase;
            return;
        }
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_'))x[name.slice(4)]=a;
    }
    function counters(f){
        const clip=f.clip,track=clip?.counters;
        if(!track)return null;
        const live=active.has(f);
        // Initial state precedes the first 4-step sample. A gap before a
        // repeated burst is part of the end of the last loop, not its lead.
        const t=!live?0:(clip.delay||0)+f.clock+
            (f.repeated&&f.clock<0?clip.seconds*clip.frames.length+(clip.gap||0):0);
        let sample=f.ended?Infinity:Math.max(0,Math.floor(t/clip.seconds+1e-6));
        for(const [length,row] of track.runs){
            if(sample<length)return row;
            sample-=length;
        }
        return track.runs[track.runs.length-1]?.[1];
    }
    function system(f,name,key,args){
        const particle=name==='GetParticleSystemInfo',track=f.clip?.counters,frame=counters(f);
        const label=keyOf(key),id=(particle?track?.particles:track?.spawn)?.indexOf(label);
        if(!frame||id==null)throw S.exception('Bake system counters for '+label+'.','System.NotSupportedException');
        if(id<0)throw S.exception('No '+(particle?'particle':'spawn')+' system '+label+'.','System.ArgumentException');
        const row=frame[2+id+(particle?0:track.particles.length)];
        if(!particle){
            if(args.length===1)return restoreSpawn(row);
            if(!args[1])throw S.exception('spawnState','System.ArgumentNullException');
            restoreSpawn(row,args[1]);return;
        }
        const bounds=S.values.decode('Bounds',[row[3],row[4],row[5],row[6]*2,row[7]*2,row[8]*2]);
        return {$type:'VFX.VFXParticleSystemInfo',$struct:true,aliveCount:row[0],capacity:row[1],sleeping:+row[2],bounds};
    }
    function call(type,name,x,args){
        const [a,b]=args;
        if(type===assetKind)return metadata(x,name,a);
        if(type===spawnType)return spawner(x,name,a);
        if(type==='VFX.VFXManager')return manager(name,a);
        const f=x.$node.fx,obj=x.visualEffectAsset;
        switch(name){
            case 'get_aliveParticleCount':return active.has(f)?counters(f)?.[1]??f.count:0;
            case 'get_culled':return +(!f.enabled||!f.n.visible||!!f.n.forceRenderingOff||!!f.n.culled);
            case 'set_visualEffectAsset':return assign(f,a);
            case 'set_initialEventID':
            case 'set_initialEventName':
                x.initialEventName=keyOf(a);
                x.initialEventID=typeof a==='number'?a:id(a);
                f.auto=x.initialEventName==='OnPlay'||x.initialEventName!=='OnStop'&&!!obj?.row.events?.includes(x.initialEventName);
                choose(f);return;
            case 'AdvanceOneFrame':if(x.pause&&active.has(f))f.advance=true;return;
            case 'Simulate':
                // Advance the finite sheet in constant time even for a
                // large step count. Manual simulation also works on pause.
                return advance(f,a*(b===undefined?1:b>>>0));
            case 'HasSystem':return +!!obj?.row.systems?.includes(keyOf(a));
            case 'HasAnySystemAwake':return +(active.has(f)&&(counters(f)?.[0]??true));
            case 'GetParticleSystemInfo':case 'GetSpawnSystemInfo':return system(f,name,a,args);
            case 'GetSystemNames':return names(a,obj?.row.systems);
            case 'GetParticleSystemNames':return names(a,obj?.row.particles);
            case 'GetOutputEventNames':return names(a,obj?.row.output);
            case 'GetSpawnSystemNames':return names(a,obj?.row.spawn);
            case 'GetTextureDimension':return metadata(obj,name,a);
            case 'Reinit':
                if(f.auto||!obj&&f.key)play(f);
                else hide(f);
                return;
            case 'Stop':case 'Play':case 'SendEvent':{
                const key=name==='SendEvent'?keyOf(a):'On'+name;
                if(key==='OnStop'){
                    f.stop=true;
                    if(f.waiting||f.clock<0)hide(f);
                }else if(key==='OnPlay'||key===x.initialEventName)play(f);
                else if(obj?.row.events?.includes(key))
                    warnOnce('event/'+obj.key+'/'+key,'Event '+key+' needs a separate effect capture.');
                return;
            }
        }
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_')){x[name.slice(4)]=a;return}
        return property(f,name,a,b);
    }
    function needsBackdrop(){
        for(const f of active)if(f.clip.flow&&f.items.length&&f.n.visible&&!f.n.forceRenderingOff&&!f.n.culled)return true;
        return false;
    }
    return {attach,add,asset,snapshot,enable,tick,call,needsBackdrop,release:n=>hide(n.fx)};
}

// The first time a short or frequently repeated effect becomes visible
// can be the same frame its input is released. Prepare small sheets before
// that frame without creating a visible emitter or advancing its clock.
// Demand loads still run immediately. Mipmaps/driver memory are extra.
function polyGraphWarmup(doc,backdrop,start,resident){
    const plans=[];
    for(const row of Object.values(doc.graphs||{})){
        const clip=row.clip;
        if(!clip?.texture)continue;
        const sources=backdrop&&clip.flow?[clip.texture,clip.flow]:[clip.texture];
        const ids=Array.from(new Set(sources)),bytes=[];
        for(const id of ids){
            const m=doc.textureInfo?.[id];
            if(!m||!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width<1||m.height<1||!doc.textures?.[m.image||id])break;
            bytes.push(m.width*m.height*4);
        }
        if(bytes.length!==ids.length)continue;
        const size=bytes.reduce((a,b)=>a+b,0);
        const priority=clip.loop&&size<=1024*1024?0:!clip.loop?1:2;
        plans.push({ids,bytes,size,priority});
    }
    plans.sort((a,b)=>a.priority-b.priority||a.size-b.size);
    let remaining=6*1024*1024,index=0,pending=0;
    const ready=new Set(),queue=[];
    function tick(){
        while(index<plans.length){
            const plan=plans[index++];
            const cost=plan.ids.reduce((sum,id,i)=>ready.has(id)||resident(id)?sum:sum+plan.bytes[i],0);
            if(cost>remaining)continue;
            remaining-=cost;
            for(const id of plan.ids)if(!ready.has(id)&&!resident(id)){
                queue.push(id);ready.add(id);
            }
        }
        // At most one background submission per display frame and two
        // in flight. Skip sheets the foreground renderer requested first.
        if(pending<2)while(queue.length){
            const id=queue.shift();
            if(resident(id))continue;
            pending++;
            start(id,()=>{pending--});
            break;
        }
        return queue.length>0;
    }
    return tick;
}
