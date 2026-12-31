// Low-level Input System events use the same controls and action maps as
// physical devices. Each added device has a separate state buffer and path.
function polyInputEvents(M,S,h){
    const P=polyInputPackets(S),paths=h.paths;
    const state=polyInputState(M,S,P,{...h,block:paths.block,profile:paths.profile,owner:paths.owner,roots:paths.roots});
    const pass={},ns='InputSystem.LowLevel.',trace=ns+'InputEventTrace';
    const tracked=['XRHMD','XRHandDevice','XRController','MetaAimHand'];
    const sensors={'Accelerometer':'acceleration',
        'Gyroscope':'angularVelocity',
        'GravitySensor':'gravity',
        'AttitudeSensor':'attitude',
        'LinearAccelerationSensor':'acceleration',
        'LightSensor':'lightLevel',
        'MagneticFieldSensor':'magneticField',
        'PressureSensor':'atmosphericPressure',
        'ProximitySensor':'distance',
        'HumiditySensor':'relativeHumidity',
        'AmbientTemperatureSensor':'ambientTemperature',
        'StepCounter':'stepCounter',
        BiasCorrectedGyroscope:'angularVelocity',
        HingeAngle:'angle',
        LocationSensor:'latitude longitude altitude horizontalAccuracy verticalAccuracy timestamp',
        CompassSensor:'magneticHeading trueHeading headingAccuracy rawVector timestamp',
        DeviceOrientationSensor:'orientation',
        Joystick:'trigger stick twist hatswitch'};
    const sensor=k=>Object.prototype.hasOwnProperty.call(sensors,k)?sensors[k]:null;
    const families=['Keyboard','Mouse','Pen','Gamepad','Touchscreen',...tracked,...Object.keys(sensors).filter(k=>S.doc.inputPaths?.[k]?.[0]?.[12])],added=[],removed=new Set(),byName=new Map(),latest=new Map();
    const listeners={},localQueues=[],hardwareSamples=new Map();
    const codes={StateEvent:'STAT',DeltaStateEvent:'DLTA',TextEvent:'TEXT',DeviceRemoveEvent:'DREM',
        DeviceConfigurationEvent:'DCFG',DeviceResetEvent:'DRST',IMECompositionEvent:'IMES'};
    const fail=(message,kind='ArgumentException')=>{throw S.exception(message,'System.'+kind)};
    const now=h.clock;
    const prefix=Object.keys(S.doc.keyNames||{}).filter(k=>+k>0&&+k<128).map(k=>[+k,h.keyName(S.doc.keyNames[k])]);
    const pointer=e=>({$type:ns+'InputEventPtr',$struct:true,event:e});
    const devices=()=>h.hardware().filter(d=>!removed.has(d)).concat(added);
    const present=d=>!!d&&(d.$local?d.added:!removed.has(d)&&h.hardware().includes(d));
    const binary=polyInputEventData(S,P,state,{now,fail,pointer,paths,hardwarePacket,codes,present,pass});
    const named=layout=>byName.get(layout?.toLowerCase());
    const lookup=id=>devices().find(d=>d.deviceId===id);
    function multiple(path){
        if(!added.length||typeof path!=='string')return false;
        const root=/^<([^>]+)>(?:\{[^}]+\})?\//.exec(path);
        if(!root)return false;
        const family=root[1].toLowerCase();
        return added.some(d=>d.device===family||d.layout.toLowerCase()===family||family==='pointer'&&isPointer(d));
    }
    const isPointer=d=>d.device==='pen'||d.device==='touchscreen'||d.device==='mouse';
    function makeCurrent(d){
        h.library?.hook(d,'MakeCurrent');
        latest.set(d.layout,d);
        if(d.family)latest.set(d.family,d);
        if(isPointer(d))latest.set('Pointer',d);
    }
    const current=layout=>{
        const last=latest.get(layout);
        if(present(last))return last;
        if(layout==='Pointer')return devices().filter(isPointer).pop()||null;
        return devices().filter(d=>d.layout===layout||d.family===layout).pop()||null;
    };
    let processing=false,sequence=0,stepCount=0,updateType=0,dispatchTime=null,suppressedDevice=null;
    function listen(key,callback,on){
        if(callback==null)fail('Missing input listener','ArgumentNullException');
        const native=typeof callback==='function';
        const fn=native?{receiver:callback,$nativeDelegate:key==='onEvent'?(ptr,d)=>callback(ptr.event,d):callback}:callback;
        listeners[key]=S.combine(listeners[key],fn,!on);
    }
    function notify(name,...args){if(listeners[name])S.broadcast(listeners[name],args)}
    let revision=0;
    function create(layout,name,description,previous,native=null){
        if(!layout)fail('Missing input device layout','ArgumentNullException');
        const labelType=String(layout).replace(/^(?:InputSystem\.(?:XR\.)?|XR\.Hands\.)/,'').toLowerCase();
        const kind=families.find(k=>k.toLowerCase()===labelType)||h.library?.device(layout)||
            Object.keys(S.doc.inputPaths||{}).find(k=>k.toLowerCase()===labelType&&S.doc.inputPaths[k]?.[0]?.[12]);
        const family=kind&&!families.includes(kind)?families.find(k=>h.layouts?.basedOn(kind,k)):null;
        const root=kind&&(h.library?.source(kind)||S.doc.inputPaths?.[kind])?.[0];
        if(tracked.includes(kind)&&!root?.[12])fail('Missing exported XR layout '+layout,'NotSupportedException');
        if(!kind)fail('Cannot create a device for '+layout,'NotSupportedException');
        const existing=new Set(devices().map(d=>d.name.toLowerCase()));
        let label=name||kind,suffix=0;
        while(existing.has(label.toLowerCase()))label=(name||kind)+(++suffix);
        // Keep the public ID (and queued event routing) across a layout
        // replacement. A fresh internal path prevents held controls from
        // becoming aliases of the next device's controls.
        const id=previous?previous.deviceId:h.allocate();
        const slot='local-'+id+(previous?'-v'+(++revision):'');
        // Unity can construct internal FastKeyboard/FastMouse layouts.
        // The same public class must work for both live and replay devices.
        const type=tracked.includes(kind)||!families.includes(kind)&&!family?root[7]:'InputSystem.'+(family||kind);
        // Preserve a custom device's own CLR type and lifecycle hooks.
        const owned=family&&root[7]&&root[7]!=='InputSystem.Fast'+family;
        const d={$type:owned?root[7]:type,$device:true,$local:true,deviceId:id,path:'<'+slot+'>',
            side:0,layout:kind,family,device:(family||kind).toLowerCase(),name:label,description,...native};
        byName.set(slot,d);
        try{
            h.library?.hook(d,'ctor');
            h.library?.hook(d,'FinishSetup');
            return add(d,previous);
        }catch(e){
            if(!d.added){byName.delete(slot);h.retire?.(d)}
            throw e;
        }
    }
    function recreate(d,layout){
        if(!d.$local||!present(d))return;
        remove(d);
        byName.delete(d.path.slice(1,-1));
        h.retire?.(d);
        return create(layout,null,d.description,d);
    }
    function add(d,previous){
        if(!d)fail('Missing device','ArgumentNullException');
        if(present(d))return d;
        if(!d.$local&&!removed.has(d))fail('Device was not initialized','InvalidOperationException');
        if(d.$local){
            if(lookup(d.deviceId))fail('Duplicate device ID','InvalidOperationException');
            if(d.device==='touchscreen'){
                d.contacts=h.contacts().extra(d);screenState(d);
            }else{
                d.state=state.defaults(d).slice();
            }
            d.added=true;added.push(d);
        }
        if(d.device==='touchscreen'&&!d.$local)h.contacts().join();
        removed.delete(d);d.disabled=!!(previous?.disabled??d.$sensorBridge);d.keepEvents=!!previous?.keepEvents;
        if(d.layout==='LocationSensor')S.sensors?.location('ResetConfiguration',d,[]);
        h.library?.hook(d,'OnAdded');
        makeCurrent(d);h.notify(d,0);
        return d;
    }
    function remove(d){
        if(!d)fail('Missing device','ArgumentNullException');
        if(!present(d))return;
        if(d.device==='touchscreen'){cancelContacts(d);h.contacts(d).leave()}
        if(d.$local){
            d.added=false;
            added.splice(added.indexOf(d),1);
        }else removed.add(d);
        S.sensors?.forget(d);
        if(latest.get(d.layout)===d)latest.delete(d.layout);
        if(d.family&&latest.get(d.family)===d)latest.delete(d.family);
        if(latest.get('Pointer')===d)latest.delete('Pointer');
        forget(d);background.delete(d);hardwareSamples.delete(d);d.state=null;
        h.dirty(d);
        h.library?.hook(d,'OnRemoved');
        h.notify(d,1);
        const next=devices().find(other=>other.$type===d.$type);
        if(next)makeCurrent(next);
    }
    function checked(d){
        if(!d)fail('Missing device','ArgumentNullException');
        if(!present(d))fail('Device has not been added','InvalidOperationException');
        return d;
    }
    const resetting=new Set(),background=new Set();
    function reset(d,hard){
        checked(d);
        if(resetting.has(d))return;
        resetting.add(d);
        try{
            // Unity reports a hard reset even for ResetDevice(d) if the
            // device has no preserved controls. Notify before replacing
            // bytes so a reset can't complete a tap or a release binding.
            const ranges=hard?[]:paths.retained(d);
            if(!hard&&(d.device==='mouse'||d.device==='pen')&&!ranges.length)ranges.push([0,0,64]);
            h.resetting(d);
            h.notify(d,!hard&&(ranges.length||d.device==='touchscreen')?8:9);
            if(!present(d))return;
            if(d.device==='touchscreen'){cancelContacts(d);return}
            const buffer=state.defaults(d).slice();
            if(d.state)for(const [start,shift,bits] of ranges){
                const lo=start*8+shift;
                for(let j=lo;j<lo+bits&&j<buffer.length*8;j++){
                    const i=j>>>3,mask=1<<(j&7);
                    buffer[i]=buffer[i]&~mask|d.state[i]&mask;
                }
            }
            // State monitors observe this synthetic state change, but
            // it is not a queued event and does not take device focus.
            const e=state.statePacket(state.describe(d).stateFormat,buffer);
            apply(d,{...e,time:now(),deviceId:d.deviceId,id:0,valid:true,handled:false},undefined,false);
        }finally{resetting.delete(d)}
    }
    function enable(d,enabled,keep=false){
        checked(d);
        if(!enabled)background.delete(d);
        if(!d.disabled===enabled){
            if(!enabled)d.keepEvents=!!keep;
            return;
        }
        // Software devices have no backend to synchronize their state on
        // re-enable. Restore their defaults and preserve dontReset controls.
        reset(d,false);
        if(!present(d))return;
        d.disabled=!enabled;d.keepEvents=!enabled&&keep;
        if(!enabled)S.sensors?.forget(d);
        if(d.$sensorBridge)S.sensors?.changed(d);
        h.dirty(d);h.notify(d,enabled?4:5);
    }
    function read(c){
        if(!c.sourceDevice?.$local&&!families.some(k=>k.toLowerCase()===c.device))return;
        const d=c.sourceDevice||paths.owner(c);
        if(!d)return;
        c.eventDriven=!!d.state;
        // DisableDevice rejects input events. It still exposes the
        // soft-reset state, including noisy and dontReset controls.
        if(d.state&&!removed.has(d)){
            const value=state.sample(c,d.state,0,d.processedSticks);
            if(value)return value;
        }
        if(d.$local||d.disabled||removed.has(d)){
            const raw=state.neutral(c);
            return {raw,value:raw};
        }
    }
    // The Input System applies two independent limits. Only events
    // appended while dispatching an update count towards the callback
    // limit. The byte limit is checked after each consumed state event.
    let appended=null,pendingBytes=0;
    function error(message){S.call('Debug','LogError',null,[message])}
    function queue(e){
        if(!e||!e.valid)fail('Expected a valid input event');
        if(!Number.isFinite(e.time))fail('Expected a finite event time');
        if(appended){
            if(appended.count>=appended.limit){
                if(!appended.reported){
                    appended.reported=true;
                    error('InputSettings.maxQueuedEventsPerUpdate exceeded during input callbacks.');
                }
                return;
            }
            appended.count++;
        }
        // Manual mode can leave the queue idle indefinitely. Never let
        // an undrained producer consume the Lens process's entire heap.
        if(localQueues.length>=32768||pendingBytes+P.size(e)>8*1024*1024)
            fail('Pending input storage is full. Drain the queue with InputSystem.Update().','InvalidOperationException');
        pendingBytes+=P.size(e);
        localQueues.push({...e,id:++sequence,handled:false,payload:e.payload.slice(),next:null,owner:null});
    }
    function submit(d,packet,time){
        checked(d);
        queue({...packet,time:time==null||time<0?now():time,deviceId:d.deviceId,valid:true});
    }
    const contactType=ns+'TouchState',contactFormat=P.code('TOUC');
    const contactName=i=>i<0?'primarytouch':'touch'+i;
    let contactSource=null;
    function screenState(d){
        if(!d.state){
            d.state=new Uint8Array(state.describe(d).stateSizeInBytes);
            new DataView(d.state.buffer).setFloat32(20,1,true);
        }
        return d.state;
    }
    function contactChange(d,i){
        const bytes=screenState(d);
        const before=monitors.some(m=>m.d===d)?bytes.slice():null;
        state.putTouch(h.contacts(d).read(contactName(i)),new DataView(bytes.buffer),(i+1)*56);
        h.dirty(d);
        const e=contactSource;
        notify('onChange',d,pointer(e));
        signal(d,before,e,e?.time??now());
        if(i>=0)S.actions.contactChange(i,d.$local?d:null);
        h.step();
    }
    function singleContact(d,e){
        const packet=state.payload(e);
        if(packet?.format!==contactFormat||e.type!==P.code('STAT')||packet.bytes.length<33||packet.bytes.length>56)return false;
        const x=state.unpack(contactType,e);
        if(x.phaseId>5)return false;
        const old=contactSource,prev=suppressedDevice;
        contactSource=e;
        suppressedDevice=e.handled?d:null;
        try{
            const changed=h.contacts(d).ingest(x,e.time,stepCount,e.panelContact);
            if(changed){
                makeCurrent(d);d.lastInputStep=stepCount;d.lastInputTime=Math.max(d.lastInputTime??-Infinity,e.time);
            }
            return changed;
        }finally{contactSource=old;suppressedDevice=prev}
    }
    // The full state includes an independent primary contact in front
    // of the ten slots. InputState.Change can replace just one field.
    function restoreContacts(d,packet,time){
        const changed=[],view=new DataView(d.state.buffer);
        for(let i=-1;i<10;i++){
            const pos=(i+1)*56;
            if(packet.offset>=pos+56||packet.offset+packet.bytes.length<=pos)continue;
            const x=state.takeTouch(view,pos);
            if(state.same(h.contacts(d).read(contactName(i)),x))continue;
            h.contacts(d).replace(i,x,time);
            if(i>=0)changed.push(i);
        }
        return changed;
    }
    function cancelContacts(d){
        const panel=h.contacts(d);
        for(let i=-1;i<10;i++){
            const x=panel.read(contactName(i));
            if(x.phaseId!==1&&x.phaseId!==2&&x.phaseId!==5)continue;
            x.phaseId=4;x.flags&=~(8|16|32|64);
            panel.replace(i,x,now(),true);
            contactChange(d,i);
        }
        panel.finish();
    }
    function contactOffset(d,packet){
        if(packet?.format!==contactFormat||d.device!=='touchscreen'||packet.bytes.length<33||packet.bytes.length>56)return;
        const bytes=packet.bytes,word=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        const id=word.getInt32(0,true),phase=bytes[32],active=phase===1||phase===2||phase===5;
        const view=new DataView(screenState(d).buffer);
        for(let pos=56;pos<d.state.length;pos+=56){
            const prior=d.state[pos+32];
            if(view.getInt32(pos,true)===id||active&&(prior===0||prior===3||prior===4))return pos;
        }
    }
    function apply(d,e,source=e,accumulate=true){
        const p=state.payload(e);
        if(!p)return false;
        const meta=state.describe(d);
        const touch=d.device==='touchscreen';
        if(touch&&accumulate){
            // QueueDeltaStateEvent is ignored by the touchscreen's
            // device callback. Direct state changes still apply.
            if(e.type===P.code('DLTA'))return false;
            if(p.format===contactFormat)return singleContact(d,e);
        }
        if(meta.stateFormat!==p.format||p.offset>=meta.stateSizeInBytes)return false;
        if(!d.state)d.state=new Uint8Array(meta.stateSizeInBytes);
        const end=Math.min(d.state.length,p.offset+p.bytes.length);
        const data=p.bytes.subarray(0,end-p.offset);
        const priorState=monitors.some(m=>m.d===d)?d.state.slice():null;
        if(accumulate&&(d.device==='mouse'||d.device==='pen')){
            // Delta controls accumulate within a single input update.
            const read=new DataView(data.buffer,data.byteOffset,data.length);
            const write=new DataView(d.state.buffer);
            const sums=[];
            for(let pos=8;pos<(d.device==='pen'?16:24);pos+=4)if(p.offset<=pos&&pos+4<=end)
                sums.push([pos,write.getFloat32(pos,true)+read.getFloat32(pos-p.offset,true)]);
            d.state.set(data,p.offset);
            for(const [pos,sum] of sums)write.setFloat32(pos,sum,true);
        }else d.state.set(data,p.offset);
        // An extension or a hand pad may already have processed an axis.
        // Preserve that decision at capture time. A queued raw delta
        // replaces the processing policy only for the affected stick.
        if(d.device==='gamepad'){
            const changed=(p.offset<12&&end>4?1:0)|(p.offset<20&&end>12?2:0);
            d.processedSticks=(d.processedSticks&~changed)|(e.processedSticks&changed);
        }
        const slots=touch?restoreContacts(d,p,e.time):null;
        if(accumulate){
            d.lastInputStep=stepCount;d.lastInputTime=Math.max(d.lastInputTime??-Infinity,e.time);
            makeCurrent(d);
        }
        if(S.sensors&&!d.$sensorBridge&&(sensor(d.layout)||d.device==='pen')){
            if(!accumulate)S.sensors.forget(d);
            else if(!d.disabled&&d.device==='pen')S.sensors.pen(d,data,p.offset);
            else if(!d.disabled&&sensor(d.layout)&&d.layout!=='Joystick'){
                const fields={};
                for(const node of paths.roots(d))
                    fields[node.name]=state.sample(paths.instance(node),d.state,0,d.processedSticks)?.raw;
                S.sensors.event(d,e.time,fields);
            }
        }
        h.dirty(d);
        notify('onChange',d,pointer(source));
        signal(d,priorState,source,e.time);
        // A handled 6.7 event still changes device and control values.
        // Suppression applies to action notifications triggered by that event.
        const prior=suppressedDevice;
        suppressedDevice=source?.handled?d:null;
        try{
            if(slots)for(const i of slots)S.actions.contactChange(i,d.$local?d:null);
            h.step();
        }finally{suppressedDevice=prior}
        return true;
    }
    function dispatch(e){
        const d=lookup(e.deviceId);
        if(!d||d.disabled&&!d.keepEvents&&e.type!==P.code('DREM')&&e.type!==P.code('DCFG'))return false;
        if(d.device==='touchscreen')screenState(d);
        if(!d.$local&&!d.state&&state.payload(e)){
            d.state=new Uint8Array(state.describe(d).stateSizeInBytes);
            h.dirty(d);
        }
        dispatchTime=e.time;
        try{
            notify('onEvent',pointer(e),d);
            if(!present(d)||e.handled&&e.dropRebindState)return false;
            if(h.users?.waiting()&&state.payload(e)){
                const ptr=pointer(e);
                h.users.activity(d,ptr,()=>inEvent(controlsInEvent(ptr,2,d,.0001)));
                if(!present(d))return false;
            }
            if(e.type===P.code('TEXT')){
                if(d.device==='keyboard'&&e.payload.length===4){
                    const ch=new DataView(e.payload.buffer,e.payload.byteOffset).getUint32(0,true);
                    if(ch<=0x10ffff){
                        const message=String.fromCodePoint(ch);
                        for(let i=0;i<message.length;i++){
                            const unit=message.charCodeAt(i);
                            if(d.$local)S.broadcast(d.onText,[unit]);
                            else S.softInput?.receive('OnTextInput',unit);
                        }
                    }
                }
                return false;
            }
            if(e.type===P.code('IMES')){
                if(d.device==='keyboard'){
                    const message=binary.composition(e);
                    if(d.$local)S.broadcast(d.onIme,[message]);
                    else S.softInput?.receive('OnIMECompositionChanged',message);
                }
                return false;
            }
            if(e.type===P.code('DCFG')){h.library?.hook(d,'OnConfigurationChanged');h.notify(d,7);return false}
            if(e.type===P.code('DREM')){remove(d);return false}
            if(e.type===P.code('DRST')){reset(d,binary.resetFlag(e.time));return true}
            if(e.time<d.lastInputTime&&!(d.device==='touchscreen'&&state.payload(e)?.format===contactFormat)&&
                !(d.device==='keyboard'&&S.doc.inputEvents.platform===11))return false;
            return apply(d,e);
        }finally{e.valid=false;dispatchTime=null}
    }
    function update(auto=false){
        if(processing)fail('An input update is already running','InvalidOperationException');
        processing=true;stepCount++;
        updateType=h.settings.updateMode===3?16:h.settings.updateMode;
        try{
            for(const d of devices())if(d.device==='touchscreen'&&h.contacts){
                h.contacts(d).begin(i=>contactChange(d,i));
            }else if(d.state&&(d.device==='mouse'||d.device==='pen')){
                d.state.fill(0,8,d.device==='pen'?16:24);h.dirty(d);
            }
            notify('onBeforeUpdate');
            h.initial();
            if(auto)sampleHardware();
            // Fixed updates consume a strict prefix by timestamp, with FIFO
            // order for all eligible input. Future events stay queued even
            // when a callback adds more notifications to the current step.
            const boundary=updateType===2?S.time.fixedUnscaledTime:Infinity;
            let steps=0,used=0,kept=0,bytes=0;
            appended={count:0,limit:h.settings.maxQueuedEventsPerUpdate};
            try{
                while(used<localQueues.length){
                    const e=localQueues[used++];
                    if(e.time>=boundary){localQueues[kept++]=e;continue}
                    pendingBytes-=P.size(e);
                    S.step();
                    if(dispatch(e)){
                        steps++;
                        if(e.type===P.code('STAT')||e.type===P.code('DLTA'))bytes+=P.size(e);
                    }
                    const limit=h.settings.maxEventBytesPerUpdate;
                    if(limit>0&&bytes>=limit){
                        localQueues.length=pendingBytes=kept=used=0;
                        error('InputSettings.maxEventBytesPerUpdate reached. Discarding remaining input events.');
                        break;
                    }
                }
            }finally{
                appended=null;
                if(used>kept)localQueues.splice(kept,used-kept);
            }
            if(!steps)h.step();
            tickTimers();
            notify('onAfterUpdate');
        }finally{
            if(h.contacts)for(const d of devices())if(d.device==='touchscreen')h.contacts(d).finish();
            processing=false;
        }
    }
    // InputEventListener is shared by all copies of the value-type facade.
    // Keep exactly one slot on the underlying device event when subscribed.
    const observers=[],monitors=[],timers=[];
    function invoke(slot,receiver,args){
        if(slot==null)fail('Missing exported input callback','InvalidOperationException');
        return S.run(S.method(slot,receiver),[S.receiver(receiver),...args]);
    }
    function publish(e){
        const pending=observers.slice().reverse();
        for(const token of pending)if(token.active)
            invoke(S.doc.inputEvents.observer,token.observer,[pointer(e)]);
    }
    function subscribe(observer){
        if(!observer)fail('Missing observer','ArgumentNullException');
        const token={$type:'InputSystem.LowLevel.InputEventListener+DisposableObserver',
            $inputSubscription:true,observer,active:true};
        if(!observers.length)listen('onEvent',publish,true);
        observers.push(token);
        return token;
    }
    function unsubscribe(token){
        if(!token.active)return;
        token.active=false;
        observers.splice(observers.indexOf(token),1);
        token.observer=null;
        if(!observers.length)listen('onEvent',publish,false);
    }
    function clearWhere(list,match,first=false){
        for(let i=0;i<list.length;i++)if(match(list[i])){
            list[i].active=false;
            list.splice(i--,1);
            if(first)return;
        }
    }
    function forget(d){
        clearWhere(timers,t=>t.d===d);
        clearWhere(monitors,m=>m.d===d);
    }
    const sameIndex=(a,b)=>!S.i64.compare(a,b,false);
    function monitorCall(name,args){
        const [c,m,i,g,t]=args;
        if(name==='RemoveChangeMonitorTimeout'){
            clearWhere(timers,item=>item.m===c&&sameIndex(item.index,m)&&item.timer===i,true);
            return;
        }
        if(!c||!m)fail('Missing control or monitor','ArgumentNullException');
        const d=paths.owner(c);
        if(name==='RemoveChangeMonitor'){
            if(!present(d))return;
            clearWhere(monitors,item=>item.d===d&&item.m===m&&sameIndex(item.index,i),true);
            clearWhere(timers,item=>item.m===m&&sameIndex(item.index,i));
            return;
        }
        if(!present(d))fail('Device for control has not been added');
        if(name==='AddChangeMonitor'){
            const block=paths.block(c);
            if(!block)fail('No state block for control');
            monitors.push({c,m,d,index:i,group:g,block,active:true});
        }else timers.push({c,m,d,index:g,timer:t,time:i,active:true});
    }
    function tickTimers(){
        if(!timers.length)return;
        const time=now();
        for(const item of timers.slice()){
            if(!item.active||item.time>time)continue;
            clearWhere(timers,t=>t===item,true);
            invoke(S.doc.inputEvents.monitors[1],item.m,[item.c,time,item.index,item.timer]);
        }
    }
    // Match exact raw bit ranges. For example a keyboard event may change
    // only one key even though it carries the state of the whole keyboard.
    function changed(block,current,previous,offset=0){
        const [byte,bit,bits]=block;
        const start=byte*8+bit,end=start+bits;
        for(let p=start;p<end;){
            const n=Math.min(end-p,8-(p&7)),k=p>>>3;
            const mask=((1<<n)-1)<<(p&7);
            if(((current[k-offset]||0)^(previous?.[k]||0))&mask)return true;
            p+=n;
        }
        return false;
    }
    function signal(d,prior,source,time){
        if(!prior)return;
        const pending=monitors.filter(m=>m.d===d&&changed(m.block,d.state,prior));
        if(!pending.length)return;
        const e=source||{valid:true,time,deviceId:65535,type:P.code('FAKE'),id:0,handled:false,payload:new Uint8Array()};
        const handled=e.handled,skipped=new Set();
        try{
            for(const item of pending)if(item.active&&!skipped.has(item)){
                invoke(S.doc.inputEvents.monitors[0],item.m,[item.c,time,pointer(e),item.index]);
                if(e.handled&&!handled){
                    for(const other of pending)if(other.m===item.m&&other.group===item.group)skipped.add(other);
                }
                e.handled=handled;
            }
        }finally{
            e.handled=handled;
            if(!source)e.valid=false;
        }
    }
    const ext='InputSystem.InputControlExtensions+',collection=ext+'InputEventControlCollection',
        enumerator=ext+'InputEventControlEnumerator';
    function controlsInEvent(p,flags,d,threshold){
        const e=p?.event;
        if(!e?.valid)fail('Missing event','ArgumentNullException');
        const packet=state.payload(e);
        if(!packet)fail('Expected a state or delta event');
        d=d||lookup(e.deviceId);
        if(!d)fail('Missing input device for event');
        return {$type:collection,$struct:true,p,flags,d,threshold};
    }
    function inEvent(list,presses=false,first=false,buttons=true){
        const {p,d,flags,threshold}=list;
        if(!p.event.valid)fail('Input event has expired','ObjectDisposedException');
        const packet=state.payload(p.event);
        if(!packet)fail('Device state format mismatch','InvalidOperationException');
        let {bytes,offset}=packet;
        if(packet.format!==state.describe(d).stateFormat){
            offset=contactOffset(d,packet);
            if(offset==null)fail('Device state format mismatch','InvalidOperationException');
        }
        const current=d.state,result=[];
        for(const node of paths.leaves(d)){
            const block=node.row[12],attr=node.row[9];
            if(!block||!(flags&8)&&attr&1||!(flags&4)&&attr&6)continue;
            const start=block[0]*8+block[1];
            if(start<offset*8||start+block[2]>(offset+bytes.length)*8)continue;
            if(flags&1&&!changed(block,bytes,state.defaults(d),offset))continue;
            if(flags&2&&!changed(block,bytes,current,offset))continue;
            if(presses&&buttons&&!(attr&8))continue;
            const control=paths.instance(node);
            if(threshold||first){
                const value=state.sample(control,bytes,offset,p.event.processedSticks)?.value;
                const strength=typeof value==='number'?Math.abs(value):value?Math.hypot(value.x,value.y,value.z||0,value.w||0):-1;
                if(strength>=0&&strength<threshold)continue;
                if(first){
                    const prior=current?state.sample(control,current,0,d.processedSticks)?.value:h.raw(control);
                    if(state.same(value,prior))continue;
                    return control;
                }
            }
            result.push(control);
            if(flags&16)for(let parent=node.parent;parent?.parent;parent=parent.parent)
                result.push(paths.instance(parent));
        }
        return first?null:result;
    }
    // A rebind is an event listener, not a poll of the winning action.
    // Expose every eligible control while the original event is valid.
    // Changes carry the complete and delta byte ranges used by monitors.
    function rebindWatch(before,after,on){
        listen('onEvent',before,on);
        listen('onAfterUpdate',after,on);
    }
    function rebindInputs(e,d,noisy){
        const list=state.payload(e);
        if(!list)return [];
        let offset=list.offset;
        if(list.format!==state.describe(d).stateFormat){
            offset=contactOffset(d,list);
            if(offset==null)return [];
        }
        const ptr=pointer(e),items=[],seen=new Set();
        for(const c of inEvent(controlsInEvent(ptr,4|16|(noisy?8:0),d,0))){
            if(seen.has(c))continue;
            seen.add(c);
            const span=paths.block(c);
            if(!span||span[0]<offset||span[0]+Math.ceil((span[1]+span[2])/8)>offset+list.bytes.length)continue;
            const sample=state.sample(c,list.bytes,offset,e.processedSticks);
            if(!sample)continue;
            const previous=d.state?state.sample(c,d.state,0,d.processedSticks)?.value:state.neutral(c);
            const magnitude=v=>typeof v==='number'?Math.abs(v):v?.x==null?-1:Math.hypot(v.x,v.y,v.z||0,v.w||0);
            const data=paths.rebindInfo(c);
            if(!data||!noisy&&data.noisy)continue;
            items.push({...data,ptr,c,prior:magnitude(previous),value:magnitude(sample.value),
                changed:!state.same(sample.value,previous),neutral:!changed(span,list.bytes,state.defaults(d),offset)});
        }
        return items;
    }
    function controlIter(name,x){
        switch(name){
            case 'get_eventPtr':return x.p;
            case 'GetEnumerator':return {$type:enumerator,$inputControls:true,$struct:true,
                list:x,items:inEvent(x),index:-1,disposed:false};
            case 'get_Current':return x.items[x.index]||null;
            case 'Reset':x.index=-1;return;
            case 'MoveNext':
                if(x.disposed||!x.list.p.event.valid)fail('Input event has expired','ObjectDisposedException');
                return +(++x.index<x.items.length);
            case 'Dispose':x.disposed=true;x.index=-1;return;
        }
        throw Error('Unknown input event control collection operation '+name);
    }
    function buttonEvent(name,p,magnitude,only){
        const first=name!=='GetAllButtonPresses';
        if(!p?.event?.valid||!state.payload(p.event))return name==='HasButtonPress'?0:first?null:[];
        if(magnitude==null||magnitude<0)magnitude=h.settings.defaultButtonPressPoint;
        const answer=inEvent(controlsInEvent(p,1,null,magnitude),true,first,only==null||!!only);
        return name==='HasButtonPress'?+!!answer:answer;
    }
    const padButtons=['dpad/up','dpad/down','dpad/left','dpad/right','buttonNorth','buttonEast',
        'buttonSouth','buttonWest','leftStickPress','rightStickPress','leftShoulder','rightShoulder','start','select'];
    const mouseButtons=['leftButton','rightButton','middleButton','forwardButton','backButton'];
    // Resolve each installed layout once. State offsets and padding come
    // from the target Input System, so hand and head records can be read
    // back by the same controls in Unity and by a remapped Lens device.
    const plans=new WeakMap();
    function trackedPacket(d){
        const {stateFormat,stateSizeInBytes}=state.describe(d);
        if(!stateSizeInBytes)return;
        let plan=plans.get(d);
        if(!plan){
            plan=[];
            for(const node of paths.roots(d)){
                const block=node.row[12];
                if(!block||node.row[9]&6)continue;
                plan.push({c:paths.instance(node),block});
            }
            plans.set(d,plan);
        }
        const bytes=new Uint8Array(stateSizeInBytes);
        for(const {c,block} of plan){
            const value=h.raw(c);
            if(value)state.store(block,value,bytes,0);
        }
        return state.statePacket(stateFormat,bytes);
    }
    function hardwarePacket(d){
        if(d.device==='touchscreen')return state.statePacket(state.describe(d).stateFormat,screenState(d));
        if(tracked.includes(d.layout))return trackedPacket(d);
        const read=name=>h.raw(h.control(d.path+'/'+name,null,true));
        let processed=0;
        const x=state.zero(ns+d.layout+'State');
        if(!x)return;
        if(d.layout==='Keyboard'){
            for(const [bit,name] of prefix)if(read(name)>0)x['k'+(bit>>>5)]|=1<<(bit&31);
        }else{
            const gamepad=d.layout==='Gamepad';
            const list=gamepad?padButtons:mouseButtons;
            for(let i=0;i<list.length;i++)if(read(list[i])>0)x.buttons|=1<<i;
            if(gamepad)for(const key of ['leftStick','rightStick']){
                const stick=h.stick(h.control(d.path+'/'+key,null,true));
                if(stick?.processed)processed|=key==='leftStick'?1:2;
                x[key]=stick?.raw??read(key);
            }
            for(const key of gamepad?['leftTrigger','rightTrigger']:['position','delta','scroll'])x[key]=read(key);
        }
        const packet=state.full(x);
        packet.processedSticks=processed;
        return packet;
    }
    const deferred=()=>h.settings.updateMode!==1||!!listeners.onBeforeUpdate;
    function capture(){
        // Fixed updates can run less often than samples from the Lens and
        // manual mode may skip an arbitrary number of render frames.
        sampleHardware();
    }
    function suspend(){
        hardwareSamples.clear();
        for(const d of h.hardware())if(d.device!=='touchscreen'&&d.state){
            d.state.fill(0);h.dirty(d);
        }
        // A hand or panel press seen just before tracking stopped must not
        // fire after resume. Queued software events remain independent.
        discardHardware();
        const behavior=h.settings.backgroundBehavior;
        if(behavior===2)return;
        for(const d of added.slice()){
            if(!d.added||d.disabled||!behavior&&h.library?.background(d))continue;
            enable(d,false);
            if(d.added&&d.disabled)background.add(d);
        }
    }
    function resume(){
        for(const d of Array.from(background)){
            if(background.delete(d)&&d.added&&d.disabled)enable(d,true);
        }
    }
    function discardHardware(device){
        let kept=0;
        for(const event of localQueues){
            if(event.hardware&&(!device||device.deviceId===event.deviceId))pendingBytes-=P.size(event);
            else localQueues[kept++]=event;
        }
        localQueues.length=kept;
    }
    function sampleHardware(){
        // Only pay to encode a physical sample when an input client needs
        // events or a replay has taken control of this device.
        const primary=h.hardware();
        for(const d of hardwareSamples.keys())if(!primary.includes(d)){
            // A cached logical device can come back with the same identity
            // and all-zero controls. Its previous state must not reappear.
            hardwareSamples.delete(d);
            discardHardware(d);
            d.state=null;d.processedSticks=0;d.lastInputTime=undefined;
            h.dirty(d);
        }
        for(const d of primary){
            if(d.disabled&&!d.keepEvents||removed.has(d)||!families.includes(d.layout))continue;
            if(d.device==='touchscreen'){
                if(h.contacts)h.contacts(d).drain((x,panelContact)=>{
                    queue({...state.full(x),deviceId:d.deviceId,valid:true,time:now(),panelContact,hardware:true});
                });
                continue;
            }
            const staged=deferred()&&!!paths.block(d);
            if(!staged&&!listeners.onEvent&&!listeners.onChange&&!d.state&&!monitors.length&&!h.users?.waiting())continue;
            const packet=hardwarePacket(d);
            if(!packet)continue;
            // Before the first event, a cold read must return the previous
            // control state, even when the adapter already has a fresh pose.
            if(staged&&!d.state){
                d.state=new Uint8Array(state.describe(d).stateSizeInBytes);
                h.dirty(d);
            }
            const previous=hardwareSamples.get(d),next=packet.payload;
            if(d.device==='mouse'){
                // MouseState starts after the four-byte format. A frame's
                // scroll is one pulse even across multiple fixed/manual
                // steps. Pointer delta already measures each sampling gap.
                const wheel=S.screen.mouse?.scroll,view=new DataView(next.buffer,next.byteOffset,next.length);
                const fresh=d.sampleFrame!==S.time.frameCount;
                view.setFloat32(20,fresh?wheel?.x||0:0,true);
                view.setFloat32(24,fresh?wheel?.y||0:0,true);
                d.sampleFrame=S.time.frameCount;
            }
            if(previous&&previous.processedSticks===packet.processedSticks&&previous.payload.length===next.length&&
                previous.payload.every((b,i)=>d.device==='mouse'&&i>=12&&i<28?!next[i]:b===next[i]))continue;
            hardwareSamples.set(d,packet);
            if(!previous&&!next.subarray(4).some(b=>b))continue;
            submit(d,{...packet,hardware:true});
        }
    }
    function stream(source){
        if(!source)fail('Missing trace stream','ArgumentNullException');
        const slots=S.doc.inputEvents.streams;
        if(!slots)fail('Stream operations were not exported','InvalidOperationException');
        return (i,...args)=>S.run(S.method(slots[i],source),[source,...args]);
    }
    function write(source,bytes){
        if(typeof source==='string')return S.storage.file('WriteAllBytes',[source,bytes]);
        const call=stream(source);
        for(let i=0;i<bytes.length;i+=32768){
            const block=Array.from(bytes.subarray(i,i+32768));
            S.boxes?.tag(block,'System.Byte[]');
            call(4,block,0,block.length);
        }
        call(5);
    }
    function readTrace(source){
        if(typeof source==='string')return P.readTrace(S.storage.file('ReadAllBytes',[source]));
        const call=stream(source),start=S.i64.value(call(1)),length=S.i64.value(call(0))-start;
        if(!Number.isSafeInteger(length)||length<0||length>16*1024*1024)fail('Invalid input trace length','IO.IOException');
        const bytes=new Uint8Array(length),scratch=S.array(Math.min(length,32768),0);
        S.boxes?.tag(scratch,'System.Byte[]');
        for(let i=0;i<length;){
            const count=Math.min(length-i,scratch.length),n=call(3,scratch,0,count);
            if(!Number.isSafeInteger(n)||n<1||n>count)fail('Truncated input trace','IO.EndOfStreamException');
            bytes.set(n===scratch.length?scratch:scratch.slice(0,n),i);
            i+=n;
        }
        const file=P.readTrace(bytes);
        call(2,start+file.cursor);
        return file;
    }
    const traces=polyInputTraces(S,P,{
        now,listen:(fn,on)=>listen('onEvent',fn,on),before:(fn,on)=>listen('onBeforeUpdate',fn,on),
        describe:state.describe,queue,create:layout=>create(layout),remove,four:state.four,
        platform:()=>S.doc.inputEvents.platform,fixed:()=>h.settings.updateMode===2,read:readTrace,write
    });
    const disposable=x=>!!x&&(x.$inputSubscription||x.$inputControls||x.$type===trace||x.$type===trace+'+ReplayController'||!!x.$inputTrace);
    const iter=(name,x)=>x.$inputControls?controlIter(name,x):traces.iter(name,x);
    const dispose=x=>x.$inputSubscription?unsubscribe(x):x.$inputTrace||x.$inputControls?
        iter('Dispose',x):traces.call(x.$type,'Dispose',x,[]);
    function sameAddress(p,q){
        if(p===q)return true;
        if(!p||!q||!p.raw&&!q.raw)return false;
        return memory.compare('===',P.address(p),P.address(q));
    }
    function eventPtr(name,x,args,generic){
        const [a,b]=args,e=x?.event?.valid?x.event:null;
        const same=(left,right)=>{
            const p=left?.event,q=right?.event;
            return sameAddress(p,q)||!!p&&!!q&&p.id===q.id&&p.time===q.time&&p.type===q.type&&p.handled===q.handled&&
                p.deviceId===q.deviceId&&p.payload.length===q.payload.length&&p.payload.every((v,i)=>v===q.payload[i]);
        };
        switch(name){
            case 'get_valid':return +!!e;
            case 'get_handled':return +!!e?.handled;
            case 'get_id':return e?.id||0;
            case 'get_deviceId':return e?.deviceId||0;
            case 'get_time':return e?.time||0;
            case 'get_sizeInBytes':return e?P.size(e):0;
            case 'get_type':return state.four(e?.type||0);
            case 'IsA':{
                const code=binary.eventType(generic);
                return +(code!=null&&!!e&&e.type===code);
            }
            case 'ToPointer':case 'get_data':return P.address(e);
            case 'Next':return pointer(e?.raw?P.pointed(memory.add(e.raw,P.align(P.size(e)))):e?.next||null);
            case 'Equals':return +(!!a&&(a.$box?a.value:a).$type===ns+'InputEventPtr'&&same(x,a.$box?a.value:a));
            case 'op_Equality':return +sameAddress(a?.event,b?.event);
            case 'op_Inequality':return +!sameAddress(a?.event,b?.event);
            case 'GetHashCode':return e?e.id^e.type^e.deviceId:0;
            case 'ToString':return e?'id='+e.id+' type='+P.text(e.type)+' device='+e.deviceId+' size='+P.size(e)+' time='+e.time:'null';
        }
        if(!e)fail('Input event has expired','InvalidOperationException');
        switch(name){
            case 'set_handled':e.handled=!!a;return;
            case 'set_deviceId':e.deviceId=a&65535;return;
            case 'set_id':e.id=a&0x7fffffff;return;
            case 'set_time':e.time=a;return;
        }
        throw Error('Unknown input event operation '+name);
    }
    function defaultValue(c){
        if(!c)fail('Missing control','ArgumentNullException');
        const d=paths.owner(c);
        if(!d)fail('Missing device','InvalidOperationException');
        const bytes=state.defaults(d);
        return state.sample(c,bytes)?.value??state.neutral(c);
    }
    function atDefault(c,noisy=false){
        if(!c)fail('Missing control','ArgumentNullException');
        const d=paths.owner(c),block=paths.block(c);
        if(!d||!block)return state.same(h.raw(c),state.neutral(c));
        let current=d.state;
        if(!current){
            const packet=hardwarePacket(d);
            if(!packet)return state.same(h.raw(c),state.neutral(c));
            current=state.payload(packet).bytes;
        }
        const base=state.defaults(d);
        if(!noisy)return !changed(block,current,base);
        const lo=block[0]*8+block[1],end=lo+block[2];
        for(const {row} of paths.leaves(d)){
            const b=row[12],pos=b[0]*8+b[1];
            if(row[9]&1||pos<lo||pos+b[2]>end)continue;
            if(changed(b,current,base))return false;
        }
        return true;
    }

    // State pointers address device-relative bytes. Unity can hand a
    // control a delta whose first byte is in the middle of its device. Keep
    // the logical origin while restricting all access to the actual packet.
    const memory=S.pointers;
    const requirePtr=p=>{
        if(!p)fail('Null input state pointer','ArgumentNullException');
        return memory.convert(p);
    };
    function controlSpan(c){
        if(!c)fail('Missing control','ArgumentNullException');
        const block=paths.block(c);
        if(!block)fail('No state block for '+c.path,'NotSupportedException');
        const [byte,bit,bits,format]=block,start=byte+(bit>>>3),shift=bit&7;
        return {start,shift,bits,format,length:Math.ceil((shift+bits)/8)};
    }
    function eventAddress(c,p){
        const e=p?.event;
        if(!c||!e?.valid)fail('Expected a control and valid input event','ArgumentNullException');
        const ref=state.payload(e);
        if(!ref)fail('Expected a state event or delta state event');
        if(!state.accepts(c,ref))return 0;
        const span=controlSpan(c);
        if(span.start<ref.offset||span.start+span.length>ref.offset+ref.bytes.length)return 0;
        if(e.raw){
            const start=20+e.payload.length-ref.bytes.length;
            return memory.add(memory.window(memory.add(e.raw,start),ref.bytes.length),-ref.offset);
        }
        const addr=memory.borrow(ref.bytes,e,()=>{
            if(!e.valid)fail('Input event has expired','ObjectDisposedException');
        });
        return memory.add(addr,-ref.offset);
    }
    function sliceAt(span,addr){
        const {start,length}=span;
        if(addr instanceof Uint8Array)return addr.subarray(start,start+length);
        return memory.bytes(memory.add(requirePtr(addr),start),length);
    }
    function readState(c,addr,raw=false){
        const span=controlSpan(c);
        const values=state.sample(c,sliceAt(span,addr),span.start);
        if(!values)fail('Cannot read '+span.format+' on '+c.path,'NotSupportedException');
        return raw?values.raw:values.value;
    }
    function writeState(c,value,addr){
        const span=controlSpan(c);
        const point=memory.add(requirePtr(addr),span.start);
        // Read-modify-write so changing one button never drops its neighbors.
        const bytes=memory.bytes(point,span.length);
        state.writeControl(c,value,bytes,span.start);
        memory.transfer(point,bytes,true);
    }
    function equalBytes(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i])}
    function compareState(c,first,second,mask,ignoreNoise){
        const span=controlSpan(c),{shift,bits,start}=span;
        const a=sliceAt(span,first),b=sliceAt(span,second),filters=mask&&sliceAt(span,mask);
        function same(offset,count){
            for(let pos=offset;pos<offset+count;){
                const index=pos>>>3,n=Math.min(8-(pos&7),count+offset-pos);
                let test=((1<<n)-1)<<(pos&7);
                if(filters)test&=bits===1?~filters[index]:filters[index];
                if((a[index]^b[index])&test)return false;
                pos+=n;
            }
            return true;
        }
        if(ignoreNoise){
            const low=start*8+shift,high=low+bits;
            for(const {row} of paths.leaves(paths.owner(c))){
                const block=row[12];
                if(!block||row[9]&1)continue;
                const pos=block[0]*8+block[1],lo=Math.max(pos,low),hi=Math.min(pos+block[2],high);
                if(lo<hi&&!same(lo-start*8,hi-lo))return false;
            }
            return true;
        }
        return same(shift,bits);
    }
    // These buffers contain the CLR value, not the packed device bits.
    // In particular one button bit is a four-byte float in a value buffer.
    function valueFormat(c){
        const type=paths.call('InputSystem.InputControl','get_valueType',c,[]);
        switch(type){
            case 'System.Single':return ['FLT ',4];
            case 'System.Double':return ['DBL ',8];
            case 'System.Int32':case 'InputSystem.TouchPhase':return ['INT ',4];
            case 'System.UInt32':return ['UINT',4];
            case 'Vector2':return ['VEC2',8];
            case 'Vector3':return ['VEC3',12];
            case 'Quaternion':return ['QUAT',16];
            case 'InputSystem.LowLevel.TouchState':return ['TOUC',56];
            default:fail('Unknown buffer layout '+type,'NotSupportedException');
        }
    }
    function encodeValue(c,value){
        const [format,size]=valueFormat(c),bytes=new Uint8Array(size);
        state.store([0,0,size*8,format],value,bytes,0);
        return bytes;
    }
    function valueBuffer(c,ptr,capacity,save){
        const [format,size]=valueFormat(c);
        ptr=requirePtr(ptr);
        if(!Number.isInteger(capacity)||capacity<size)fail('Input value needs '+size+' bytes');
        if(save!==undefined){memory.transfer(ptr,encodeValue(c,save),true);return}
        const bytes=memory.bytes(ptr,size),view=new DataView(bytes.buffer);
        const f=index=>view.getFloat32(index,true);
        switch(format){
            case 'FLT ':return f(0);
            case 'DBL ':return view.getFloat64(0,true);
            case 'INT ':return view.getInt32(0,true);
            case 'UINT':return view.getUint32(0,true);
            case 'VEC2':return {x:f(0),y:f(4)};
            case 'VEC3':return M.v(f(0),f(4),f(8));
            case 'QUAT':return M.q(f(0),f(4),f(8),f(12));
            case 'TOUC':return state.takeTouch(view);
        }
    }
    const boxed=(c,v)=>S.boxes.wrap(h.kind(c,v),v);
    const currentBytes=c=>binary.currentBytes(paths.owner(c));
    function controlMemory(name,c,args){
        const [a,b,d]=args;
        switch(name){
            case 'ReadValueFromState':case 'ReadValueFromStateWithCaching':return readState(c,a);
            case 'ReadUnprocessedValueFromState':case 'ReadUnprocessedValueFromStateWithCaching':return readState(c,a,true);
            case 'ReadValueFromStateAsObject':return boxed(c,readState(c,a));
            case 'ReadValueFromStateIntoBuffer':return valueBuffer(c,b,d,readState(c,a));
            case 'ReadValueFromBufferAsObject':return boxed(c,valueBuffer(c,a,b));
            case 'WriteValueFromBufferIntoState':return writeState(c,valueBuffer(c,a,b),d);
            case 'WriteValueFromObjectIntoState':{
                if(a==null)fail('Missing input value','ArgumentNullException');
                const value=a.$box?a.value:a;
                const type=paths.call('InputSystem.InputControl','get_valueType',c,[]);
                if(type.startsWith('System.')&&typeof value!=='number'){
                    if(!Number.isFinite(Number(value)))fail('Incompatible value type','InvalidCastException');
                    return writeState(c,Number(value),b);
                }
                if(type==='Vector2'&&value?.y===undefined||type==='Vector3'&&value?.z===undefined||
                    type==='Quaternion'&&value?.w===undefined)fail('Incompatible control type','InvalidCastException');
                return writeState(c,value,b);
            }
            case 'WriteValueIntoState':return writeState(c,a,b);
            case 'CompareValue':
                return +!equalBytes(encodeValue(c,readState(c,a)),encodeValue(c,readState(c,b)));
            case 'EvaluateMagnitude':
                if(args.length)return h.magnitude(readState(c,a));
        }
        return pass;
    }
    function stateAccess(name,args){
        const [c,a,b,d]=args;
        switch(name){
            case 'GetStatePtrFromStateEvent':return eventAddress(c,a);
            case 'ReadValueIntoBuffer':return valueBuffer(c,a,b,readState(c,currentBytes(c)));
            case 'HasValueChangeInState':return controlMemory('CompareValue',c,[currentBytes(c),a]);
            case 'CompareStateIgnoringNoise':return +compareState(c,currentBytes(c),a,null,true);
            case 'CompareState':return args.length===4?+compareState(c,a,b,d):+compareState(c,currentBytes(c),a,b);
            case 'CheckStateIsAtDefault':case 'CheckStateIsAtDefaultIgnoringNoise':
                if(args.length>1)return +compareState(c,state.defaults(paths.owner(c)),a,b,name.endsWith('Noise'));
                break;
            case 'WriteValueIntoState':{
                if(args.length===2)return writeState(c,readState(c,currentBytes(c)),a);
                if(!b?.$ref)return writeState(c,a,b);
                const source=S.get(b),packet=binary.queueState(source,source.$type);
                const span=controlSpan(c);
                if(span.start+span.length>state.payload(packet).bytes.length)fail('State is too small');
                state.toEvent(c,packet,a);
                S.write(b,binary.unpack(source.$type,{...packet,valid:true}));
                return;
            }
            case 'QueueValueChange':{
                if(!c)fail('Missing control','ArgumentNullException');
                const owner=paths.owner(c);
                const packet=state.statePacket(state.describe(owner).stateFormat,binary.currentBytes(owner));
                state.toEvent(c,packet,a);
                submit(owner,packet,b);return;
            }
            case 'AccumulateValueInEvent':{
                if(!c||!b?.event?.valid)fail('Expected control and event','ArgumentNullException');
                const v=state.fromEvent(c,b.event,true);
                if(v!==undefined)state.toEvent(c,b.event,readState(c,a,true)+v);
                return;
            }
        }
        return pass;
    }
    function extension(name,args){
        const result=stateAccess(name,args);
        if(result!==pass)return result;
        const [a,b,c]=args;
        if(name==='CheckStateIsAtDefault'||name==='CheckStateIsAtDefaultIgnoringNoise')return +atDefault(a,name.endsWith('Noise'));
        if(name==='ReadDefaultValueAsObject'){
            const v=defaultValue(a);
            return S.boxes.wrap(h.kind(a,v),v);
        }
        if(name==='IsActuated'&&a&&paths.block(a)&&atDefault(a))return 0;
        if(name==='EnumerateControls')return controlsInEvent(a,b,c,args[3]);
        if(name==='EnumerateChangedControls')return controlsInEvent(a,2,b,c);
        if(name==='GetFirstButtonPressOrNull'||name==='GetAllButtonPresses'||name==='HasButtonPress')
            return buttonEvent(name,a,b,c);
        if(name==='WriteValueIntoEvent'){
            if(!c?.event?.valid)fail('Expected a valid input event');
            P.mutate(c.event,event=>state.toEvent(a,event,b));return;
        }
        if(name==='ReadValueFromEvent'||name==='ReadUnprocessedValueFromEvent'||name==='ReadValueFromEventAsObject'||
            name==='HasValueChangeInEvent'||name==='ResetToDefaultStateInEvent'){
            if(!a||!b?.event?.valid)fail('Expected a control and valid input event');
            const value=state.fromEvent(a,b.event,name==='ReadUnprocessedValueFromEvent');
            const zero=state.neutral(a);
            if(name==='HasValueChangeInEvent'){
                if(value===undefined)return 0;
                const current=read(a)?.value??h.raw(a);
                return +!state.same(value,current);
            }
            if(name==='ResetToDefaultStateInEvent'){
                if(value===undefined)return 0;
                return P.mutate(b.event,event=>state.resetInEvent(a,event));
            }
            if(name==='ReadValueFromEventAsObject')return value===undefined?null:S.boxes.wrap(h.kind(a,value),value);
            if(c?.$ref){S.write(c,value??zero);return +(value!==undefined)}
            return value??zero;
        }
        return pass;
    }
    function stateApi(name,args,generic){
        const [a,b]=args;
        switch(name){
            case 'get_currentTime':return now();
            case 'get_currentUpdateType':return updateType;
            case 'get_updateCount':return stepCount;
            case 'add_onChange':case 'remove_onChange':listen('onChange',a,name[0]==='a');return;
            case 'IsIntegerFormat':return +['BIT ','SBIT','INT ','UINT','SHRT','USHT','BYTE','LNG ','ULNG'].includes(P.text(a.code));
            case 'AddChangeMonitor':case 'AddChangeMonitorTimeout':
            case 'RemoveChangeMonitor':case 'RemoveChangeMonitorTimeout':return monitorCall(name,args);
            case 'Change':{
                if(!a)fail('Missing control','ArgumentNullException');
                const d=checked(paths.owner(a)),value=S.get(b);
                if(value?.$type===ns+'InputEventPtr'){
                    if(!value.event?.valid)fail('Expected a valid event');
                    const p=state.payload(value.event);
                    if(!p)return;
                    if(p.format!==state.describe(d).stateFormat)fail('Device state format mismatch');
                    apply(d,value.event,value.event,false);return;
                }
                const source=args[3]?.event?.valid?args[3].event:null;
                const bits=paths.block(a);
                if(!a.$device&&(!bits||bits[1]||bits[2]%8))fail('Expected a byte-aligned control');
                const e={...binary.deltaState(a,value,generic,true),deviceId:d.deviceId,id:0,time:source?source.time:now(),valid:true};
                try{apply(d,e,source,false)}finally{e.valid=false}
                return;
            }
        }
        throw Error('Unknown input state method '+name);
    }
    // A native session reports opaque controller IDs. Keep those IDs
    // separate from InputDevice.deviceId and the legacy joystick index.
    const connectedPads=new Map(),unplugged=[];
    function releasePad(p){
        for(const d of p.devices){
            if(!present(d))continue;
            discardHardware(d);
            // Removal re-resolves the surviving controls. A separate
            // ResetDevice would cancel pass-through actions on other pads.
            remove(d);
            unplugged.push(d);
            h.notify(d,2);
        }
        if(p.slot<=16)S.legacy?.setGamepad(null,p.slot);
        connectedPads.delete(p.id);
    }
    function joinPad(info){
        const p={...info,devices:[],touches:new Map(),nextTouch:1};
        const open=(layout,role)=>{
            const index=unplugged.findIndex(d=>d.controllerId===info.id&&d.controllerRole===role&&
                d.layout===layout&&d.description.product===info.name);
            let d;
            if(index>=0){
                [d]=unplugged.splice(index,1);
                d.lastInputTime=undefined;d.lastInputStep=undefined;
                add(d);
                h.notify(d,3);
            }else{
                const description={$type:'InputSystem.Layouts.InputDeviceDescription',$struct:true,
                    deviceClass:role==='buttons'?'Gamepad':layout,product:info.name,interfaceName:'SnapOS'};
                d=create(layout,null,description,null,{controllerId:info.id,controllerRole:role,m_DeviceFlags:16});
            }
            p.devices.push(d);
            return d;
        };
        p.buttons=open(h.layouts?.gamepad(info.layout)||'Gamepad','buttons');
        if(settings.motion&&info.motion){
            if(sensor('Gyroscope')&&S.doc.inputPaths.Gyroscope)p.spin=open('Gyroscope','angularVelocity');
            if(sensor('Accelerometer')&&S.doc.inputPaths.Accelerometer)p.force=open('Accelerometer','acceleration');
        }
        if(settings.touchpad&&info.touch)p.surface=open('Touchscreen','touch');
        connectedPads.set(p.id,p);
        if(p.slot<=16)S.legacy?.setGamepad({name:p.name},p.slot);
        return p;
    }
    function padTouch(p,[id,phase,x,y]){
        let finger=p.touches.get(id);
        if(phase===1){
            if(finger||p.touches.size>=10)return;
            finger={id:p.nextTouch++};p.touches.set(id,finger);
        }
        if(!finger)return;
        const value=state.zero(contactType),pos=value.position;
        pos.x=x*S.call('Screen','get_width',null,[]);
        pos.y=(1-y)*S.call('Screen','get_height',null,[]);
        if(finger.position)value.delta=M.v2(pos.x-finger.position.x,pos.y-finger.position.y);
        value.touchId=finger.id;value.phaseId=phase;
        value.pressure=phase===1||phase===2?1:0;
        if(!value.pressure)p.touches.delete(id);
        else finger.position=pos;
        return state.full(value);
    }
    const settings=S.doc.gameControllers||{};
    function sensorSample(d,values){
        if(!present(d)||!d.$sensorBridge||d.disabled)return;
        const bytes=state.defaults(d).slice();
        for(const node of paths.roots(d)){
            if(node.row?.[12]&&Object.prototype.hasOwnProperty.call(values,node.name))
                state.store(node.row[12],values[node.name],bytes,0);
        }
        submit(d,{...state.statePacket(state.describe(d).stateFormat,bytes),hardware:true},now());
    }
    function controller({kind,pad,value},lag=0){
        if(kind==='sync'||kind==='reset'){
            for(const p of connectedPads.values())if(kind==='reset'||!value.includes(p.id))releasePad(p);
            return;
        }
        let p=connectedPads.get(pad.id);
        if(kind==='disconnect'){if(p)releasePad(p);return}
        if(kind==='connect'){
            if(p&&(p.layout!==pad.layout||p.slot!==pad.slot||p.name!==pad.name)){
                releasePad(p);p=null;
            }
            if(!p)joinPad(pad);
            else{
                // Paused sessions discard native input and cannot know
                // which touches ended. Sensors may opt into background
                // operation, so the normal focus reset isn't sufficient.
                p.touches.clear();
                for(const d of p.devices)if(present(d)){
                    discardHardware(d);
                    if(d!==p.buttons)reset(d,true);
                }
            }
            return;
        }
        if(!p)return;
        const send=(d,packet)=>{
            if(!packet||!present(d)||d.disabled&&!d.keepEvents)return;
            const time=Math.max(0,d.lastInputTime??0,now()-lag);
            submit(d,{...packet,hardware:true},time);
        };
        if(kind==='state'){
            const values={...value,start:value.startButton,select:value.selectButton,
                leftStickPress:value.leftStickButton,rightStickPress:value.rightStickButton};
            if(p.slot<=16)S.legacy?.setGamepad(value,p.slot);
            send(p.buttons,state.padPacket(p.buttons,values));
        }else if(kind==='motion'){
            const vector=(d,vec)=>{
                if(!d)return;
                const bytes=state.defaults(d).slice();
                const row=paths.roots(d).find(n=>n.name===d.controllerRole)?.row;
                if(row?.[12]?.[3]!=='VEC3')return;
                // The controller is already in landscape gameplay axes.
                // Convert to the same portrait device frame as the headset.
                state.store(row[12],M.orientSensor(3,M.v(...vec),true),bytes,0);
                send(d,state.statePacket(state.describe(d).stateFormat,bytes));
            };
            vector(p.spin,value[0]);vector(p.force,value[1]);
        }else if(kind==='touch'&&p.surface)send(p.surface,padTouch(p,value));
    }
    function system(name,args,generic){
        const [a,b,c]=args;
        switch(name){
            case 'get_disconnectedDevices':return unplugged.slice();
            case 'FlushDisconnectedDevices':
                for(const d of unplugged.splice(0)){
                    byName.delete(d.path.slice(1,-1));h.retire(d);
                }
                return;
            case 'AddDevice':
                if(a?.$device)return add(a);
                if(a?.$type==='InputSystem.Layouts.InputDeviceDescription')return create(h.library.match(a,true),null,{...a,$struct:true});
                return generic?create(generic,a):create(a,b);
            case 'RemoveDevice':remove(a);return;
            case 'ResetDevice':reset(a,!!b);return;
            case 'DisableDevice':enable(a,false,!!b);return;
            case 'EnableDevice':enable(a,true);return;
            case 'QueueEvent':return queue(binary.encode(S.get(a)));
            case 'QueueStateEvent':return submit(a,binary.queueState(b,generic),c);
            case 'QueueDeltaStateEvent':return submit(paths.owner(a),binary.deltaState(a,b,generic),c);
            case 'QueueConfigChangeEvent':return submit(a,{type:P.code('DCFG'),payload:new Uint8Array()},b);
            case 'QueueTextEvent':{
                const payload=new Uint8Array(4);
                new DataView(payload.buffer).setUint32(0,b,true);
                return submit(a,{type:P.code('TEXT'),payload},c);
            }
            case 'get_onEvent':return state.zero(ns+'InputEventListener');
            case 'set_onEvent':return;
            case 'add_onBeforeUpdate':case 'remove_onBeforeUpdate':
            case 'add_onAfterUpdate':case 'remove_onAfterUpdate':
                listen(name.slice(name.indexOf('_')+1),a,name[0]==='a');return;
            case 'Update':return h.tick();
        }
        return pass;
    }
    function call(type,name,x,args,generic,target,param){
        const [a,b]=args;
        if(x&&(type==='InputSystem.InputControl'||type==='InputSystem.InputControl`1'||type.startsWith('InputSystem.Controls.'))){
            const value=controlMemory(name,x,args);
            if(value!==pass)return value;
        }
        if(type===trace||type.startsWith(trace+'+'))return traces.call(type,name,x,args,param);
        if(type===ns+'InputEventPtr'){
            if(name==='op_Implicit'&&a?.$type===type)return P.address(a.event);
            if(name==='.ctor'||name==='From'||name==='op_Implicit'){
                const value=pointer(P.pointed(a));
                if(target?.$ref)S.write(target,value);
                return value;
            }
            if(x?.event&&!x.event.raw&&!x.event.payload)return pass;
            return eventPtr(name,x,args,generic);
        }
        if(type===collection||type===enumerator)return controlIter(name,x);
        if(type===ns+'InputEventListener'){
            if(name==='Subscribe')return subscribe(a);
            if(name==='op_Addition'||name==='op_Subtraction'){
                listen('onEvent',b,name==='op_Addition');
                return a;
            }
            throw Error('Unknown input listener method '+name);
        }
        if(type===ns+'InputState')return stateApi(name,args,generic);
        if(type.startsWith(ns)){
            const result=binary.call(type,name,x,args,generic,target);
            if(result!==pass)return result;
        }
        if(type===contactType&&(name==='get_Format'||name==='get_format'))return state.four(contactFormat);
        if(type==='InputSystem.Utilities.FourCC'||type===ns+'KeyboardState'||type===ns+'GamepadState'||type===ns+'MouseState'||type===ns+'PenState'){
            const value=type==='InputSystem.Utilities.FourCC'?state.fourCall(name,x,args):state.structure(type,name,x,args);
            if(name==='.ctor'&&target?.$ref)S.write(target,value);
            return value;
        }
        if(type==='InputSystem.InputSystem')return system(name,args,generic);
        if(name==='ReadDefaultValue'&&x)return defaultValue(x);
        if(type==='InputSystem.InputControlExtensions')return name==='CopyState'?binary.copyState(args,generic):extension(name,args);
        if(type==='InputSystem.InputDevice'){
            if(name==='get_enabled')return +(!x.disabled&&present(x));
            if(name==='get_lastUpdateTime')return x.lastInputTime||0;
            if(name==='get_wasUpdatedThisFrame')return +(x.lastInputStep===stepCount);
        }
        if(name==='MakeCurrent'&&x?.$device){makeCurrent(x);return}
        if(type==='InputSystem.LocationSensor'&&
            /^(get_status|get_isEnabledByUser|Configure|ResetConfiguration)$/.test(name))
            return S.sensors?S.sensors.location(name,x,args):name.startsWith('get_')?0:undefined;
        if(type==='InputSystem.Sensor'){
            if(x?.$sensorBridge&&x.motionRate&&name.endsWith('_samplingFrequency')){
                if(name==='get_samplingFrequency')return x.motionRate;
                if(Number.isFinite(a)&&a>0)x.motionRate=a;
                return;
            }
            if(name==='get_samplingFrequency')fail('A queued sensor has no hardware sample clock','NotSupportedException');
            if(name==='set_samplingFrequency')return;
        }
        if(sensor(type.slice(12))){
            const label=type.slice(12);
            if(name==='get_current')return current(label);
            if(name==='get_'+sensor(label))return paths.call('InputSystem.InputControl','get_Item',x,[sensor(label)]);
            if(label==='Joystick'&&name==='get_all')return devices().filter(d=>d.layout==='Joystick');
            if(name.startsWith('get_')&&sensor(label).split(' ').includes(name.slice(4)))
                return paths.call('InputSystem.InputControl','TryGetChildControl',x,[name.slice(4)]);
        }
        if(type==='InputSystem.Mouse'&&name==='WarpCursorPosition'){
            // SPECS has no operating system cursor. Queue just the software
            // position, preserving button, click, wheel and pointer state.
            if(!Number.isFinite(a?.x)||!Number.isFinite(a?.y))fail('Expected a finite cursor position');
            const d=checked(x);
            return submit(d,state.part(h.control(d.path+'/position'),a));
        }
        if(name==='get_current'&&type==='InputSystem.Pointer')return current('Pointer');
        if(name==='get_current'&&families.includes(type.slice(12)))return current(type.slice(12));
        if(type==='InputSystem.Gamepad'&&name==='get_all')return devices().filter(d=>d.device==='gamepad');
        if((type==='InputSystem.Keyboard'||type===ns+'ITextInputReceiver')&&x?.$local){
            if(name==='add_onIMECompositionChange'||name==='remove_onIMECompositionChange'){
                x.onIme=S.combine(x.onIme,a,name[0]==='r');return;
            }
            if(name==='OnIMECompositionChanged'){S.broadcast(x.onIme,[a]);return}
            if(name==='add_onTextInput'||name==='remove_onTextInput'){
                x.onText=S.combine(x.onText,a,name[0]==='r');return;
            }
            if(name==='OnTextInput'){S.broadcast(x.onText,[a]);return}
            if(name==='get_allKeys'||name==='FindKeyOnCurrentKeyboardLayout'){
                const keys=prefix.map(([,key])=>h.control(x.path+'/'+key));
                return name==='get_allKeys'?keys:keys.find(k=>k.name===String(a).toLowerCase())||null;
            }
        }
        return pass;
    }
    const suppressed=c=>!!suppressedDevice&&!!c&&(c.sourceDevice||paths.owner(c))===suppressedDevice;
    return {controller,sensorSample,listen:(fn,on)=>listen('onEvent',fn,on),sensor,create,recreate,remove,rebindWatch,rebindInputs,capture,suspend,resume,get deferred(){return deferred()},suppressed,get processing(){return processing},get updateCount(){return stepCount},get dispatchTime(){return dispatchTime},call,pass,zero:type=>state.zero(type)||binary.zero(type)||h.library?.zero(type),iter,dispose,disposable,named,multiple,devices,read,update};
}
