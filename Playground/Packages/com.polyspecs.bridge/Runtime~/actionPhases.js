// Phase transitions are separate from physical press/release edges. For
// example, a held thumbstick outside an XRI sector may stay pressed while
// the associated action is waiting. Keep a single unscaled clock for both.
function polyActionPhases(M,S,settings,pipeline,frame,clock,notify,players,interactions){
    const {zero}=pipeline;
    const event=['','','started','performed','canceled'];
    function equal(a,b){
        if(a===b)return true;
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        if(a.$i64||b.$i64)return a.hi===b.hi&&a.lo===b.lo;
        // Managed composite values may contain nested structs, nullable
        // fields and coordinates with any name. Compare payload fields
        // before the fast path for native vector controls.
        if(a.$struct||b.$struct){
            if(a.$type!==b.$type||a.$struct!==b.$struct)return false;
            for(const key in a)if(key[0]!=='$'&&!equal(a[key],b[key]))return false;
            for(const key in b)if(key[0]!=='$'&&!(key in a))return false;
            return true;
        }
        if(a.r!==undefined)return a.r===b.r&&a.g===b.g&&a.b===b.b&&a.a===b.a;
        if(a.isTracked!==undefined)return a.isTracked===b.isTracked&&equal(a.position,b.position)&&equal(a.rotation,b.rotation);
        return a.x===b.x&&a.y===b.y&&a.z===b.z&&a.w===b.w;
    }
    function fire(a,phase,time=clock()){
        if(phase===3){
            a.performedFrame=frame();a.performedDynamic=S.time.frameCount;
            // Snapshot the event before a callback disables or resets
            // its own action and releases the driving binding.
            if(a.monitor){a.monitor.entry=a.driving}
        }
        if(a.enabled&&a.phase===3&&phase!==3){a.completedFrame=frame();a.completedDynamic=S.time.frameCount}
        a.phase=phase;
        a.eventSuppressed=!!S.actions?.events?.suppressed(a.activeControl);
        if(a.eventSuppressed)return a.enabled;
        const startTime=a.start??time;
        if(notify)notify(a,phase+2);
        if(a[event[phase]]||a.map?.actionTriggered||a.map?.asset?.players?.size){
            const context={$type:'InputSystem.InputAction+CallbackContext',action:a,control:a.activeControl,phase,
                interaction:a.owner?.spec||a.handler?.spec||a.driving?.interactions?.[0]||null,
                value:a.value,duration:time-startTime,startTime,time};
            if(a[event[phase]])S.broadcast(a[event[phase]],[context]);
            if(a.map?.actionTriggered)S.broadcast(a.map.actionTriggered,[context]);
            if(players)players.dispatch(a,context);
        }
        return a.enabled;
    }
    function reset(a){
        a.activeControl=null;a.value=zero(a.value);a.timeout=null;a.controlMagnitude=0;
        a.phase=a.enabled?1:0;
    }
    function end(a,force=false){
        const active=a.phase===2||a.phase===3;
        a.value=zero(a.value);
        if(active||force)fire(a,4);
        reset(a);
    }
    function cancel(a){
        if(a.driving?.managed){
            const plan=a.driving;
            if(a.phase>1)end(a);
            if(a.driving===plan)interactions.clear(a);
        }
        a.pressed=a.latched=a.blocked=false;a.initial=null;a.driving=null;a.raw=undefined;a.handler=null;a.pending=null;a.plan=null;
        end(a);
    }
    function begin(a,start=clock()){
        a.start=start;
        return fire(a,2);
    }
    function pulse(a,canceled=false){
        if(!fire(a,3))return;
        if(canceled)end(a);
        else reset(a);
    }
    // Unity 6.7 consults the first explicit PressInteraction override
    // before the control or project default, including on composites.
    // Read the live field since parameter overrides can change mid-press.
    function threshold(entry,control){
        if(entry)for(const p of entry.interactions){
            const instance=p.custom;
            if(instance?.h?instance.h.builtin!=='Press':p.name!=='press')continue;
            const point=instance?.h?instance.x[instance.h.parameters.presspoint[0]]:p.presspoint;
            if(point>0)return point;
        }
        return control?.pressPoint>0?control.pressPoint:settings.defaultButtonPressPoint;
    }
    function physical(a,size,point){
        const next=a.pressed?size>point*settings.buttonReleaseThreshold:size>=point;
        if(next!==a.pressed){
            a.pressed=next;
            a[next?'pressFrame':'releaseFrame']=frame();
            a[next?'pressDynamic':'releaseDynamic']=S.time.frameCount;
        }
    }
    function button(a,size,p,point){
        const behavior=p?.behavior||0;
        if(a.latched){
            if(size<=point*settings.buttonReleaseThreshold){
                a.latched=false;
                if(behavior)pulse(a,behavior===1||!size);
                else if(!size)end(a);
                else begin(a);
            }
            return;
        }
        if(size>0&&a.phase===1&&!begin(a))return;
        if(size>=point){
            a.latched=true;
            if(behavior!==1)fire(a,3);
        }else if(!size&&a.phase===2)end(a);
    }
    function sector(a,s,changed){
        if(!changed)return;
        const {value,strength,used}=s;
        const direction=Math.abs(value.x)>Math.abs(value.y)?(value.x>0?4:8):(value.y>0?1:2);
        for(const p of s.entry.interactions){
            if(p.name!=='sector')continue;
            const active=strength>=(p.presspoint>=0?p.presspoint:.5);
            const allowed=!!(direction&(p.directions||0)),mode=p.sweepbehavior||0;
            let enter=false,exit=false;
            if(!active){
                exit=p.engaged;p.engaged=false;
            }else if(!p.engaged){
                p.engaged=true;p.validStart=allowed;enter=allowed;
            }else if(mode===3||mode&&p.validStart){
                if(!p.valid&&allowed&&mode!==2)enter=true;
                if(p.valid&&!allowed)exit=true;
            }
            p.valid=allowed;
            if(enter){
                a.activeControl=used;a.value=value;
                if(begin(a))fire(a,3);
            }else if(exit){
                a.activeControl=used;end(a,true);
            }
            if(!a.enabled)return;
        }
    }
    function delay(a,start,duration){a.timeout={start,duration}}
    function timed(a,s,changed){
        const now=clock(),size=s.strength,chain=s.entry.interactions;
        const point=p=>p.presspoint>0?p.presspoint:settings.defaultButtonPressPoint;
        const duration=p=>p.duration>0?p.duration:p.name==='hold'?settings.defaultHoldTime:
            p.name==='slowtap'?settings.defaultSlowTapTime:settings.defaultTapTime;
        const tapTime=p=>p.taptime>0?p.taptime:settings.defaultTapTime;
        const gap=p=>p.tapdelay>0?p.tapdelay:settings.multiTapDelayTime;
        function start(i,when){
            const p=chain[i];
            a.handler={i,when,taps:0,down:true};
            a.activeControl=s.used;a.value=s.value;
            delay(a,when,p.name==='multitap'?tapTime(p):duration(p));
            return begin(a,when);
        }
        if(!a.handler){
            if(!changed||a.blocked&&size>0)return;
            a.blocked=false;
            const i=chain.findIndex(p=>size>=point(p));
            if(i<0)return;
            if(!start(i,now))return;
        }
        let h=a.handler,p=chain[h.i];
        const elapsed=now-h.when;
        if(p.name==='tap'&&elapsed>duration(p)){
            a.handler=null;
            end(a);
            if(!a.enabled)return;
            // A longer interaction in a tap/slowTap or tap/hold chain
            // inherits the time at which the same press actually began.
            const next=chain.findIndex((op,i)=>i>h.i&&(op.name==='slowtap'||op.name==='hold'));
            if(next<0){a.blocked=size>0;return}
            if(!start(next,h.when))return;
            h=a.handler;p=chain[h.i];
        }
        if(p.name==='hold'){
            if(a.phase===2&&elapsed>=duration(p)&&!fire(a,3))return;
            if(a.phase===3?size<point(p):!size){a.handler=null;end(a)}
        }else if(p.name==='slowtap'){
            if(size<point(p)){
                a.handler=null;
                if(elapsed>=duration(p))pulse(a);else end(a);
            }
        }else if(p.name==='tap'){
            if(size<point(p)*settings.buttonReleaseThreshold){a.handler=null;pulse(a)}
        }else if(p.name==='multitap'){
            if(elapsed>(h.down?tapTime(p):gap(p))){
                a.handler=null;a.blocked=size>0;end(a);
            }else if(h.down&&size<point(p)*settings.buttonReleaseThreshold){
                if(++h.taps>=(p.tapcount||2)){a.handler=null;pulse(a)}
                else{h.down=false;h.when=now;delay(a,now,gap(p))}
            }else if(!h.down&&size>=point(p)){
                h.down=true;h.when=now;delay(a,now,tapTime(p));
            }
        }
    }
    function advance(a,s){
        const {entry,strength,used,value}=s;
        const changed=s.forward||a.driving!==entry||!equal(a.raw,s.raw);
        const start=a.driving!==entry;
        const point=threshold(entry,used);
        if(changed)physical(a,strength,point);
        if(!entry){
            if(a.driving){cancel(a);a.phase=a.enabled?1:0}
            return;
        }
        if(a.driving!==entry){
            if(a.driving&&(a.handler||a.driving.interactions.length)){
                end(a);if(!a.enabled)return;
                if(a.driving.managed)interactions.clear(a);
            }
            a.handler=null;a.latched=a.phase===3&&a.kind===1;a.blocked=false;
        }
        a.driving=entry;a.raw=s.raw;a.controlMagnitude=strength;
        if(a.phase>1||strength>0){
            a.activeControl=used;a.value=value;
        }else a.value=zero(value);
        const p=entry.interactions[0];
        if(entry.managed)interactions.process(a,s,changed&&(!start||strength!==0),fire,zero);
        else if(p?.name==='sector')sector(a,s,changed);
        else if(p&&p.name!=='press')timed(a,s,changed);
        else if(p||a.kind===1){
            if(changed)button(a,strength,p,point);
        }else if(a.kind===2){
            if(changed&&(s.forward||strength||a.phase===3)){
                a.start=clock();a.value=value;a.activeControl=used;fire(a,3);
            }
        }else if(strength>1e-6){
            const waiting=a.phase===1;
            if(waiting&&!begin(a))return;
            if((changed||waiting)&&fire(a,3))a.phase=2;
        }else if(a.phase!==1)end(a);
        if(a.phase===1)reset(a);
    }
    function step(a){
        if(a.kind===2){
            if(!a.plan)a.plan=pipeline.compile(a);
            if(a.plan.forward)return pipeline.forward(a,process,frame());
        }
        process(a,pipeline.sample(a));
    }
    function process(a,s){
        const c=s.used;
        // Queued events have already run one phase step per state. The
        // synthetic pulse is only for a host snapshot with both edge flags.
        // Other devices can step this action again within the same update.
        // The host supplied only one pulse, shared by all listening actions.
        if(c&&!c.sourceDevice&&!c.eventDriven&&!s.strength&&c.down===frame()&&c.up===frame()&&
            !s.entry.composite&&a.pulseStep!==frame()){
            a.pulseStep=frame();
            advance(a,{...s,strength:1,raw:1,value:1});
            if(!a.enabled)return;
        }
        advance(a,s);
    }
    // A full TouchControl has no scalar actuation magnitude. Value
    // actions keep their first driving slot. PassThrough reports each slot.
    function touch(a,c,value){
        if(a.kind===1||a.kind===0&&a.activeControl&&a.activeControl!==c)return;
        a.activeControl=c;a.value=value;
        if(a.kind===2){
            a.start=clock();fire(a,3);return;
        }
        if(a.phase===1&&!begin(a))return;
        if(fire(a,3))a.phase=2;
    }
    return {cancel,step,touch,advance,equal};
}
