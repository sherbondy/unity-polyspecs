// Input Manager and Input System share samples, never a permission request.
// Pose-derived values are opt-in. Sensor events from a controller or a
// queued device work without a headset tracking or location capability.
function polySensors(M,S){
    const {v,v2,q,copy,len,sub,add,scale,rotate,inv,product,qnorm,orientSensor}=M;
    const cfg=S.doc.sensors,head=cfg.motion?S.adapter.headMotion:null,provider=cfg.location?S.adapter.location:null;
    const now=()=>S.time.unscaledTime;
    const samples=[],pens=[],devices=Object.create(null),owners=Object.create(null),tips=new Map();
    const readings=Object.create(null);
    const finite=a=>a&&Number.isFinite(a.x)&&Number.isFinite(a.y)&&Number.isFinite(a.z);
    const valid=q=>finite(q)&&Number.isFinite(q.w)&&M.dot(q,q)+q.w*q.w>1e-10;
    const active=d=>!!(d?.added&&!d.disabled);
    const external=layout=>S.actions?.events?.devices().some(d=>!d.$sensorBridge&&d.layout===layout);
    const supported=layout=>!!head||!!external(layout);
    let stopped=false,paused=false,compensate=true,gyroOn=false,interval=Math.fround(1/60);
    let nextGyro=-Infinity,lastMotion=null,lastAccel=null,lastPointer=null,delta=v(),contact=null;
    const modes=['Gyroscope','Accelerometer','GravitySensor','LinearAccelerationSensor','AttitudeSensor','DeviceOrientationSensor'];
    const screen=a=>compensate?orientSensor(S.screen.orientation,a):a;
    const portrait=a=>orientSensor(3,a,true);
    const rate=(t,d)=>{
        const period=1/Math.max(.0001,d.motionRate);
        return (d.nextMotion>t-period?d.nextMotion:t)+period;
    };
    function start(){
        const e=S.actions?.events;
        if(!e)return;
        function ensure(layout,motion){
            if(devices[layout]||!S.doc.inputPaths?.[layout]?.[0]?.[12])return;
            const description={$type:'InputSystem.Layouts.InputDeviceDescription',$struct:true,
                deviceClass:layout,product:motion?'SPECS tracked pose':'SPECS location',interfaceName:'SnapOS'};
            const d=e.create(layout,null,description,null,{$sensorBridge:true,m_DeviceFlags:16,motionRate:motion?60:0});
            devices[layout]=d;
        }
        if(head)for(const mode of modes)ensure(mode,true);
        if(provider){ensure('LocationSensor',false);ensure('CompassSensor',false)}
    }
    function send(layout,fields,t){
        const d=devices[layout];
        if(!active(d))return;
        if(d.motionRate){
            if(t+1e-7<d.nextMotion)return;
            d.nextMotion=rate(t,d);
        }
        S.actions.events.sensorSample(d,fields);
    }
    function capability(name){
        if(name==='get_supportsLocationService')return +!!provider;
        return +supported(name==='get_supportsGyroscope'?'Gyroscope':'Accelerometer');
    }
    function forget(d){
        tips.delete(d);
        if(!d.added&&d.$sensorBridge&&devices[d.layout]===d){delete devices[d.layout];changed(d)}
        for(const layout of Object.keys(owners)){
            if(owners[layout]!==d)continue;
            delete owners[layout];delete readings[layout];
            if(layout==='Accelerometer')lastAccel=null;
        }
    }
    function acceleration(source,t,a){
        if(!finite(a))return;
        const dt=lastAccel?.source===source?Math.max(0,t-lastAccel.time):0;
        lastAccel={source,time:t};
        readings.Accelerometer=a;owners.Accelerometer=source;
        samples.push({a,dt:Math.fround(dt)});
    }
    function event(d,time,fields){
        if(paused||stopped||head)return;
        const layout=d.layout,key=({Gyroscope:'angularVelocity',BiasCorrectedGyroscope:'angularVelocity',
            Accelerometer:'acceleration',LinearAccelerationSensor:'acceleration',GravitySensor:'gravity',
            AttitudeSensor:'attitude',DeviceOrientationSensor:'orientation'})[layout];
        if(!key)return;
        const a=fields[key];
        if(layout==='Accelerometer'){acceleration(d,time,a);return}
        if(layout==='DeviceOrientationSensor'){
            if(!Number.isInteger(a)||a<0||a>6)return;
        }else if(layout==='AttitudeSensor'?!valid(a):!finite(a))return;
        owners[layout]=d;readings[layout]=a;
    }
    function orientation(a){
        if(!a)return 0;
        const x=Math.abs(a.x),y=Math.abs(a.y),z=Math.abs(a.z);
        if(z>.88)return a.z<0?5:6;
        if(Math.max(x,y)<.4)return 0;
        if(x>y)return a.x<0?3:4;
        return a.y<0?1:2;
    }
    function resetPose(){
        lastMotion=lastAccel=null;nextGyro=-Infinity;
        for(const k of Object.keys(readings)){delete owners[k];delete readings[k]}
        for(const key of modes)if(devices[key])devices[key].nextMotion=-Infinity;
    }
    function pose(t){
        let data;
        try{data=head.read()}catch{}
        if(!valid(data?.rotation)){resetPose();return}
        if(Number.isFinite(data.time))t=data.time;
        const prev=lastMotion,r=qnorm(data.rotation),p=finite(data.position)?data.position:null;
        const dt=prev?t-prev.t:0;
        if(prev&&dt===0)return;
        if(prev&&(dt<0||dt>.25))resetPose();
        let angular=v(),linear=v(),velocity=null;
        if(prev&&dt>1e-5&&dt<=.25){
            const diff=product(inv(prev.r),r);
            const sine=len(diff),angle=2*Math.atan2(sine,Math.abs(diff.w));
            // Shortest arc, including a change of quaternion sign.
            if(sine>1e-8)angular=scale(diff,(diff.w<0?-1:1)*angle/(dt*sine));
            if(p&&prev.p){
                const velocityNow=scale(sub(p,prev.p),1/dt);
                // Across a tracking-origin jump neither velocity is a
                // physical derivative. Restart the position baseline.
                if(len(velocityNow)<=12&&angle<1.6){
                    velocity=velocityNow;
                    if(prev.velocity){
                        const body=rotate(inv(r),sub(velocity,prev.velocity));
                        linear=scale(body,-2/((dt+prev.dt)*9.80665));
                    }
                }
            }
        }else lastAccel=null;
        lastMotion={r,p,t,dt,velocity};
        const gravity=portrait(rotate(inv(r),v(0,-1,0)));
        const rotation=portrait(r),spin=portrait(angular),user=portrait(linear),total=add(gravity,user);
        const facing=orientation(gravity);
        acceleration(head,t,total);readings.DeviceOrientationSensor=facing;
        if(t+1e-7>=nextGyro||!prev||dt<0){
            nextGyro=(nextGyro>t-interval?nextGyro:t)+interval;
            readings.Gyroscope=spin;readings.GravitySensor=gravity;
            readings.LinearAccelerationSensor=user;readings.AttitudeSensor=rotation;
        }
        send('Accelerometer',{acceleration:total},t);
        send('Gyroscope',{angularVelocity:spin},t);
        send('GravitySensor',{gravity},t);
        send('LinearAccelerationSensor',{acceleration:user},t);
        send('AttitudeSensor',{attitude:rotation},t);
        send('DeviceOrientationSensor',{orientation:facing},t);
    }
    // Share one native service, while preserving the update distance,
    // lifetime and timestamp of each independent Unity consumer.
    const empty=()=>({timestamp:0,latitude:0,longitude:0,altitude:0,horizontalAccuracy:0,verticalAccuracy:0});
    const emptyHeading=()=>({timestamp:0,magneticHeading:0,trueHeading:0,headingAccuracy:0,rawVector:v()});
    const legacy={accuracy:10,distance:10,status:0,last:null};
    let requested=false,compassOn=false,heading=emptyHeading(),denied=false;
    let native=null,subscribed=false,pending=null,due=0,period=0,configuration='',failed=false;
    function positive(n){return Number.isFinite(n)?Math.max(n,0):0}
    function meters(a,b){
        const rad=Math.PI/180;
        const lat=Math.sin((a.latitude-b.latitude)*rad*.5);
        const lon=Math.sin((a.longitude-b.longitude)*rad*.5);
        const h=lat*lat+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*lon*lon;
        return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
    }
    function listeners(){
        const out=[];
        if(requested)out.push(legacy);
        const d=devices.LocationSensor;
        if(active(d))out.push(d.location);
        return out;
    }
    function closeNative(){
        const old=native;
        pending=native=null;configuration='';subscribed=false;due=0;
        if(old)try{old.close()}catch{}
    }
    function failLocation(denial){
        failed=true;
        if(denial){
            denied=true;heading=emptyHeading();
            for(const l of listeners())l.last=null;
        }
        for(const l of listeners())l.status=3;
        closeNative();
    }
    function receiveHeading(data){
        if(!data||!Number.isFinite(data.timestamp)||!Number.isFinite(data.trueHeading))return;
        if(data.timestamp<heading.timestamp)return;
        denied=false;
        const h={...emptyHeading(),...data};
        if(compassOn)heading=h;
        send('CompassSensor',h,now());
    }
    function receivePosition(p){
        if(!p||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||
            !Number.isFinite(p.timestamp)||p.timestamp<0||Math.abs(p.latitude)>90||Math.abs(p.longitude)>180){
            failLocation(false);return;
        }
        denied=false;
        // Filter using doubles. Unity's axis fields round only on delivery.
        const position={timestamp:p.timestamp,latitude:p.latitude,longitude:p.longitude,
            altitude:Number.isFinite(p.altitude)?p.altitude:0,horizontalAccuracy:positive(p.horizontalAccuracy),
            verticalAccuracy:positive(p.verticalAccuracy)};
        for(const l of listeners()){
            if(l.last&&(position.timestamp<=l.last.timestamp||meters(position,l.last)<l.distance))continue;
            l.status=2;l.last=position;
            if(l!==legacy)send('LocationSensor',position,now());
        }
    }
    function sync(){
        if(stopped||paused||!provider)return;
        const targets=listeners(),wantHeading=compassOn||active(devices.CompassSensor);
        if(!targets.length&&!wantHeading){closeNative();return}
        if(failed)return;
        try{
            if(!native)native=provider.open();
            if(!native)throw Error('Missing location service');
            if(subscribed!==wantHeading){
                const current=native;
                subscribed=wantHeading;
                current.heading(wantHeading?data=>{
                    if(native===current&&subscribed)receiveHeading(data);
                }:null);
            }
            if(!targets.length){pending=null;configuration='';return}
            const accuracy=Math.min(...targets.map(l=>l.accuracy));
            const distance=Math.min(...targets.map(l=>l.distance));
            const key=accuracy+'/'+distance;
            if(configuration!==key){
                period=positive(native.configure(accuracy,distance));
                configuration=key;due=0;
            }
        }catch{failLocation(false)}
    }
    function poll(t){
        if(!native||!configuration||failed)return;
        if(pending){
            if(t-pending.start>=60)failLocation(false);
            return;
        }
        if(t+1e-7<due)return;
        const ticket=pending={start:t};
        due=t+period;
        // A stopped, paused or replaced scene must never receive a late fix.
        try{native.position(p=>{
            if(ticket!==pending)return;
            pending=null;
            receivePosition(p);
        },denial=>{
            if(ticket===pending)failLocation(!!denial);
        })}catch{if(ticket===pending)failLocation(false)}
    }
    function changed(d){
        if(d.motionRate){d.nextMotion=-Infinity;return}
        if(active(d))failed=false;
        if(d.layout==='LocationSensor'){
            d.location.status=active(d)?1:0;d.location.last=null;
        }
        sync();
    }
    function location(name,d,args){
        const supported=!!provider&&!!d?.$sensorBridge;
        if(name==='get_status')return supported?d.location.status:0;
        if(name==='get_isEnabledByUser')return +(supported&&!denied);
        if(!supported)return;
        const s=S.actions.settings;
        const [accuracy,distance]=name==='ResetConfiguration'?[s.locationAccuracy,s.locationDistanceThreshold]:args;
        const l=d.location||(d.location={last:null,status:0});
        l.accuracy=positive(accuracy);l.distance=positive(distance);
        if(active(d))sync();
    }
    function geo(name,a){
        switch(name){
            case 'SetDesiredAccuracy':legacy.accuracy=positive(a);return;
            case 'SetDistanceFilter':legacy.distance=positive(a);return;
            case 'StartUpdatingLocation':
                if(!provider){legacy.status=3;return}
                if(!requested||failed){legacy.status=1;legacy.last=null}
                requested=true;failed=false;sync();return;
            case 'StopUpdatingLocation':
                requested=false;legacy.status=0;legacy.last=null;sync();return;
            case 'GetLocationStatus':return legacy.status;
            case 'IsServiceEnabledByUser':return +(!!provider&&!denied);
            case 'GetLastLocation':{
                const p=legacy.last||empty(),f=Math.fround;
                return {$type:'LocationInfo',$struct:true,m_Timestamp:p.timestamp,m_Latitude:f(p.latitude),
                    m_Longitude:f(p.longitude),m_Altitude:f(p.altitude),m_HorizontalAccuracy:f(p.horizontalAccuracy),
                    m_VerticalAccuracy:f(p.verticalAccuracy)};
            }
            case 'SetHeadingUpdatesEnabled':
                compassOn=!!provider&&!!a;
                if(compassOn)failed=false;
                else heading=emptyHeading();
                sync();return;
            case 'IsHeadingUpdatesEnabled':return +(compassOn&&!failed);
            case 'GetLastHeading':return {$type:'LocationService+HeadingInfo',$struct:true,timestamp:heading.timestamp,
                headingAccuracy:Math.fround(heading.headingAccuracy),magneticHeading:Math.fround(heading.magneticHeading),
                trueHeading:Math.fround(heading.trueHeading),raw:copy(heading.rawVector)};
        }
    }
    function call(type,name,args){
        const [index,value]=args;
        if(type==='LocationService')return geo(name,index);
        const running=gyroOn&&supported('Gyroscope');
        if(name==='getEnabled_Internal')return +running;
        if(name==='setEnabled_Internal'){gyroOn=!!value;nextGyro=-Infinity;return}
        if(name==='getUpdateInterval_Internal')return interval;
        if(name==='setUpdateInterval_Internal'){
            if(value>0&&Number.isFinite(value)){interval=value;nextGyro=-Infinity}
            return;
        }
        if(!running)return name==='attitude_Internal'?q():v();
        const sample=({rotationRate_Internal:readings.Gyroscope,
            rotationRateUnbiased_Internal:readings.BiasCorrectedGyroscope||(head?readings.Gyroscope:null),
            gravity_Internal:readings.GravitySensor,userAcceleration_Internal:readings.LinearAccelerationSensor,
            attitude_Internal:readings.AttitudeSensor})[name];
        return sample?copy(screen(sample)):name==='attitude_Internal'?q():v();
    }
    const emptyPen=()=>({$type:'PenData',$struct:true,position:v2(),tilt:v2(),penStatus:0,
        twist:0,pressure:0,contactType:0,deltaPos:v2()});
    function pen(d,bytes,offset){
        if(!cfg.pen||!d.state||d.state.length<34||stopped||paused)return;
        const view=new DataView(d.state.buffer,d.state.byteOffset,d.state.length);
        const f=pos=>view.getFloat32(pos,true),buttons=view.getUint16(32,true);
        const tip=!!(buttons&3),prior=!!tips.get(d);
        tips.set(d,tip);
        const event=emptyPen();
        event.position=v2(f(0),f(4));
        // Read the packet's delta, not the device's per-update sum.
        const packet=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
        const part=i=>i>=offset&&i+4<=offset+bytes.length?packet.getFloat32(i-offset,true):0;
        event.deltaPos=v2(part(8),part(12));
        event.tilt=v2(f(16)*Math.PI*.5,f(20)*Math.PI*.5);
        event.pressure=f(24);event.twist=f(28)*Math.PI*2;
        event.penStatus=(tip?1:0)|(buttons&108?2:0)|(buttons&2?12:0);
        event.contactType=tip===prior?0:tip?1:2;
        pens.push(event);
        if(event.contactType)contact=event;
    }
    function item(list,i){
        if(!Number.isInteger(i)||i<0||i>=list.length)
            throw S.exception('Event index is out of range','System.IndexOutOfRangeException');
        return list[i];
    }
    const handled=new Set(['get_mousePositionDelta','GetGyroInternal','get_isGyroAvailable',
        'get_acceleration','get_accelerationEventCount','GetAccelerationEvent','get_compensateSensors',
        'set_compensateSensors','get_deviceOrientation','get_penEventCount','GetPenEvent',
        'GetLastPenContactEvent','ResetPenEvents','ClearLastPenContactEvent']);
    function input(name,args){
        const i=args[0];
        switch(name){
            case 'get_mousePositionDelta':return copy(delta);
            case 'GetGyroInternal':return 0;
            case 'get_isGyroAvailable':return +supported('Gyroscope');
            case 'get_compensateSensors':return +compensate;
            case 'set_compensateSensors':compensate=!!i;return;
            case 'get_deviceOrientation':return readings.DeviceOrientationSensor??orientation(readings.GravitySensor||readings.Accelerometer);
            case 'get_acceleration':return copy(screen(readings.Accelerometer||v()));
            case 'get_accelerationEventCount':return samples.length;
            case 'GetAccelerationEvent':{
                const {a,dt}=item(samples,i),p=screen(a);
                return {$type:'AccelerationEvent',$struct:true,x:p.x,y:p.y,z:p.z,m_TimeDelta:dt};
            }
            case 'get_penEventCount':return pens.length;
            case 'GetPenEvent':return copy(item(pens,i));
            case 'GetLastPenContactEvent':return copy(contact||emptyPen());
            case 'ResetPenEvents':pens.length=0;return;
            case 'ClearLastPenContactEvent':contact=null;return;
        }
    }
    function tick(){
        pens.length=samples.length=0;
        if(stopped||paused)return;
        if(cfg.mouse){
            const w=S.screen.width,h=Math.round(w/(S.doc.aspect||1.5)),p=S.input.point;
            delta=lastPointer?v((p.x-lastPointer.x)*w,(p.y-lastPointer.y)*h,0):v();
            if(S.input.sampled)lastPointer=copy(p);
        }
        const t=now();
        if(head)pose(t);
        if(provider)poll(t);
    }
    function pause(value){
        if(stopped||paused===value)return;
        paused=value;
        resetPose();lastPointer=null;contact=null;delta=v();
        tips.clear();pens.length=samples.length=0;
        if(paused){
            closeNative();
            if(!failed)for(const l of listeners()){l.last=null;l.status=1}
            heading=emptyHeading();
        }else sync();
    }
    function close(){
        if(stopped)return;
        pause(true);stopped=true;
        closeNative();requested=compassOn=false;
        legacy.status=0;legacy.last=null;
    }
    return {start,tick,pause,close,capability,handles:name=>handled.has(name),input,call,event,pen,location,forget,changed};
}
