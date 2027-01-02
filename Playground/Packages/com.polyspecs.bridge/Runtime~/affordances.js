// XRI 3.x state providers and receiver themes. Each provider samples only
// after interactor arbitration. A material block preserves other properties
// even when two receivers update the same submesh in one frame.
function polyAffordances(M,S){
    const {v,color,scale,copy,clamp}=M;
    const providers=new Set(),receivers=new Set();
    const active=c=>!!c?.$enabled&&!c.$node.dead&&S.active(c.$node);
    function state(index,amount){
        const step=Math.floor(clamp(amount)*255);
        return {$type:'XR.Interaction.Toolkit.AffordanceSystem.State.AffordanceStateData',$struct:true,
            stateIndex:index,stateTransitionIncrement:step,stateTransitionAmountFloat:step/255};
    }
    function publish(c,value){
        const signal=c.currentAffordanceStateData,last=signal.Value;
        if(last.stateIndex===value.stateIndex&&last.stateTransitionIncrement===value.stateTransitionIncrement)return;
        c.revision++;S.reactive.set(signal,value);
    }
    function attach(n,list){
        n.responses=list.map(data=>{
            const c=n.components[data.type]?{$type:data.type,$node:n}:S.attach(n,data.type);
            c.$enabled=data.enabled;c.role=data.role;
            if(data.role==='pointer'||data.role==='target'){
                c.revision=1;c.currentAffordanceStateData=S.reactive.variable(state(0,0));
                providers.add(c);
            }else if(data.role!=='block')receivers.add(c);
            return c;
        });
    }
    function hydrate(n,remap){
        n.responses.forEach((c,i)=>{
            const {signals,type,enabled,...data}=n.raw.responses[i];
            Object.assign(c,S.decode(data,remap));
            if(c.role==='pointer'||c.role==='target'){
                c.$receiver=c.implicitReceiver||(c.role==='pointer'?c.interactorSource:c.interactableSource)||null;
                if(!c.$receiver)c.$enabled=false;
            }
            if(!signals)return;
            c.events={valueUpdated:S.listeners(signals,remap)};
            c.valueUpdated={signals:c.events,key:'valueUpdated'};
            if(c.states&&['vector','color'].includes(c.role)){
                const value=c.role==='vector'?v:color;
                c.states=c.states.map(pair=>pair.map(x=>value(...x)));
            }
        });
    }
    function dispose(n){
        for(const c of n.responses){providers.delete(c);receivers.delete(c)}
    }
    const click=(mode,before,now)=>before!==now&&mode===(now?1:2);
    // The inspector source survives temporary rebindings (e.g. a teleport
    // anchor borrowing its volume's feedback). Unbinding stops updates and
    // leaves the last published state in place.
    function bind(c,obj){
        const owner=obj?.$node;
        const valid=!!owner&&!owner.dead&&(c.role==='pointer'?owner.pointer:owner.target)===obj;
        c.$receiver=valid?obj:null;
        c.selected=false;c.activated=false;c.pulse=null;c.lastIndex=null;
        refresh(c,0);
        return +valid;
    }
    function refresh(c,dt){
        if(!active(c))return;
        const pointer=c.role==='pointer',x=c.$receiver;
        if(!x)return;
        let hover=false,select=false,activated=false,priority=false,strength=0;
        const live=active(x);
        if(live&&pointer){
            if(!c.ignoreXRInteractionEvents){
                hover=!!x.hovered;select=!!x.selected;activated=!!x.activated;
                if(x.hovered)strength=S.feedback.strength(x.hovered,x);
                if(x.selected)strength=Math.max(strength,S.feedback.strength(x.selected,x));
            }
            for(const slot of S.ui?.slots||[])if(slot.owner===x){
                if(!c.ignoreUGUIHover&&slot.hit)hover=true;
                if(!c.ignoreUGUISelect&&slot.capture)select=true;
            }
        }else if(live){
            select=!!x.selectors?.length;
            hover=!!x.hovers?.length;
            for(const p of x.selectors||[])strength=Math.max(strength,S.feedback.strength(x,p));
            for(const p of x.hovers||[]){
                if(p.activated===x)activated=true;
                if(p.priorityTarget===x&&!c.ignoreHoverPriorityEvents)priority=true;
                strength=Math.max(strength,S.feedback.strength(x,p));
            }
            if(select&&x.selectors.some(p=>p.activated===x))activated=true;
        }
        if(!live)c.pulse=null;
        else if(c.clickAnimationDuration>0){
            if(!c.ignoreActivateEvents&&click(c.activateClickAnimationMode,!!c.activated,activated))c.pulse={index:5,time:0};
            else if(!c.ignoreSelectEvents&&click(c.selectClickAnimationMode,!!c.selected,select))c.pulse={index:4,time:0};
        }
        c.selected=select;c.activated=activated;
        if(c.pulse){
            const t=c.pulse.time/c.clickAnimationDuration;
            if(t<=1){
                c.pulse.time+=dt;
                return publish(c,state(c.pulse.index,c.clickAnimationCurve?S.curves.evaluate(c.clickAnimationCurve,t):t));
            }
            c.pulse=null;
        }
        const index=!live?0:activated&&!c.ignoreActivateEvents?5:
            (pointer||!activated)&&select&&!c.ignoreSelectEvents?4:
            (pointer||!activated&&!select)&&hover&&!c.ignoreHoverEvents?(priority?3:2):
            !pointer&&!activated&&!select&&!hover&&x.focusing?.length&&!c.ignoreFocusEvents?6:
            pointer&&x.blocked?0:1;
        const amount=index>=2&&index<=4?strength:1;
        if(c.lastIndex!==index||c.lastStep!==Math.floor(clamp(amount)*255)){
            c.lastIndex=index;c.lastStep=Math.floor(clamp(amount)*255);publish(c,state(index,amount));
        }
    }
    function mix(a,b,t){
        if(t===1)return b;
        if(t===0)return a;
        const f=(a,b)=>a+(b-a)*t;
        if(typeof a==='number')return f(a,b);
        if(a.r!==undefined)return color(f(a.r,b.r),f(a.g,b.g),f(a.b,b.b),f(a.a,b.a));
        return v(f(a.x,b.x),f(a.y,b.y),f(a.z,b.z));
    }
    const part=c=>{
        const helper=c.materialPropertyBlockHelper;
        const n=helper?.rendererTarget?.$node;
        return (n?.slots||n?.parts)?.[Math.max(0,helper.materialIndex)];
    };
    const method=(c,name)=>S.doc.types?.[c.$type]?.['$'+name];
    function capture(c){
        if(c.role==='scale'){
            const n=c.transformToScale?.$node;
            if(!c.scale0)c.scale0=copy(n?.s||v(1,1,1));
            return 1;
        }
        if(c.role==='shape')return c.skinnedMeshRenderer?.$node.morph?.weights[c.blendShapeIndex]??0;
        const id=method(c,'GetCurrentValueForCapture');
        if(id!=null)return S.run(id,[c]);
        const p=part(c);
        if(p){
            const initial=S.visual.property(p,c.colorPropertyName||c.floatPropertyName);
            if(initial!==undefined)return copy(initial);
        }
        return c.role==='vector'?v():c.role==='color'?color(0,0,0,0):0;
    }
    function apply(c,value){
        const n=c.transformToScale?.$node,skin=c.skinnedMeshRenderer?.$node;
        if(n&&!n.dead)n.s=scale(c.scale0,value);
        if(skin?.morph&&!skin.dead)S.morphs.set(skin,c.blendShapeIndex,value);
        const h=c.materialPropertyBlockHelper,target=h?.rendererTarget?.$node;
        if(target&&!target.dead)S.visual.writeSlot(target,Math.max(0,h.materialIndex),c.colorPropertyName||c.floatPropertyName,value);
        const id=method(c,'OnAffordanceValueUpdated');
        if(id!=null)S.run(id,[c,copy(value)]);
        else S.signal(c,'valueUpdated',[copy(value)]);
    }
    function target(c,s){
        if(c.replaceIdleStateValueWithInitialValue&&s.stateIndex===1)return c.initial;
        const pair=c.states?.[s.stateIndex]||c.states?.[1];
        if(!pair)return c.initial;
        const t=s.stateTransitionAmountFloat;
        const goal=mix(pair[0],pair[1],c.curve?S.curves.evaluate(c.curve,t):t);
        if(c.blend===1){
            const base=c.initial,k=c.amount;
            return color(base.r+k*goal.r,base.g+k*goal.g,base.b+k*goal.b,base.a+k*goal.a);
        }
        if(c.blend===2)return mix(c.initial,goal,c.amount);
        return goal;
    }
    function cue(c,next){
        const last=c.lastIndex||0;
        if(last===next)return;
        c.lastIndex=next;
        const play=clip=>{
            if(clip&&active(c.audioSource))S.call('AudioSource','PlayOneShot',c.audioSource,[clip,1]);
        };
        // Mirror XRI 3.7 transition suppression. Releasing to hover
        // does not replay the cue for entering hover.
        if(last===4&&next===2)return;
        if(!(last===4&&next===5))play(c.states[last]?.[1]);
        if(!(last===5&&next===4))play(c.states[next]?.[0]);
    }
    function tick(){
        const dt=S.time.deltaTime;
        for(const c of providers)refresh(c,dt);
        for(const c of receivers){
            const p=c.affordanceStateProvider;
            if(!active(c)||!active(p)||!c.states?.length){c.bound=null;continue}
            if(c.role==='sound'){cue(c,p.currentAffordanceStateData.Value.stateIndex);continue}
            const first=c.bound!==p;
            if(first){c.bound=p;c.current=c.initial=capture(c)}
            if(first||c.revision!==p.revision){
                c.goal=target(c,p.currentAffordanceStateData.Value);
                c.revision=p.revision;c.elapsed=0;
            }else if(c.elapsed<0)continue;
            c.elapsed+=dt;
            const duration=p.transitionDuration;
            const t=first||duration<=0||c.elapsed>4*duration?1:clamp(dt/duration);
            c.current=mix(c.current,c.goal,t>.99?1:t);
            if(t>.99)c.elapsed=-1;
            apply(c,c.current);
        }
    }
    function call(type,name,x,args,param){
        const [a,b]=args;
        switch(name){
            case '.ctor':
                if(type.endsWith('.AffordanceStateData'))return state(a,param?.includes('Byte,Byte')?b/255:b);
                return;
            case 'OnEnable':case 'OnDisable':return;
            case 'SetBoundInteractionReceiver':return bind(x,a);
            case 'set_interactorSource':case 'set_interactableSource':
                x[name.slice(4)]=a;
                if(active(x))bind(x,a);
                return;
            case 'get_disabledState':return state(0,1);
            case 'get_idleState':return state(1,1);
            case 'get_hoveredState':return state(2,0);
            case 'get_hoveredPriorityState':return state(3,0);
            case 'get_selectedState':return state(4,1);
            case 'get_activatedState':return state(5,1);
            case 'get_focusedState':return state(6,1);
            case 'RefreshState':x.lastIndex=null;return refresh(x,0);
            case 'UpdateAffordanceState':return publish(x,a);
            case 'OnAffordanceValueUpdated':return S.signal(x,'valueUpdated',[copy(a)]);
            case 'GetCurrentValueForCapture':return v();
            case 'Equals':return +(x.stateIndex===a?.stateIndex&&x.stateTransitionIncrement===a?.stateTransitionIncrement);
        }
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_')){x[name.slice(4)]=a;return}
        throw Error('Unsupported XRI affordance member '+type+'.'+name);
    }
    return {attach,hydrate,tick,dispose,call};
}
