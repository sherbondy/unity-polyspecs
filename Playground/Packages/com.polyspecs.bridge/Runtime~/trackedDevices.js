// UnityEngine.XR input uses the same head and hand poses as XR Hands.
// Snapshot vectors in the tracking origin, never in Lens centimeters.
// Keep the history and joint derivative paths out of games that don't ask.
function polyXRDevices(M,S){
    const {v,q,sub,scale,product,inv,qnorm,copy}=M;
    const device='XR.InputDevice',stateType='XR.XRNodeState',usageType='XR.InputFeatureUsage',
        typed=usageType+'`1',hand='XR.Hand',bone='XR.Bone',caps='XR.HapticCapabilities';
    const doc=S.doc.xr,events=Object.create(null),history=doc.history?[[],[],[]]:null;
    const sides=['Head','Left Hand','Right Hand'];
    const devices=sides.map((label,k)=>({$type:device,$struct:true,node:k+3,
        role:k+1,characteristics:[33,296,552][k],name:'SPECS '+label}));
    const noDevice={$type:device,$struct:true,node:0,name:null,characteristics:0,role:0};
    const ringLimit=48;
    const empty=(type,values={})=>({$type:type,$struct:true,...values});
    const zeroVector=key=>key==='rotation'?q():v();
    const invalid=type=>type==='Vector2'?M.v2():type==='Vector3'?v():type==='Quaternion'?q(0,0,0,0):
        type==='XR.Eyes'?empty(type,{m_DeviceId:S.i64?.make(0,0)??0,m_FeatureIndex:0}):
        type===hand||type===bone?empty(type,{side:0}):0;
    const tracked=side=>side===0||side>0&&side<3&&!!S.spatial?.subsystem.running&&!!S.spatial.tracked(side);
    const available=()=>!S.xrSystems||S.xrSystems.running();
    const ok=side=>available()&&(tracked(side)||side>0&&side<3&&!!S.controllers.get(side));
    const id=x=>x?.serial&&x.serial!==S.xrSystems?.serial?-1:Number(x?.node||0)-3;
    function deviceIds(list){
        for(const [side,d] of devices.entries())if(ok(side))
            S.collections.addList(list,S.i64.make(d.node,d.serial||0));
    }
    function bindSerial(value){for(const device of devices)device.serial=value}
    const get=side=>ok(side)?devices[side]:noDevice;
    const first=[2,6,11,16,21],last=[5,10,15,20,25];
    const posKeys=['position','rotation','velocity','angularVelocity','acceleration','angularAcceleration'];
    const event=(name,d)=>{if(events[name])S.broadcast(events[name],[copy(d)])};
    const flag=name=>name.startsWith('add_')||name.startsWith('remove_');
    function register(name,listener){
        const key=name.slice(name.indexOf('_')+1);
        events[key]=S.combine(events[key],listener,name.startsWith('remove_'));
    }
    function output(out,value,zero){
        S.write(out,value??zero);
        return +(value!=null);
    }
    function requireList(list){
        if(!list)throw S.exception('A list is required','System.ArgumentNullException');
        list.length=0;
        return list;
    }
    function usage(name,type,written=true){
        return empty(written?typed:usageType,{name,kind:type});
    }
    const bool='System.Boolean',real='System.Single',vector='Vector3',rotation='Quaternion',mask='XR.InputTrackingState';
    const features=[
        ['IsTracked',bool,'isTracked'],['TrackingState',mask,'trackingState'],
        ['DevicePosition',vector,'position'],['DeviceRotation',rotation,'rotation'],
        ['DeviceVelocity',vector,'velocity'],['DeviceAngularVelocity',vector,'angularVelocity'],
        ['DeviceAcceleration',vector,'acceleration'],['DeviceAngularAcceleration',vector,'angularAcceleration']
    ];
    const head=features.concat(features.slice(2).map(([k,t,key])=>[k.replace('Device','CenterEye'),t,key]));
    const finger=features.concat([
        ['HandData',hand,'handData'],['Trigger',real,'trigger'],['TriggerButton',bool,'triggerButton'],
        ['Grip',real,'grip'],['GripButton',bool,'gripButton']
    ]);
    for(const [keys,type] of [[S.controllers.buttons,bool],[S.controllers.axes,'Vector2']]){
        for(const k of keys)finger.push([k[0].toUpperCase()+k.slice(1),type,k]);
    }
    const entries=[head,finger,finger];
    const byName=entries.map(table=>new Map(table.map(row=>[row[0],row])));
    const current=[null,null,null];
    const time=()=>Number(S.adapter.utcMillis?.()??Date.now());
    let lastFrame=-1;
    function delta(pose,prev,dt){
        const result={rotation:copy(pose.rotation)};
        if(pose.position)result.position=copy(pose.position);
        if(!prev||!(dt>0&&dt<=.25))return result;
        if(result.position&&prev.position)result.velocity=scale(sub(result.position,prev.position),1/dt);
        // World angular rate in tracking axes, using the shorter quaternion arc.
        const r=qnorm(product(result.rotation,inv(prev.rotation)));
        const n=Math.hypot(r.x,r.y,r.z),k=n<1e-10?0:(r.w<0?-2:2)*Math.atan2(n,Math.abs(r.w))/(n*dt);
        result.angularVelocity=v(k*r.x,k*r.y,k*r.z);
        if(result.velocity&&prev.velocity)result.acceleration=scale(sub(result.velocity,prev.velocity),1/dt);
        if(prev.angularVelocity)result.angularAcceleration=scale(sub(result.angularVelocity,prev.angularVelocity),1/dt);
        return result;
    }
    function view(){
        if(S.adapter.xrTracking){
            const pose=S.paused?null:S.adapter.xrTracking.pose();
            if(!pose||pose.position)return S.spatial.localPose(pose);
            return {rotation:S.spatial.localPose({position:v(),rotation:pose.rotation}).rotation};
        }
        const camera=S.map[S.doc.camera];
        if(!camera||camera.dead)return null;
        const w=S.world(camera);
        return S.spatial.localPose({position:w.p,rotation:w.q});
    }
    function grab(side,t,stamp,previous){
        const values=side&&tracked(side)?S.spatial.readHand(side):null;
        const pose=side?values?.[0]:view();
        if(!pose){
            if(side===0&&S.adapter.xrTracking)return {t,stamp,isTracked:0,trackingState:0};
            if(!S.controllers.get(side))return null;
            // Input can be connected before a pose is available. Never
            // invent device or bone poses, tracking, or motion samples.
            const controls={t,stamp,isTracked:0,trackingState:0};
            S.controllers.merge(side,controls);
            return controls;
        }
        const dt=previous?.isTracked?t-previous.t:0;
        const sample=delta(pose,previous,dt);
        sample.t=t;sample.stamp=stamp;
        sample.isTracked=1;
        sample.trackingState=(sample.position?1:0)|2|(sample.velocity?4:0)|(sample.angularVelocity?8:0)|
            (sample.acceleration?16:0)|(sample.angularAcceleration?32:0);
        if(side){
            const slot=S.spatial.slots[side];
            if(slot.Tracked&&!slot.screenDirect){
                sample.trigger=slot.Strength;
                sample.triggerButton=+!!slot.Held;
            }
            const out=[];
            if(S.spatial.common(side,'TryGetGraspValue',S.ref(out,0))){
                sample.grip=out[0];sample.gripButton=+(out[0]>.7);
            }
            S.controllers.merge(side,sample);
            sample.handData=empty(hand,{side});
            if(doc.jointMotion){
                const joints=sample.joints=[];
                for(let j=1;j<26;j++)if(values[j])
                    joints[j]=delta(values[j],previous?.joints?.[j],dt);
            }
        }
        return sample;
    }
    let sampling=false,reset=false;
    function resetMotion(){
        reset=true;lastFrame=-1;
        if(history)for(const queue of history)queue.length=0;
    }
    function sampleAll(){
        if(sampling)return;
        sampling=true;
        try{acquire()}finally{sampling=false}
    }
    function acquire(){
        const t=S.time.unscaledTime,frame=S.time.frameCount;
        if(lastFrame===frame)return;
        lastFrame=frame;
        const stamp=history?time():0,rebase=reset;
        reset=false;
        for(let side=0;side<=2;side++){
            const prev=current[side];
            const fresh=current[side]=ok(side)?grab(side,t,stamp,rebase?null:prev):null;
            if(history){
                const queue=history[side];
                if(!fresh||stamp<queue[queue.length-1]?.stamp)queue.length=0;
                if(fresh){
                    if(queue.length===ringLimit)queue.shift();
                    queue.push(fresh);
                }
            }
            if(!!prev===!!fresh&&!!prev?.isTracked===!!fresh?.isTracked)continue;
            const value=state(side,fresh?.isTracked?fresh:prev||fresh);
            value.tracked=+!!fresh?.isTracked;
            if(!prev){event('deviceConnected',devices[side]);event('nodeAdded',value)}
            if(fresh?.isTracked&&!prev?.isTracked)event('trackingAcquired',value);
            if(prev?.isTracked&&!fresh?.isTracked)event('trackingLost',value);
            if(!fresh){event('nodeRemoved',value);event('deviceDisconnected',devices[side])}
            if(reset)return;
        }
        S.xrSystems?.afterInput();
    }
    function now(side){
        if(!ok(side))return null;
        return current[side]||grab(side,S.time.unscaledTime,0,null);
    }
    function at(side,date){
        const queue=history?.[side];
        if(!queue?.length||!S.civil||!ok(side))return null;
        const ms=S.civil.utcMillis(date);
        if(ms<queue[0].stamp||ms>time()||ms>queue[queue.length-1].stamp+250)return null;
        for(let i=queue.length-1;i>=0;i--)if(queue[i].stamp<=ms)return queue[i];
        return null;
    }
    function state(side,sample){
        const value=empty(stateType,{nodeType:side+3,uniqueID:side+3,tracked:+!!sample?.isTracked});
        if(sample)for(const k of posKeys)if(sample[k])value[k]=copy(sample[k]);
        return value;
    }
    function jointMotion(side,j){
        const frame=tracked(side)?current[side]:null;
        return j===0?frame:frame?.joints?.[j];
    }
    function enumerate(name,args){
        const [a,b]=args;
        if(name==='GetDeviceAtXRNode')return copy(get(a-3));
        const list=requireList(name==='GetDevices'?a:b);
        for(const [side,x] of devices.entries())if(ok(side)&&(
            name==='GetDevices'||name==='GetDevicesWithRole'&&x.role===a||
            name==='GetDevicesWithCharacteristics'&&(x.characteristics&a)===a||
            name==='GetDevicesAtXRNode'&&x.node===a))list.push(copy(x));
    }
    function tracking(name,args){
        const [a]=args;
        if(name==='Recenter'){S.xrSystems?.recenter();return}
        if(name==='set_disablePositionalTracking'){if(S.xrSystems)S.xrSystems.disablePosition=a;return}
        if(name==='get_disablePositionalTracking')return +!!S.xrSystems?.disablePosition;
        if(name==='GetLocalPosition'&&(a===2||a===3)&&S.xrSystems?.disablePosition)return v();
        if(name==='GetNodeStates'){
            const list=requireList(a);
            for(let i=0;i<3;i++){
                const data=now(i);
                if(data)list.push(state(i,data));
            }
            return;
        }
        if(name==='GetNodeName')return get(Number(a)-3).name||'';
        const pose=now((a===2?3:a)-3);
        return name==='GetLocalPosition'?copy(pose?.position||v()):copy(pose?.rotation||q());
    }
    function node(name,x,args){
        if(name.startsWith('TryGet')){
            const field=name[6].toLowerCase()+name.slice(7);
            return output(args[0],x[field],zeroVector(field));
        }
        const key=name.slice(4);
        if(name.startsWith('get_'))return x[key]??0;
        x[key]=copy(args[0]);
    }
    function canPulse(side){
        return side>0&&tracked(side)&&!!S.adapter.haptic&&S.adapter.hapticAvailable?.(side)===true;
    }
    function capability(on){
        return empty(caps,{numChannels:+on,supportsImpulse:+on,supportsBuffer:0,bufferFrequencyHz:0,bufferMaxSize:0,bufferOptimalSize:0});
    }
    function readDevice(name,x,args){
        const side=id(x),valid=ok(side),[a,b,c]=args;
        if(name==='.ctor'){
            const n=a?.$i64?a.lo:a>>>0,serial=a?.$i64?a.hi:Math.floor(a/4294967296)|0;
            return copy(serial===(S.xrSystems?.serial||0)?get(n-3):noDevice);
        }
        if(name==='get_subsystem')return valid?S.xrSystems?.current||null:null;
        if(name==='get_isValid')return +valid;
        if(name==='get_characteristics'||name==='get_role'||name==='get_name')return get(side)[name.slice(4)];
        if(name==='get_manufacturer')return valid?'Snap':null;
        if(name==='get_serialNumber')return null;
        if(name==='TryGetHapticCapabilities'){
            const on=canPulse(side);
            S.write(a,capability(on));return +on;
        }
        if(name==='StopHaptics'){
            if(canPulse(side))S.adapter.haptic(side,0,0,0);
            return;
        }
        if(name==='SendHapticBuffer')return 0;
        if(name==='SendHapticImpulse'){
            if(!valid)return 0;
            if(b<0||c<0)throw S.exception('Negative amplitude or duration','System.ArgumentException');
            if(!canPulse(side)||a!==0||!Number.isFinite(b)||!Number.isFinite(c))return 0;
            return +(S.adapter.haptic(side,M.clamp(b),c,0)===true);
        }
        if(name==='TryGetFeatureUsages'){
            const list=requireList(a),sample=now(side);
            if(!sample)return 0;
            for(const [label,t,key] of entries[side])if(sample[key]!=null)
                list.push(usage(label,t===mask?'System.UInt32':t,false));
            return 1;
        }
        if(name==='TryGetFeatureValue'){
            if(a.kind==='System.Byte[]')return 0;
            const table=valid?byName[side].get(a.name):null;
            const query=table&&(table[1]===a.kind||table[1]===mask&&a.kind==='System.UInt32');
            const value=query?(args.length===3?at(side,b):now(side))?.[table[2]]:null;
            return output(args[args.length-1],value,invalid(a.kind));
        }
        throw Error('Unsupported XR.InputDevice operation '+name);
    }
    function skeleton(type,name,x,args){
        const {side,index}=x;
        const poses=ok(side)&&side>0?S.spatial.readHand(side):null;
        const part=k=>k>=0&&poses?.[k]?empty(bone,{side,index:k}):null;
        const emit=(out,k)=>output(out,part(k),empty(bone,{side:0,index:0}));
        const valid=!!poses?.[index];
        switch(name){
            case 'TryGetRootBone':return emit(args[0],0);
            case 'TryGetFingerBones':{
                const [digit,dest]=args,items=requireList(dest);
                if(!poses||digit<0||digit>4)return 0;
                for(let i=first[digit];i<=last[digit];i++)if(poses[i])items.push(part(i));
                return +(items.length>0);
            }
            case 'TryGetPosition':return output(args[0],poses?.[index]?.position,v());
            case 'TryGetRotation':return output(args[0],poses?.[index]?.rotation,q(0,0,0,0));
            case 'TryGetParentBone':return emit(args[0],!valid||index===0?-1:first.includes(index)?0:index-1);
            case 'TryGetChildBones':{
                const list=requireList(args[0]);
                if(!valid)return 0;
                if(index===0){
                    for(const i of first)if(poses[i])list.push(part(i));
                }else if(!last.includes(index)&&poses[index+1])list.push(part(index+1));
                return 1;
            }
        }
        throw Error('Unsupported '+type+'.'+name);
    }
    const identity={
        [device]:['node','serial'],[hand]:['side'],[bone]:['side','index'],[typed]:['name','kind'],[usageType]:['name','kind'],
        [caps]:['numChannels','supportsImpulse','supportsBuffer','bufferFrequencyHz','bufferMaxSize','bufferOptimalSize']
    };
    function compare(type,name,a,b){
        a=a?.$box?a.value:a;b=b?.$box?b.value:b;
        const keys=identity[type];
        if(name==='GetHashCode'){
            let hash=0;
            for(const k of keys){
                const v=a[k]??0;
                if(typeof v==='string')for(let i=0;i<v.length;i++)hash=(Math.imul(31,hash)+v.charCodeAt(i))|0;
                else hash=(Math.imul(31,hash)+v)|0;
            }
            return hash;
        }
        const equal=b!=null&&a!=null&&b.$type===a.$type&&keys.every(k=>a[k]===b[k]);
        return +(name==='op_Inequality'?!equal:equal);
    }
    function supports(type){
        return type==='XR.Eyes'||type==='XR.InputDevices'||type==='XR.InputTracking'||type===stateType||Object.prototype.hasOwnProperty.call(identity,type);
    }
    function zero(type){
        if(type==='XR.Eyes')return invalid(type);
        if(type===device)return copy(noDevice);
        if(type===bone)return empty(bone,{side:0,index:0});
        if(type===hand)return empty(hand,{side:0});
        if(type===stateType)return empty(stateType,{uniqueID:0,tracked:0,nodeType:0});
        if(type===caps)return capability(false);
        if(type===typed||type===usageType)return usage(null,null,type===typed);
    }
    function call(type,name,target,args,generic){
        const x=S.get(target),[a,b]=args;
        if(type==='XR.Eyes'&&name.startsWith('Eyes_TryGet')){
            // Neither simulated gaze nor a center-eye camera is eye data.
            const out=args[args.length-1];
            return output(out,null,name.endsWith('Rotation')?q(0,0,0,0):name.endsWith('Amount')?0:v());
        }
        if(flag(name))return register(name,a);
        if(name==='Equals'||name==='GetHashCode')return compare(type,name,x,a);
        if(name==='op_Equality'||name==='op_Inequality')return compare(type,name,a,b);
        if(type==='XR.InputTracking')return tracking(name,args);
        if(type===stateType)return node(name,x,args);
        if(type==='XR.InputDevices')return enumerate(name,args);
        if(type===device)return readDevice(name,x,args);
        if(type===caps)return x[name.slice(4)]||0;
        if(type===hand||type===bone)return skeleton(type,name,x,args);
        switch(name){
            case '.ctor':{
                const value=usage(a,generic);
                if(target?.$ref)S.write(target,value);
                return value;
            }
            case 'get_name':return x.name;
            case 'get_type':return x.kind;
            case 'op_Explicit':return usage(a.name,a.kind===mask?'System.UInt32':a.kind,false);
            case 'As':
                if(x.kind!==generic)throw S.exception('Feature type does not match','System.ArgumentException');
                return usage(x.name,generic);
        }
        throw Error('Unknown XR input operation '+type+'.'+name);
    }
    return {usage,call,zero,supports,sampleAll,jointMotion,resetMotion,deviceIds,bindSerial};
}
