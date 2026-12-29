// Opt-in native controller session. Forward button edges individually so
// a quick press and release between two Lens frames can still join a game.
function polyBluetooth(log,open){
    // Studio previews use injected states. Opening the native controller
    // session while emulating glasses can crash Studio during unloading.
    if(!open){
        const info=global.deviceInfoSystem;
        if(!info||info.isEditor()||!info.isSpectacles()){
            log('Gamepad simulation | use PolySpecs.setGamepad');
            return null;
        }
    }
    let session=null,g=null,paused=false,target=null,failed=false,overflow=false,first=null,dirty=false;
    const subscriptions=[],controllers=new Map(),buttons=[],pending=[];
    const clamp=(x,max=1)=>Number.isFinite(x)?Math.max(0,Math.min(max,x)):0;
    const unit=x=>Math.max(-1,Math.min(1,x));
    function empty(info){
        return {name:info.name,layout:info.layout,rawSticks:true,leftStick:[0,0],rightStick:[0,0],dpad:[0,0]};
    }
    function emit(kind,c,value,stamp){
        if(target&&!target.controller)return;
        // Never allow stalled loading or a long pause to retain an
        // unbounded stream of native events. Resync from a clean slate.
        if(overflow||pending.length>=4096){overflow=true;return}
        pending.push({kind,pad:c.info,value,stamp});
    }
    function connect(pad){
        if(!pad||!Number.isInteger(pad.id)||controllers.has(pad.id))return;
        const t=g.ControllerType,k=pad.type;
        let layout='Gamepad';
        if(t&&k!=null){
            if(k===t.PS3)layout='DualShock3GamepadHID';
            else if(k===t.PS4)layout='DualShock4GamepadHID';
            else if(k===t.PS5)layout='DualSenseGamepadHID';
            else if(k===t.Xbox360||k===t.XboxOne)layout='XInputController';
            else if(k===t.NintendoSwitchPro)layout='SwitchProControllerHID';
        }
        let slot=1;
        const used=new Set(Array.from(controllers.values(),x=>x.info.slot));
        while(used.has(slot))slot++;
        const has=key=>g.ControllerCapability?.[key]!=null&&!!pad.hasCapability?.(g.ControllerCapability[key]);
        const info={id:pad.id,name:pad.name||layout,slot,layout,analog:has('AnalogTriggers'),motion:has('Motion'),touch:has('Touchpad')};
        const c={info,state:empty(info)};
        controllers.set(info.id,c);
        if(first===null){first=c;dirty=true}
        emit('connect',c);
    }
    function disconnect(id){
        const c=controllers.get(id);
        if(!c)return;
        emit('disconnect',c);
        controllers.delete(id);
        if(first===c){
            first=controllers.values().next().value||null;
            // Hosts without the event queue retain the single-pad API.
            if(first&&!target?.controller)first.state=empty(first.info);
            dirty=true;
        }
    }
    function listen(event,callback){
        if(!event)return;
        event.add(callback);subscriptions.push([event,callback]);
    }
    const input=e=>!paused&&controllers.get(e.controllerId);
    function changed(c,e){
        if(first===c)dirty=true;
        emit('state',c,{...c.state},e.timestamp);
    }
    function button(e){
        const c=input(e),key=buttons[e.button];
        if(!c||!key)return;
        const on=+(e.eventType===g.ButtonEventType.Pressed);
        const s=c.state;
        if(key.endsWith('Trigger')){
            s[key+'Button']=on;
            if(!c.info.analog)s[key]=on;
        }else s[key]=on;
        if(key.startsWith('dpad')){
            const x=(s.dpadRight||0)-(s.dpadLeft||0),y=(s.dpadUp||0)-(s.dpadDown||0),n=x&&y?Math.SQRT1_2:1;
            s.dpad=[x*n,y*n];
        }
        changed(c,e);
    }
    function motion(e){
        const c=input(e);
        if(!c||!c.info.motion||!target?.controllerSettings?.motion)return;
        const a=e.accelerometer,r=e.gyroscope;
        if(!a||!r||![a.x,a.y,a.z,r.x,r.y,r.z].every(Number.isFinite))return;
        emit('motion',c,[[r.x,r.y,r.z],[-a.x/9.80665,-a.y/9.80665,-a.z/9.80665]],e.timestamp);
    }
    function surface(e){
        const c=input(e);
        if(!c||!c.info.touch||!target?.controllerSettings?.touchpad)return;
        const t=g.TouchState;
        for(const touch of e.touches||[]){
            const p=touch.normalizedPosition;
            const phase=touch.state===t.Began?1:touch.state===t.Moved?2:touch.state===t.Ended?3:touch.state===t.Cancelled?4:0;
            if(!phase||!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isInteger(touch.id))continue;
            emit('touch',c,[touch.id,phase,clamp(p.x),clamp(p.y)],e.timestamp);
        }
    }
    function attach(){
        const module=open?open():require('LensStudio:GameControllerModule');
        g=open?module:GameControllerModule;
        session=module.createController();
        const names={South:'buttonSouth',North:'buttonNorth',West:'buttonWest',East:'buttonEast',
            LeftThumbstick:'leftStickButton',RightThumbstick:'rightStickButton',LeftBumper:'leftShoulder',
            RightBumper:'rightShoulder',Start:'startButton',Select:'selectButton'};
        for(const key of ['LeftTrigger','RightTrigger','DpadLeft','DpadRight','DpadUp','DpadDown'])names[key]=key[0].toLowerCase()+key.slice(1);
        for(const key of Object.keys(names))if(g.Button[key]!=null)buttons[g.Button[key]]=names[key];
        listen(session.onControllerConnected,e=>connect(e.controller));
        listen(session.onControllerDisconnected,e=>disconnect(e.controllerId));
        listen(session.onButtonEvent,button);
        listen(session.onAnalogTriggerEvent,e=>{
            const c=input(e);
            if(!c||!Number.isFinite(e.value))return;
            c.state[e.side===g.Side.Left?'leftTrigger':'rightTrigger']=clamp(e.value);changed(c,e);
        });
        listen(session.onAnalogStickEvent,e=>{
            const c=input(e);
            if(!c||!Number.isFinite(e.value?.x)||!Number.isFinite(e.value.y))return;
            c.state[e.side===g.Side.Left?'leftStick':'rightStick']=[unit(e.value.x),unit(e.value.y)];changed(c,e);
        });
        listen(session.onMotionEvent,motion);
        listen(session.onTouchpadEvent,surface);
        for(const pad of session.getConnectedControllers())connect(pad);
        log('Gamepad session ready | '+controllers.size+' connected');
    }
    function refresh(){
        pending.length=0;overflow=false;
        pending.push({kind:'sync',value:Array.from(controllers.keys())});
        for(const c of controllers.values()){
            emit('connect',c);emit('state',c,{...c.state});
        }
        dirty=true;
    }
    function tick(next){
        if(!next||paused)return;
        if(next!==target){
            if(target)refresh();
            dirty=first!==null||dirty;target=next;
        }
        if(overflow){
            log('Controller queue full. Resynchronizing connected devices.');
            target.controller?.({kind:'reset'});
            refresh();
        }
        if(target.controller){
            // The module uses steady-clock milliseconds. Anchor each batch
            // against the simulation clock, retaining sub-frame separations.
            let end=0;
            for(const e of pending)if(Number.isFinite(e.stamp))end=Math.max(end,e.stamp);
            for(const e of pending)target.controller(e,Number.isFinite(e.stamp)?(end-e.stamp)*.001:0);
        }else if(dirty)target.setGamepad(first?.state??null);
        pending.length=0;dirty=false;
    }
    function rumble(low,high,duration,id=first?.info.id){
        if(!session||paused||!controllers.has(id))return false;
        try{
            const opts=new g.RumbleOptions();
            opts.controllerId=id;opts.lowFrequencyIntensity=clamp(low);opts.highFrequencyIntensity=clamp(high);
            opts.durationSec=clamp(duration,5);session.rumble(opts);return true;
        }catch(err){
            if(!failed)log('Gamepad rumble unavailable. '+err);
            failed=true;return false;
        }
    }
    function pause(on){
        if(paused===on)return;
        if(on){
            for(const [id,c] of controllers){rumble(0,0,0,id);c.state=empty(c.info)}
            pending.length=0;
        }else refresh();
        paused=on;
    }
    function close(){
        pause(true);
        for(const [event,callback] of subscriptions)event.remove(callback);
        subscriptions.length=0;controllers.clear();pending.length=0;first=target=session=null;
    }
    try{attach()}catch(err){close();log('Gamepad unavailable. '+err)}
    return {tick,rumble,close,pause,connected:()=>first!==null&&!paused};
}
