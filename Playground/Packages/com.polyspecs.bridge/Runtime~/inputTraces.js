// Keep an ordered chain of whole events and measure its capacity in Input
// System bytes. A wrap may leave a short hole at the end of the buffer.
// Absolute offsets distinguish a new lap from a full buffer at the same index.
function polyInputTraces(S,P,sys){
    const trace='InputSystem.LowLevel.InputEventTrace',replay=trace+'+ReplayController',
        info=trace+'+DeviceInfo',frame=P.code('FRME'),unit=1024*1024;
    const number=n=>n?.$i64?Number(S.i64.string(n,false)):n;
    const fail=(message,kind='InvalidOperationException')=>{throw S.exception(message,'System.'+kind)};
    const pointer=event=>({$type:'InputSystem.LowLevel.InputEventPtr',$struct:true,event});
    function create(args,deviceCtor){
        const device=deviceCtor?args[0]:null;
        if(deviceCtor&&!device)fail('Device is required','ArgumentNullException');
        const [size=unit,grow=false,maximum=-1,increment=-1]=(deviceCtor?args.slice(1):args).map(number);
        if(!Number.isSafeInteger(size)||size<=0)fail('Buffer size must be positive','ArgumentException');
        const result={$type:trace,deviceId:device?.deviceId||0,enabled:false,markers:false,filter:null,listener:null,
            capacity:size,allocated:false,maximum:grow?(maximum<0?256*unit:maximum):size,
            increment:increment<0?unit:increment,version:0,count:0,bytes:0,first:null,last:null,devices:new Map()};
        result.capture=(e,d)=>record(result,e,d);
        result.mark=()=>record(result,{type:frame,time:sys.now(),id:0,deviceId:0,handled:false,valid:true,payload:new Uint8Array()},null);
        return result;
    }
    function discard(t){
        const old=t.first;
        if(!old)return;
        t.first=old.next;
        if(!t.first)t.last=null;
        old.next=old.owner=null;old.valid=false;
        t.count--;t.bytes-=old.span;
    }
    function clear(t){
        while(t.first)discard(t);
        t.devices.clear();t.version++;
    }
    function resize(t,capacity,maximum=-1){
        capacity=number(capacity);maximum=number(maximum);
        if(!(capacity>0))fail('Size must be positive','ArgumentException');
        if(capacity===t.capacity)return 1;
        if(!Number.isSafeInteger(capacity))return 0;
        while(t.bytes>capacity)discard(t);
        let pos=0;
        for(let e=t.first;e;e=e.next){e.offset=pos;pos+=e.span}
        t.capacity=capacity;t.maximum=Math.max(capacity,maximum);
        t.version++;t.allocated=true;
        return 1;
    }
    function append(t,e){
        const span=P.align(P.size(e));
        if(span>t.maximum||span>16*unit)return;
        let start=t.last?t.last.offset+t.last.span:0;
        let left=t.capacity-start%t.capacity;
        if(t.capacity<t.maximum&&(left<span||start===t.capacity)){
            const size=Math.min(t.maximum,t.capacity+Math.max(span,t.increment));
            resize(t,size);
            start=t.bytes;
            left=t.capacity-start;
        }
        if(span>t.capacity)return;
        if(left<span)start+=left;
        while(t.first&&start+span>t.first.offset+t.capacity)discard(t);
        const item={type:e.type,time:e.time,id:e.id,deviceId:e.deviceId,handled:!!e.handled,valid:true,
            payload:e.payload.slice(),owner:t,span,offset:start,next:null};
        if(t.last)t.last.next=item;else t.first=item;
        t.last=item;t.count++;t.bytes+=span;t.version++;
        return item;
    }
    function record(t,e,device){
        if(!t.enabled||e.handled||t.deviceId&&t.deviceId!==e.deviceId&&e.type!==frame)return;
        if(t.filter&&!S.truth(S.broadcast(t.filter,[pointer(e),device])))return;
        if(!t.allocated)return;
        const saved=append(t,e);
        if(!saved)return;
        if(device&&!t.devices.has(device.deviceId)){
            const description=sys.describe(device);
            t.devices.set(device.deviceId,{$type:info,$struct:true,...description});
        }
        if(t.listener)S.broadcast(t.listener,[pointer(saved)]);
    }
    function enable(t,value){
        if(t.enabled===value)return;
        if(value)t.allocated=true;
        t.enabled=value;
        sys.listen(t.capture,value);
        if(t.markers)sys.before(t.mark,value);
    }
    function sequence(t){
        const array=[];
        for(let e=t.first;e;e=e.next)array.push(e);
        return array;
    }
    function restore(t,source){
        const decoded=sys.read(source);
        // Do not erase a previous capture when a file fails validation.
        clear(t);
        // Unity allocates a fresh reader to the encoded byte count. A
        // previously allocated trace may retain a larger reusable buffer.
        if(decoded.total&&(!t.allocated||decoded.total>t.capacity))t.capacity=decoded.total;
        t.allocated=decoded.total>0;
        const maximum=t.maximum;
        t.maximum=Math.max(maximum,t.capacity);
        for(const event of decoded.events)append(t,event);
        t.maximum=maximum;
        for(const d of decoded.devices)t.devices.set(d.deviceId,{$type:info,$struct:true,...d});
        return t;
    }
    function next(t,last){
        if(!last)return t.first;
        if(last.owner!==t||!last.valid)fail('Event no longer belongs to this trace');
        return last.next;
    }
    function enumerate(t){
        return {$type:'System.Collections.Generic.IEnumerator`1',$inputTrace:t,version:t.version,event:null};
    }
    function iter(name,x){
        const t=x.$inputTrace;
        if(name==='Dispose'){x.$inputTrace=null;x.event=null;return}
        if(!t)fail('Enumerator is disposed','ObjectDisposedException');
        if(name==='Reset'){x.version=t.version;x.event=null;return}
        if(name==='get_Current')return pointer(x.event);
        if(name==='MoveNext'){
            if(x.version!==t.version)fail('Trace changed during enumeration');
            const e=next(t,x.event);
            if(e)x.event=e;
            return +!!e;
        }
        throw Error('Unknown trace iterator operation '+name);
    }
    function controller(t){
        enable(t,false);
        const r={$type:replay,trace:t,position:0,paused:false,finished:false,playing:false,
            mappings:new Map(),created:[],newDevices:false,route:null,begin:null,version:-1};
        r.begin=()=>step(r);
        return r;
    }
    function schedule(r,play){
        if(r.playing!==play)sys.before(r.begin,play);
        r.playing=play;r.finished=!play;
    }
    function finish(r){
        schedule(r,false);
        if(r.done)S.broadcast(r.done,[]);
    }
    function route(r){
        if(!r.route){r.route=sequence(r.trace);r.version=r.trace.version}
        if(r.version!==r.trace.version)fail('Trace changed during playback');
        return r.route;
    }
    function remap(r,id){
        if(r.mappings.has(id))return r.mappings.get(id);
        if(r.newDevices){
            const record=r.trace.devices.get(id);
            const d=record&&sys.create(record.layout,record.layoutJson);
            if(d){
                r.mappings.set(id,d.deviceId);
                r.created.push(d);return d.deviceId;
            }
        }
        return id;
    }
    function send(r,event){
        const {deviceId,time,id}=event;
        try{
            event.deviceId=remap(r,deviceId);
            event.time=r.timed?r.origin+time-r.first:sys.now();
            if(r.listener)S.broadcast(r.listener,[pointer(event)]);
            sys.queue(event);
        }finally{
            event.time=time;event.deviceId=deviceId;event.id=id;
        }
    }
    function one(r){
        const list=route(r);
        while(r.position<list.length){
            const e=list[r.position++];
            if(e.type===frame)continue;
            send(r,e);
            return true;
        }
        return false;
    }
    function step(r){
        if(!r.playing||r.paused)return;
        const list=route(r);
        if(r.timed){
            if(r.position===0&&list.length){r.origin=sys.now();r.first=list[0].time}
            const end=r.first+(sys.now()-r.origin);
            while(r.playing&&r.position<list.length&&list[r.position].time<=end)
                send(r,list[r.position++]);
        }else{
            // Consecutive markers intentionally occupy separate empty frames.
            if(list[r.position]?.type===frame)r.position++;
            while(r.playing&&r.position<list.length&&list[r.position].type!==frame)
                send(r,list[r.position++]);
        }
        if(r.playing&&r.position>=list.length)finish(r);
    }
    function playback(name,r,a,b){
        switch(name){
            case 'get_trace':return r.trace;
            case 'get_position':return r.position;
            case 'get_finished':return +r.finished;
            case 'get_paused':return +r.paused;
            case 'set_paused':r.paused=!!a;return;
            case 'get_createdDevices':return r.created.slice();
            case 'WithDeviceMappedFromTo':{
                if(a==null||b==null)fail('Two devices are required','ArgumentNullException');
                const from=a.deviceId??a,to=b.deviceId??b;
                if(from===to)r.mappings.delete(from);
                else r.mappings.set(from,to);
                return r;
            }
            case 'WithAllDevicesMappedToNewInstances':r.newDevices=true;return r;
            case 'OnFinished':r.done=a;return r;
            case 'OnEvent':r.listener=a;return r;
            case 'Rewind':r.position=0;r.route=null;r.timed=false;return r;
            case 'PlayOneEvent':
                if(!one(r))fail('No more events');
                return r;
            case 'PlayAllEvents':
                r.finished=false;
                try{while(!r.finished&&one(r)){}}
                finally{finish(r)}
                return r;
            case 'PlayAllFramesOneByOne':
                schedule(r,true);return r;
            case 'PlayAllEventsAccordingToTimestamps':
                r.route=route(r).slice(r.position).filter(e=>e.type!==frame).sort((x,y)=>x.time-y.time);
                r.position=0;r.timed=true;schedule(r,true);
                return r;
            case 'Dispose':
                schedule(r,false);
                for(const d of r.created)sys.remove(d);
                r.created.length=0;
                return;
        }
        throw Error('Unknown replay operation '+name);
    }
    function call(type,name,x,args,param){
        const [a,b]=args;
        if(type===info){
            if(name==='get_stateFormat')return sys.four(x.stateFormat);
            if(name==='get_layout'||name==='get_stateSizeInBytes'||name==='get_deviceId')return x[name.slice(4)];
            throw Error('Unknown trace device metadata '+name);
        }
        if(type===replay)return playback(name,x,a,b);
        switch(name){
            case '.ctor':return create(args,param==='InputSystem.InputDevice'||args.length===5);
            case 'get_FrameMarkerEvent':return sys.four(frame);
            case 'get_enabled':return +x.enabled;
            case 'get_recordFrameMarkers':return +x.markers;
            case 'set_recordFrameMarkers':
                if(x.markers!==!!a&&x.enabled)sys.before(x.mark,!!a);
                x.markers=!!a;return;
            case 'get_deviceId':return x.deviceId;
            case 'set_deviceId':x.deviceId=a;return;
            case 'get_eventCount':return x.count;
            case 'get_totalEventSizeInBytes':return x.bytes;
            case 'get_allocatedSizeInBytes':return x.allocated?x.capacity:0;
            case 'get_maxSizeInBytes':return x.maximum;
            case 'get_deviceInfos':return Array.from(x.devices.values());
            case 'get_onFilterEvent':return x.filter;
            case 'set_onFilterEvent':x.filter=a;return;
            case 'add_onEvent':case 'remove_onEvent':
                x.listener=S.combine(x.listener,a,name==='remove_onEvent');return;
            case 'Enable':enable(x,true);return;
            case 'Disable':enable(x,false);return;
            case 'Clear':clear(x);return;
            case 'Resize':return resize(x,a,b);
            case 'Dispose':enable(x,false);clear(x);x.allocated=false;return;
            case 'Replay':return controller(x);
            case 'GetNextEvent':{
                const e=next(x,S.get(a)?.event);
                if(e)S.write(a,pointer(e));
                return +!!e;
            }
            case 'GetEnumerator':return enumerate(x);
            case 'WriteTo':return sys.write(a,P.traceBytes(sequence(x),Array.from(x.devices.values()),sys.platform(),sys.fixed()));
            case 'ReadFrom':restore(x,a);return;
            case 'LoadFrom':return restore(create([],false),a);
        }
        throw Error('Unknown input trace operation '+name);
    }
    return {call,iter};
}
