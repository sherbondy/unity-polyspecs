// The Animation component has independently enabled states, not an
// Animator controller. Keep playback on each instance and share only the
// immutable samples of each asset.
function polyLegacyAnimation(M,S,tools){
    const {bindClip,poseAt,assign,relative,contribute,tween,events,hasEvents,rest}=tools;
    const {clamp,v,vec,scale}=M;
    const fail=message=>{throw S.exception('Animation: '+message)};
    const finite=x=>Number.isFinite(x)?x:fail('Expected a finite value');
    const find=(c,name)=>c.states.find(h=>h.state.name===name);
    const valid=x=>x&&!x.$dead;
    const active=c=>c.states.some(h=>h.state.enabled);
    const data=(clip,c)=>bindClip(clip.$clipData,c,id=>c.remap?.[id]||id);
    function make(c,asset,state={},binding=null){
        const st={speed:1,layer:0,blendMode:0,weight:0,name:asset.name,
            wrap:asset.wrapMode||c.wrap||0,...state,enabled:false,first:true,time:0};
        const handle={$type:'AnimationState',owner:c,state:st,clip:asset,binding:binding||data(asset,c)};
        return handle;
    }
    function prepare(c,d){
        const layer=d.layers[0];
        c.wrap=d.wrap||0;
        c.auto=d.auto??!!d.play;
        c.layers=[];
        c.states=layer.states.map(st=>{
            const clip=c.asset.clips[st.motion];
            return make(c,clip,st,c.clips[st.motion]);
        });
        c.$sequence=()=>c.states.slice();
        c.pending=[];c.sync=new Set();
        c.legacyCull=d.legacyCull||0;
        c.culling=c.legacyCull?2:0;
        c.localCenter=d.localCenter||[0,0,0];
        c.localSize=d.localSize||[0,0,0];
        const initial=c.states[layer.initial];
        c.defaultClip=d.defaultClip?S.clipPlayer.asset(d.defaultClip):initial?.clip||null;
        if(initial&&d.play){
            const st=initial.state;
            st.weight=1;st.enabled=true;
            // Scene-authored autoplay starts at the first animation update.
            st.justEnabled=false;
        }
        c.playing=active(c);
    }
    function reset(h,stop=false){
        const st=h.state;
        st.time=0;st.first=true;
        if(stop){
            st.enabled=false;
            st.fade=null;st.tail=0;st.finalFrame=false;st.end=false;
        }
    }
    function remove(c,h){
        if(!h)return;
        const at=c.states.indexOf(h);
        if(at<0)return;
        c.pending=c.pending.filter(p=>p.handle!==h);
        c.states.splice(at,1);
        reset(h,true);h.$dead=true;
        c.playing=active(c)||c.pending.length>0;
    }
    function register(c,args){
        const [source,name,first,last,loop]=args;
        if(!source)throw S.exception('clip','System.ArgumentNullException');
        if(name==null)throw S.exception('newName','System.ArgumentNullException');
        if(!source.legacy)fail('AddClip requires a legacy AnimationClip.');
        const clip=S.clipPlayer.edits.split(source,name,first,last,!!loop);
        const h=make(c,clip);
        const old=find(c,name),i=c.states.indexOf(old);
        if(old){remove(c,old);c.states.splice(i,0,h)}
        else c.states.push(h);
    }
    function blendTo(h,to,duration,stop){
        const st=h.state;
        if(!stop)st.tail=duration;
        if(duration>0&&(stop||st.weight!==to))st.fade={rate:Math.fround((to-st.weight)/duration),to,stop};
        else{
            st.weight=to;st.fade=null;
            if(stop)reset(h,true);
        }
    }
    function activate(h,fade,mode,weight=1,independent=false){
        const c=h.owner,st=h.state;
        if(!independent)for(const other of c.states){
            if(other===h||other.state.layer!==st.layer&&mode!==4)continue;
            if(other.state.enabled){
                if(!other.state.end&&(!fade||!other.state.fade?.stop))blendTo(other,0,fade,true);
            }
            else if(!fade)other.state.weight=0;
        }
        if(!st.enabled){
            st.enabled=true;st.first=st.justEnabled=true;
            if(fade>0&&!independent)st.weight=0;
        }
        st.finalFrame=st.end=false;
        blendTo(h,weight,fade,weight===0);
        c.playing=true;
    }
    function pending(c){
        while(c.pending.length){
            const p=c.pending[0],h=p.handle;
            if(!valid(h)){c.pending.shift();continue}
            for(const other of c.states){
                const st=other.state;
                if(!st.enabled||st.layer!==h.state.layer&&p.mode!==4)continue;
                if(st.end)continue;
                if(wrapping(other)!==1||st.speed<=0||other.clip.length-st.time>p.fade+1e-7)return;
            }
            c.pending.shift();
            activate(h,p.fade,p.mode);
            // Its first sample belongs to this update. Do not spend the
            // following frame at time zero again.
            h.state.justEnabled=false;
            const clip=binding(h);
            if(h.clip.length>0&&hasEvents(clip)){
                const now=h.state.time/h.clip.length;
                signal(h,clip,now,now,true);
                h.state.first=false;
            }
            return;
        }
    }
    function enqueue(c,source,duration,queue,mode){
        if(!source)return null;
        const src=source.state;
        const h=make(c,source.clip,{name:src.name+' - Queued Clone',layer:src.layer,speed:src.speed,
            wrap:src.wrap,blendMode:src.blendMode,weight:src.weight},source.binding);
        h.queued=true;
        if(src.mask)h.state.mask=new Map(src.mask);
        c.states.splice(c.states.indexOf(source),0,h);
        if(queue===2)activate(h,duration,mode);
        else c.pending.push({handle:h,fade:duration,mode});
        c.playing=true;
        return h;
    }
    function includes(st,n){
        if(!st.mask?.size)return true;
        if(st.mask.has(n))return true;
        for(let p=S.map[n.parent];p;p=S.map[p.parent])if(st.mask.get(p))return true;
        return false;
    }
    function binding(h){
        const raw=h.clip.$clipData;
        if(h.binding.revision!==raw.revision)h.binding=data(h.clip,h.owner);
        return h.binding;
    }
    const wrapping=h=>h.state.wrap||(h.clip.isLooping?2:1);
    const phase=(h,t)=>{
        const mode=wrapping(h);
        if(mode===2)return t-Math.floor(t);
        if(mode!==4)return clamp(t);
        const u=t-2*Math.floor(t/2);
        return u>1?2-u:u;
    };
    function sync(c,step){
        if(!c.sync.size)return null;
        const clocks=new Map();
        for(const h of c.states){
            const st=h.state;
            if(!c.sync.has(st.layer)||!st.enabled||!h.clip.length||!(st.weight>0))continue;
            let x=clocks.get(st.layer);
            if(!x)clocks.set(st.layer,x={sum:0,time:0});
            const weight=st.weight;
            x.sum+=weight;
            const delta=st.justEnabled?0:step*st.speed;
            x.time+=weight*(st.time+delta)/h.clip.length;
        }
        for(const [layer,x] of clocks)clocks.set(layer,x.time/x.sum);
        return clocks;
    }
    function signal(h,k,from,to,first){
        const c=h.owner,mode=wrapping(h),context={legacy:h};
        if(mode!==4)return events(c,k,from,to,mode===2,first,Infinity,context);
        // At each reflection the endpoint belongs to the incoming arc.
        let a=from;
        do{
            const b=to>from?Math.min(to,Math.floor(a)+1):Math.max(to,Math.ceil(a)-1);
            events(c,k,phase(h,a),phase(h,b),false,first,Infinity,context);
            if(a===b)break;
            first=false;a=b;
            if(a!==to)S.step(1);
        }while(a!==to&&valid(h)&&h.state.enabled);
    }
    function step(h,dt,synced){
        const st=h.state,length=h.clip.length;
        const delta=st.justEnabled?0:dt;
        st.justEnabled=false;
        const old=st.time;
        st.time=Math.fround(synced==null?old+delta*st.speed:synced*length);
        // A one-shot started with a fade also has a release. Unity
        // arms it when the remaining clip time drops below the fade.
        if(st.tail>0&&wrapping(h)===1){
            const remaining=st.speed<0?st.time:length-st.time;
            if(remaining<st.tail){
                const from=st.weight;
                st.fade={rate:Math.fround(-from/st.tail),to:0,stop:true};
                st.weight=Math.fround(from*Math.max(0,remaining)/st.tail);
                st.tail=0;
            }
        }
        const f=st.fade;
        if(f){
            const next=Math.fround(st.weight+Math.fround(f.rate*Math.abs(delta)));
            if(f.stop&&(next<0||!f.rate&&delta)){
                // The component evaluates a final frame as it releases a
                // state. A queued clone is removed at this point instead.
                if(h.queued){reset(h,true);return}
                st.finalFrame=true;
                st.end=true;
                st.weight=0;
            }else if(!f.stop&&(f.rate>=0?next>=f.to:next<=f.to)){
                st.weight=f.to;
                st.fade=null;
            }else st.weight=next;
        }
        if(!Number.isFinite(st.time))fail('Invalid state time');
        const clip=binding(h),first=st.first;
        st.first=false;
        if(length>0&&hasEvents(clip))signal(h,clip,old/length,st.time/length,first);
        if(valid(h)&&st.enabled&&wrapping(h)===1&&dt>0&&
           (st.speed>0&&st.time>length||st.speed<0&&st.time<0)){
            st.end=true;st.finalFrame=!h.queued;
        }
    }
    // Resolve each property separately. A higher layer can consume only
    // part of the available weight. A single contributing state receives
    // full influence when there is no other clip on that property.
    function mix(c,slots,out){
        for(const id in slots){
            const group=slots[id],p=group.prop;
            if(p.n.dead)continue;
            let value,used=0;
            for(let i=0;i<group.frames.length;){
                const layer=group.frames[i].layer;
                let layerPose,sum=0;
                do{
                    const f=group.frames[i++];
                    sum+=f.weight;
                    layerPose=tween(p,layerPose,f.value,f.weight/sum);
                }while(i<group.frames.length&&group.frames[i].layer===layer);
                const weight=(1-used)*Math.min(1,sum);
                if(weight>0)value=tween(p,value,layerPose,weight/(used+weight));
                used+=weight;
                if(used>=1)break;
            }
            if(value===undefined)value=p.channel?p.channel():rest(p.n,p.key);
            for(const f of group.additive)value=contribute(p,value,relative(p,f.value,f.base),f.weight);
            if(out)out[id]=value;
            else assign(p,value);
        }
    }
    function update(c,dt,out=null,manual=false){
        const snapshot=c.states.slice();
        if(!manual){
            const times=sync(c,dt);
            for(const h of snapshot)if(valid(h)&&h.state.enabled)
                step(h,dt,times?.get(h.state.layer));
            pending(c);
        }
        const slots=Object.create(null);
        const live=c.states.filter(h=>valid(h)&&h.state.enabled&&(h.state.weight>1e-7||h.state.finalFrame))
            .sort((a,b)=>b.state.layer-a.state.layer);
        for(const h of live){
            if(h.clip.$dead)continue;
            const k=binding(h),st=h.state;
            const at=k.time>0?phase(h,st.time/k.time):0;
            const pose=poseAt(k,at,{});
            const base=st.blendMode===1?tools.reference(k,0):null;
            for(const id in pose){
                const p=c.props[id];
                if(!p||!includes(st,p.n))continue;
                const g=slots[id]||(slots[id]={prop:p,frames:[],additive:[]});
                // The last sample still writes a final pose when this was
                // the only clip. With other clips, its residual influence
                // in Unity is roughly one part in ten thousand.
                const f={layer:st.layer,value:pose[id],weight:st.finalFrame?1e-4:st.weight};
                if(base){f.base=base[id];g.additive.push(f)}
                else g.frames.push(f);
            }
        }
        mix(c,slots,out);
        if(manual)return;
        for(const h of snapshot){
            if(!valid(h))continue;
            if(h.state.end){h.state.end=false;reset(h,true)}
            if(h.queued&&!h.state.enabled&&!c.pending.some(p=>p.handle===h))remove(c,h);
        }
        c.playing=active(c)||c.pending.length>0;
    }
    function stateCall(h,name,args){
        if(!valid(h)||h.owner.$dead)throw S.exception('Missing AnimationState','UnityEngine.MissingReferenceException');
        const [a,b]=args,st=h.state,c=h.owner,length=h.clip.length;
        switch(name){
            case 'get_clip':return h.clip;
            case 'get_length':return length;
            case 'get_wrapMode':return st.wrap;
            case 'set_wrapMode':st.wrap=a;return;
            case 'get_normalizedTime':return length?st.time/length:0;
            case 'get_normalizedSpeed':return length?st.speed/length:0;
            case 'set_normalizedSpeed':st.speed=finite(a*length);return;
            case 'get_enabled':return +st.enabled;
            case 'set_enabled':
                if(!!a!==st.enabled){
                    st.enabled=!!a;st.first=st.justEnabled=!!a;
                    st.fade=null;st.tail=0;st.end=st.finalFrame=false;
                    c.playing=active(c)||c.pending.length>0;
                }
                return;
            case 'set_time':case 'set_normalizedTime':
                st.time=finite(name==='set_time'?a:length*a);
                st.end=false;st.first=true;
                return;
            case 'set_speed':case 'set_weight':st[name.slice(4)]=finite(a);return;
            case 'set_layer':
                st.layer=a;c.states.sort((x,y)=>y.state.layer-x.state.layer);return;
            case 'set_name':case 'set_blendMode':st[name.slice(4)]=a;return;
            case 'AddMixingTransform':case 'RemoveMixingTransform':{
                if(!a?.$node)throw S.exception('mix','System.ArgumentNullException');
                if(!st.mask)st.mask=new Map();
                if(name==='AddMixingTransform')st.mask.set(a.$node,b===undefined||!!b);
                else st.mask.delete(a.$node);
                return;
            }
            case 'get_layer':case 'get_weight':case 'get_time':case 'get_speed':case 'get_name':case 'get_blendMode':return st[name.slice(4)];
            default:fail('Unsupported state method '+name);
        }
    }
    function call(c,name,args){
        const [a,b,d,e]=args;
        switch(name){
            case 'get_isPlaying':return +active(c);
            case 'IsPlaying':return +!!find(c,a)?.state.enabled;
            case 'get_Item':return find(c,a)||null;
            case 'get_clip':return c.defaultClip;
            case 'set_clip':c.defaultClip=a;return;
            case 'GetClip':return find(c,a)?.clip||null;
            case 'GetClipCount':return c.states.reduce((total,h)=>total+(h.queued?0:1),0);
            case 'GetEnumerator':return {$enumerator:true,values:c.states,index:-1,version:0};
            case 'AddClip':return register(c,args);
            case 'RemoveClip':{
                const h=typeof a==='string'?find(c,a):c.states.find(h=>h.clip===a);
                if(h)remove(c,h);
                else S.adapter.log?.('Animation clip missing on '+c.$node.name);
                return;
            }
            case 'get_wrapMode':return c.wrap;
            case 'set_wrapMode':
                c.wrap=a;
                for(const item of c.states)item.state.wrap=a;
                return;
            case 'get_playAutomatically':return +c.auto;
            case 'set_playAutomatically':c.auto=!!a;return;
            case 'get_animateOnlyIfVisible':return +!!c.legacyCull;
            case 'set_animateOnlyIfVisible':c.legacyCull=a?1:0;c.culling=a?2:0;return;
            case 'get_cullingType':return c.legacyCull;
            case 'set_cullingType':c.legacyCull=a;c.culling=a?2:0;return;
            case 'get_localBounds':return S.clipPlayer.edits.bounds(vec(c.localCenter),vec(c.localSize));
            case 'set_localBounds':{
                const size=a.size||scale(a.extents,2);
                c.localCenter=[a.center.x,a.center.y,a.center.z];
                c.localSize=[size.x,size.y,size.z];
                return;
            }
            case 'Sample':return update(c,0,null,true);
            case 'Play':case 'CrossFade':case 'Blend':{
                const named=typeof a==='string';
                const h=named?find(c,a):c.states.find(h=>h.clip===c.defaultClip);
                if(!h)return name==='Play'?0:undefined;
                if(name!=='Blend'){
                    const mode=name==='CrossFade'?d??0:named?b??0:a??0;
                    c.pending=c.pending.filter(p=>mode!==4&&p.handle.state.layer!==h.state.layer);
                }
                if(name==='Blend')activate(h,d??.3,0,b??1,true);
                else if(name==='CrossFade')activate(h,b??.3,d??0);
                else activate(h,0,named?b??0:a??0);
                return name==='Play'?1:undefined;
            }
            case 'PlayQueued':return enqueue(c,find(c,a),0,b??0,d??0);
            case 'CrossFadeQueued':return enqueue(c,find(c,a),Math.max(0,b??.3),d??0,e??0);
            case 'Stop':case 'Rewind':{
                if(name==='Stop')c.pending=c.pending.filter(p=>a!=null&&p.handle.state.name!==a);
                for(const h of c.states)if(a==null||h.state.name===a)reset(h,name==='Stop');
                c.playing=active(c)||c.pending.length>0;
                return;
            }
            case 'SyncLayer':c.sync.add(a);return;
            default:fail('Unsupported component method '+name);
        }
    }
    return {call,stateCall,prepare,update};
}
