// Per-binding interaction state. Unity's player methods decide which phases
// to request. The action receives one stream of callbacks even when several
// candidates are tracking the same physical control.
function polyInputInteractions(M,S,processors){
    const registry=new Map(),types=S.doc.types?.$interactions||{};
    const fail=(message,type='ArgumentException')=>{throw S.exception(message,'System.'+type)};
    function install(type,name){
        if(!type)fail('Provide an interaction type.','ArgumentNullException');
        const hooks=types[type];
        if(!name)name=(hooks?.name||type.split(/[.+]/).pop()).replace(/Interaction$/,'');
        if(!name)fail('Provide an interaction name.');
        registry.set(name.toLowerCase(),{name,type,hooks});
    }
    for(const [type,h] of Object.entries(types))if(h.builtin)install(type,h.builtin);
    function find(type){
        for(const row of registry.values())if(row.type===type)return row.name;
        fail('Unregistered interaction '+type,'NotSupportedException');
    }
    function configure(p){
        const registration=registry.get(p.name);
        if(!registration)return false;
        if(!registration.hooks)fail('No retained Process method for '+registration.type,'NotSupportedException');
        processors.instance(registration,p);
        const {h,x}=p.custom;
        p.state={spec:x,target:h.struct?S.ref(p.custom,'x'):x,h,phase:1,start:0,timer:null,done:0,remaining:0};
        return true;
    }
    const clock=()=>S.time.unscaledTime;
    function stop(state,expired=false){
        const timer=state.timer;
        if(!timer)return;
        state.timer=null;
        if(!expired)state.done+=timer.duration;
        state.remaining=Math.max(0,state.remaining-timer.duration);
    }
    function reset(state){
        if(!state)return;
        S.run(state.h.reset,[state.target]);
        state.timer=null;state.phase=1;state.start=state.done=state.remaining=0;
        state.control=null;state.performed=0;
    }
    function clear(a){
        const old=a.driving;
        a.owner=null;
        if(old?.managed)for(const p of old.interactions)reset(p.state);
    }
    function progress(a){
        const state=a.owner;
        if(!state)return +(a.phase===3);
        if(state.phase===3)return 1;
        if(state.phase!==2)return 0;
        const t=state.timer,part=t?M.clamp((clock()-t.start)/t.duration):0;
        return state.remaining>0?(state.done+part*(t?.duration||0))/(state.done+state.remaining):part;
    }
    function invoke(ctx,phase,after=1){
        const {action:a,state,sample,signal}=ctx;
        if(!a.enabled||a.driving!==sample.entry)return;
        stop(state);
        const chain=sample.entry.interactions;
        if(phase===2||phase===3&&ctx.phase===1)ctx.startTime=ctx.time;
        state.phase=phase;state.start=ctx.startTime;state.control=ctx.control;
        if(phase===3)state.performed=ctx.time;
        if(a.owner&&a.owner!==state&&a.phase>1){
            if(phase===4)reset(state);
            return;
        }
        const single=phase===3&&a.phase===1;
        a.owner=state;
        a.start=state.start;a.activeControl=state.control;a.value=sample.value;
        function send(next,time=ctx.time){
            ctx.phase=next;
            if(next===4)a.value=sample.empty;
            return signal(a,next,time)&&a.driving===sample.entry;
        }
        if(single&&!send(2))return;
        if(phase===1)a.phase=1;
        else if((phase!==a.phase||phase===3)&&!send(phase))return;
        if(single&&after===1&&!send(4))return;
        if(phase===3){
            for(const p of chain)if(p.state!==state)reset(p.state);
            if(after===1)reset(state);
            else state.phase=after;
            a.phase=after;
        }else if(phase===4){
            reset(state);
            a.phase=1;
        }
        if(a.phase===1){
            a.owner=null;
            a.activeControl=null;
            a.value=sample.empty;
        }
        if(phase!==4)return;
        // A tap timing out can hand off to a hold which already started.
        // Its callback start time and timer belong to the original press.
        for(const p of chain){
            const next=p.state;
            if(next.phase!==2&&next.phase!==3)continue;
            a.owner=next;a.start=next.start;a.activeControl=next.control;a.value=sample.value;
            if(!send(2,next.start))return;
            if(next.phase===3){
                if(!send(3,next.performed))return;
                for(const other of chain)if(other.state!==next)reset(other.state);
                reset(next);a.owner=null;a.phase=1;a.activeControl=null;a.value=sample.empty;
            }
            break;
        }
    }
    function process(a,s,changed,signal,zero){
        const now=clock(),chain=s.entry.interactions;
        function deliver(state,expired){
            const control=expired?state.timer.control:s.used;
            if(expired)stop(state,true);
            const ctx={$type:'InputSystem.InputInteractionContext',$struct:true,action:a,control,
                time:now,startTime:state.start,phase:state.phase,timerHasExpired:expired,
                size:expired?0:s.strength,state,sample:s,signal};
            S.run(state.h.process,[state.target,S.ref([ctx],0)]);
        }
        s.empty=zero(s.value);
        if(changed)for(const p of chain){
            deliver(p.state,false);
            if(!a.enabled||a.driving!==s.entry)return;
        }
        for(const p of chain){
            const t=p.state.timer;
            if(t&&now>=t.start+t.duration)deliver(p.state,true);
            if(!a.enabled||a.driving!==s.entry)return;
        }
    }
    function call(name,x,args,generic,activeKind){
        const [a,b]=args;
        switch(name){
            case 'RegisterInteraction':return generic?install(generic,a):install(a,b);
            case 'TryGetInteraction':
                if(!a)fail('Provide an interaction name.','ArgumentNullException');
                return registry.get(a.toLowerCase())?.type||null;
            case 'ListInteractions':return S.boxes.tag(Array.from(registry.values(),row=>row.name),'System.String[]');
            case 'get_action':return x.action;
            case 'get_control':return x.control;
            case 'get_time':return x.time;
            case 'get_startTime':return x.startTime;
            case 'get_phase':return x.phase;
            case 'get_isStarted':return +(x.phase===2);
            case 'get_isWaiting':return +(x.phase===1);
            case 'get_timerHasExpired':return +x.timerHasExpired;
            case 'ComputeMagnitude':return x.size;
            case 'ControlIsActuated':return +(x.size<0||((a||0)===0?x.size>0:x.size>=a));
            case 'ReadValue':{
                const actual=activeKind(x.action,x.control,x.sample.value);
                if(generic&&actual&&generic!==actual)
                    fail('Cannot read '+actual+' as '+generic+' from '+x.control.path,'InvalidOperationException');
                return M.copy(x.sample.value);
            }
            case 'Started':return invoke(x,2);
            case 'Performed':return invoke(x,3);
            case 'PerformedAndStayStarted':return invoke(x,3,2);
            case 'PerformedAndStayPerformed':return invoke(x,3,3);
            case 'Canceled':if(x.phase!==4)invoke(x,4);return;
            case 'Waiting':if(x.phase!==1)invoke(x,1);return;
            case 'SetTotalTimeoutCompletionTime':
                if(a<=0)fail('Seconds must be positive.');
                x.state.remaining=a;x.state.done=0;return;
            case 'SetTimeout':
                stop(x.state);
                x.state.timer={start:x.time,duration:a,control:x.control};return;
        }
        fail('Unsupported interaction '+name,'NotSupportedException');
    }
    return {call,configure,find,process,clear,progress};
}
