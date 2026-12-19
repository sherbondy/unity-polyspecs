// Standalone opt-in. Keep one active controller until it disconnects.
// Button/stick events update a pending state consumed once per simulation tick.
function polyBluetooth(log,open){
    // The tested Lens Studio build crashes on project unload after opening a native
    // controller session. Do not even request the module in a preview.
    if(!open){
        const info=global.deviceInfoSystem;
        if(!info||info.isEditor()||!info.isSpectacles()){
            log('Gamepad simulation | use PolySpecs.setGamepad');
            return null;
        }
    }
    let session=null,g=null,id=null,paused=false,changed=false,state={},target=null,failed=false;
    const subscriptions=[],controllers=new Map(),buttons=[];
    const clamp=(x,max=1)=>Number.isFinite(x)?Math.max(0,Math.min(max,x)):0;
    function reset(next){
        id=next;changed=true;state={rawSticks:true,leftStick:[0,0],rightStick:[0,0],dpad:[0,0]};
        const type=controllers.get(id)?.type,t=g?.ControllerType;
        if(t&&type!=null){
            if(type===t.PS3)state.layout='DualShock3GamepadHID';
            else if(type===t.PS4)state.layout='DualShock4GamepadHID';
            else if(type===t.PS5)state.layout='DualSenseGamepadHID';
            else if(type===t.Xbox360||type===t.XboxOne)state.layout='XInputController';
            else if(type===t.NintendoSwitchPro)state.layout='SwitchProControllerHID';
        }
    }
    function choose(){
        if(id===null||!controllers.has(id))reset(controllers.keys().next().value??null);
    }
    function connect(pad){controllers.set(pad.id,pad);choose()}
    function listen(event,callback){event.add(callback);subscriptions.push([event,callback])}
    function input(event){return !paused&&id!==null&&event.controllerId===id}
    function button(e){
        if(!input(e))return;
        const key=buttons[e.button];
        if(!key)return;
        if(key.endsWith('Trigger')&&controllers.get(id)?.hasCapability(g.ControllerCapability.AnalogTriggers))return;
        state[key]=+(e.eventType===g.ButtonEventType.Pressed);
        if(key.startsWith('dpad')){
            const x=(state.dpadRight||0)-(state.dpadLeft||0),y=(state.dpadUp||0)-(state.dpadDown||0),n=x&&y?Math.SQRT1_2:1;
            state.dpad=[x*n,y*n];
        }
        changed=true;
    }
    function attach(){
        const module=open?open():require('LensStudio:GameControllerModule');
        g=open?module:GameControllerModule;
        session=module.createController();
        const names={South:'buttonSouth',North:'buttonNorth',West:'buttonWest',East:'buttonEast',
            LeftThumbstick:'leftStickButton',RightThumbstick:'rightStickButton',LeftBumper:'leftShoulder',
            RightBumper:'rightShoulder',Start:'startButton',Select:'selectButton'};
        for(const key of ['LeftTrigger','RightTrigger','DpadLeft','DpadRight','DpadUp','DpadDown'])names[key]=key[0].toLowerCase()+key.slice(1);
        for(const key of Object.keys(names))buttons[g.Button[key]]=names[key];
        listen(session.onControllerConnected,e=>connect(e.controller));
        listen(session.onControllerDisconnected,e=>{controllers.delete(e.controllerId);choose()});
        listen(session.onButtonEvent,button);
        listen(session.onAnalogTriggerEvent,e=>{
            if(!input(e))return;
            state[e.side===g.Side.Left?'leftTrigger':'rightTrigger']=clamp(e.value);
            changed=true;
        });
        listen(session.onAnalogStickEvent,e=>{
            if(!input(e)||!Number.isFinite(e.value.x)||!Number.isFinite(e.value.y))return;
            state[e.side===g.Side.Left?'leftStick':'rightStick']=[e.value.x,e.value.y];changed=true;
        });
        for(const pad of session.getConnectedControllers())connect(pad);
        log('Gamepad session ready | '+controllers.size+' connected');
    }
    function tick(next){
        if(next!==target)changed=id!==null||changed;
        target=next;
        if(!changed||!target||paused)return;
        changed=false;target.setGamepad(id===null?null:state);
    }
    function rumble(low,high,duration){
        if(!session||id===null||paused)return false;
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
        if(on){
            if(!paused&&id!==null)rumble(0,0,0);
            reset(id);
        }
        paused=on;
    }
    function close(){
        pause(true);
        for(const [event,callback] of subscriptions)event.remove(callback);
        subscriptions.length=0;controllers.clear();id=target=session=null;
    }
    try{attach()}catch(err){close();log('Gamepad unavailable. '+err)}
    return {tick,rumble,close,pause,connected:()=>id!==null&&!paused};
}
