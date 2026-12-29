// Managed InputEvent structs and NativeArray<byte> views share Unity's
// 20-byte event header. Preserve aliasing until the array is released.
// Queueing takes a snapshot, so callers can dispose the buffer immediately.
function polyInputEventData(S,P,state,sys){
    const {now,fail,pointer,paths,hardwarePacket,codes}=sys;
    const ns='InputSystem.LowLevel.',header=ns+'InputEvent';
    const sizes={TextEvent:24,IMECompositionEvent:152,DeviceRemoveEvent:20,
        DeviceConfigurationEvent:20,DeviceResetEvent:20};
    const ime=text=>({$type:ns+'IMECompositionString',$struct:true,text:text||''});
    const invalid=reason=>fail(reason,'InvalidOperationException');
    function zero(type){
        if(!type.startsWith(ns))return null;
        if(type===header)return {$type:type,$struct:true,type:0,size:0,id:0,handled:false,time:0,deviceId:0};
        const name=type.slice(ns.length);
        if(!Object.prototype.hasOwnProperty.call(sizes,name)&&name!=='StateEvent'&&name!=='DeltaStateEvent')return null;
        const x={$type:type,$struct:true,baseEvent:zero(header)};
        if(name==='TextEvent')x.character=0;
        if(name==='IMECompositionEvent')x.compositionString=ime();
        if(name==='DeviceResetEvent')x.hardReset=false;
        if(name==='StateEvent'||name==='DeltaStateEvent')x.stateFormat=state.four(0);
        if(name==='DeltaStateEvent')x.stateOffset=0;
        return x;
    }
    function make(code,size,device,time){
        return {...zero(header),type:code,size:size&65535,deviceId:device&65535,time:time==null||time<0?now():time};
    }
    function headerCall(name,x,args){
        const [a,b,c,d]=args;
        switch(name){
            case '.ctor':return make(a.code,b,c,d);
            case 'get_type':return state.four(x.type);
            case 'set_type':x.type=a.code;return;
            case 'get_eventId':return x.id;
            case 'set_eventId':x.id=a&0x7fffffff;return;
            case 'get_sizeInBytes':return x.size;
            case 'set_sizeInBytes':
                if(a<0||a>65535)fail('Maximum event size is 65535');
                x.size=a;return;
            case 'get_deviceId':return x.deviceId;
            case 'set_deviceId':x.deviceId=a&65535;return;
            case 'get_time':return x.time;
            case 'set_time':x.time=a;return;
            case 'get_handled':return +x.handled;
            case 'set_handled':x.handled=!!a;return;
            case 'ToString':return 'id='+x.id+' type='+P.text(x.type)+' device='+x.deviceId+' size='+x.size+' time='+x.time;
        }
        throw Error('Unknown input header operation '+name);
    }
    function create(type,name,args){
        const x=zero(type),[device,detail,time]=args;
        x.baseEvent=make(P.code(codes[name]),sizes[name],device,args.length===2?detail:time);
        if(name==='TextEvent')x.character=detail|0;
        if(name==='IMECompositionEvent'){
            if(detail?.length>64)fail('Composition exceeds 64 UTF-16 units');
            x.compositionString=ime(detail);
        }
        if(name==='DeviceResetEvent')x.hardReset=!!detail;
        return x;
    }
    // DeviceResetEvent stores the reset flag at byte eight of the header.
    // Preserve that bit even across a binary file round trip.
    function resetFlag(time,write){
        const view=new DataView(new ArrayBuffer(8));
        view.setFloat64(0,time,true);
        if(write===undefined)return !!view.getUint8(0);
        view.setUint8(0,+write);
        return view.getFloat64(0,true);
    }
    function encode(x){
        if(x?.$type===ns+'InputEventPtr')return x.event;
        const spec=layout(x?.$type);
        if(spec?.event!=null)return customEvent(x,spec);
        if(!x||!x.baseEvent)fail('Missing event data');
        const name=x.$type.slice(ns.length),n=sizes[name],h=x.baseEvent;
        if(!n||h.size!==n)fail('Invalid event size for '+name);
        const payload=new Uint8Array(n-20),view=new DataView(payload.buffer);
        if(name==='TextEvent')view.setInt32(0,x.character,true);
        if(name==='IMECompositionEvent'){
            const text=x.compositionString?.text||'';
            if(text.length>64)fail('Composition exceeds 64 UTF-16 units');
            view.setInt32(0,text.length,true);
            for(let i=0;i<text.length;i++)view.setUint16(4+i*2,text.charCodeAt(i),true);
        }
        if(name==='DeviceResetEvent')h.time=resetFlag(h.time,!!x.hardReset);
        return {
            valid:true,payload,
            get time(){return h.time},set time(value){h.time=value},
            get type(){return h.type},set type(value){h.type=value},get deviceId(){return h.deviceId},set deviceId(value){h.deviceId=value},
            get id(){return h.id},set id(value){h.id=value},
            get handled(){return h.handled},set handled(value){h.handled=value}
        };
    }
    function composition(e){
        if(e.payload.length!==132)invalid('Malformed IME event');
        const data=new DataView(e.payload.buffer,e.payload.byteOffset,e.payload.length);
        const n=data.getUint32(0,true);
        if(n>64)invalid('Malformed composition length');
        let text='';
        for(let i=0;i<n;i++)text+=String.fromCharCode(data.getUint16(4+i*2,true));
        return ime(text);
    }
    const layouts=S.doc.inputEvents.payloads||{},cache=new Map();
    function layout(type){
        const spec=layouts[type];
        if(!spec)return;
        if(cache.has(type))return cache.get(type);
        const codec=polyStorageViews(S).codec;
        const result={...spec};
        if(spec.shape)result.codec=codec(spec.shape);
        if(spec.fields)result.fields=spec.fields.map(([key,offset,field])=>[key,offset,codec(field)]);
        cache.set(type,result);
        return result;
    }
    function fourCode(slot,value){
        const owner={value:S.val(value)};
        return S.run(slot,[S.ref(owner,'value')]).code;
    }
    function eventType(type){
        if(type?.startsWith(ns)){
            const name=type.slice(ns.length);
            if(Object.prototype.hasOwnProperty.call(codes,name))return P.code(codes[name]);
        }
        const spec=layout(type);
        if(spec?.event!=null)return fourCode(spec.event,S.zero(type));
    }
    function customEvent(value,spec){
        const h=value[spec.header];
        if(!h||h.size<20||h.size>spec.size)fail('Custom event size is outside its declared layout');
        const bytes=new Uint8Array(spec.size-20),view=new DataView(bytes.buffer);
        for(const [key,offset,codec] of spec.fields)codec.write(view,offset,value[key]);
        return {valid:true,time:h.time,type:h.type,deviceId:h.deviceId,id:h.id,handled:h.handled,
            payload:bytes.subarray(0,h.size-20)};
    }
    function pack(spec,value){
        const bytes=new Uint8Array(spec.size);
        spec.codec.write(new DataView(bytes.buffer),0,value);
        return bytes;
    }
    function queueState(value,type){
        const spec=layout(type);
        if(!spec)return state.full(value);
        if(spec.size>512)fail('Input state exceeds 512 bytes');
        return state.statePacket(fourCode(spec.format,value),pack(spec,value));
    }
    function deltaState(c,value,type,immediate=false){
        const spec=layout(type),d=paths.owner(c),block=paths.block(c);
        if(!spec)return c.$device?state.full(value):state.part(c,value);
        if(!block||block[1])invalid('A delta requires a byte-aligned control');
        const n=Math.ceil(block[2]/8);
        if(!immediate&&(spec.size!==n||n>512))fail('Delta size does not match control size');
        return state.statePacket(state.describe(d).stateFormat,pack(spec,value).subarray(0,n),block[0]);
    }
    function unpack(type,event){
        const spec=layout(type);
        if(!spec)return state.unpack(type,event);
        if(!event?.valid)fail('Missing state event','ArgumentNullException');
        if(event.type!==P.code('STAT'))fail('Expected a StateEvent','InvalidCastException');
        const p=state.payload(event);
        if(!p||p.format!==fourCode(spec.format,S.zero(type)))invalid('Mismatched input state');
        const bytes=new Uint8Array(spec.size);
        bytes.set(p.bytes.subarray(0,spec.size));
        return spec.codec.read(new DataView(bytes.buffer),0);
    }
    // Device snapshots use raw, unprocessed state. Read the same bytes
    // StateEvent.From would allocate, without allocating an event.
    function currentBytes(d){
        if(d.state)return d.state;
        const packet=hardwarePacket(d);
        if(!packet)invalid('Missing hardware state for '+d.layout);
        return state.payload(packet).bytes;
    }
    function copyState(args,type){
        const [d,out,capacity]=args;
        if(!d)fail('Missing device','ArgumentNullException');
        if(!d.$device)fail('Expected a device');
        if(!sys.present(d))invalid('Device has not been added');
        const meta=state.describe(d);
        if(capacity!==undefined){
            if(!Number.isInteger(capacity)||capacity<=0)fail('Capacity must be positive');
            const bytes=currentBytes(d),size=Math.min(capacity,P.align(meta.stateSizeInBytes));
            // InputStateBlock alignment can include padding after a
            // device's last control. Never read the next device slot.
            const copy=new Uint8Array(size);
            copy.set(bytes.subarray(0,size));
            S.pointers.transfer(out,copy,true);
            return;
        }
        const spec=layout(type);
        const format=spec?fourCode(spec.format,S.zero(type)):state.structure(type,'get_Format',null,[]).code;
        if(format!==meta.stateFormat)fail('Input state type and device formats differ');
        S.write(out,unpack(type,{valid:true,...state.statePacket(format,currentBytes(d))}));
    }
    function allocate(c,out,allocator,delta,defaults){
        if(!c)fail('Missing control','ArgumentNullException');
        const d=c.$device?c:paths.owner(c);
        if(!sys.present(d))fail('Device has not been added');
        const meta=state.describe(d),block=paths.block(c);
        if(!meta.stateSizeInBytes||!block)invalid('Missing device state block');
        const [start,bit,bits]=block;
        const size=Math.ceil((bits+bit)/8);
        const data=new Uint8Array(size);
        if(defaults)data.set(state.defaults(d).subarray(start,start+size));
        else data.set(currentBytes(d).subarray(start,start+size));
        const source=state.statePacket(meta.stateFormat,data,delta?start:undefined);
        const n=P.size(source);
        if(n>65535)fail('Input event exceeds 65535 bytes');
        const buffer=S.buffers.make('Unity.Collections.NativeArray`1',P.align(n),allocator??2,0,1);
        const raw=new Uint8Array(buffer.size),view=new DataView(raw.buffer),owner=buffer.block;
        owner.data=raw;
        view.setInt32(0,source.type,true);view.setUint16(4,n,true);view.setUint16(6,d.deviceId,true);
        view.setFloat64(8,now(),true);view.setUint32(16,0,true);
        raw.set(source.payload,20);
        const e={
            get valid(){return owner.live&&view.getUint16(4,true)>=20&&view.getUint16(4,true)<=raw.length},
            get type(){return view.getInt32(0,true)},
            get deviceId(){return view.getUint16(6,true)},set deviceId(v){view.setUint16(6,v,true)},
            get time(){return view.getFloat64(8,true)},set time(v){view.setFloat64(8,v,true)},
            get id(){return view.getInt32(16,true)&0x7fffffff},
            set id(v){view.setInt32(16,v&0x7fffffff|(this.handled?0x80000000:0),true)},
            get handled(){return view.getInt32(16,true)<0},
            set handled(v){view.setInt32(16,this.id|(v?0x80000000:0),true)},
            get payload(){return raw.subarray(20,view.getUint16(4,true))}
        };
        // InputEventPtr.data and the NativeArray returned by From() alias
        // exactly the same bytes and become unusable at the same time.
        if(S.pointers)Object.defineProperty(e,'storage',{value:S.pointers.borrow(raw,owner,
            write=>S.buffers.check(buffer,write))});
        S.write(out,pointer(e));
        return buffer;
    }
    function call(type,name,x,args,generic,target){
        if(type===header){
            const result=headerCall(name,x,args);
            if(name==='.ctor'&&target?.$ref)S.write(target,result);
            return result;
        }
        const kind=type.slice(ns.length);
        if(!Object.prototype.hasOwnProperty.call(codes,kind))return sys.pass;
        const [a,b,c]=args;
        switch(name){
            case 'get_typeStatic':return state.four(P.code(codes[kind]));
            case 'Create':return create(type,kind,args);
            case 'ToEventPtr':return pointer(encode(x));
            case 'get_stateSizeInBytes':return (x.baseEvent.size-24)>>>0;
            case 'get_deltaStateSizeInBytes':return (x.baseEvent.size-28)>>>0;
            case 'From':case 'FromDefaultStateFor':return allocate(a,b,c,kind==='DeltaStateEvent',name!=='From');
            case 'GetState':return unpack(generic,a?.event);
        }
        throw Error('Unknown input data operation '+type+'.'+name);
    }
    return {call,zero,encode,resetFlag,composition,eventType,queueState,deltaState,copyState,unpack,currentBytes};
}
