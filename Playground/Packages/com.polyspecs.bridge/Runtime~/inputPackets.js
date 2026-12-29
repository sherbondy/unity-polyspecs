// Unity Input System trace files use little-endian event headers. A FourCC
// encodes the first character in its high byte. Records in a file are packed,
// but the total byte count is the space occupied by four-byte aligned events.
function polyInputPackets(S){
    const codec=polyByteText(S),limit=16*1024*1024;
    const code=text=>((text.charCodeAt(0)<<24)|(text.charCodeAt(1)<<16)|(text.charCodeAt(2)<<8)|text.charCodeAt(3));
    const text=value=>String.fromCharCode(value>>>24,value>>>16&255,value>>>8&255,value&255);
    const align=size=>Math.ceil(size/4)*4;
    const size=event=>20+event.payload.length;
    const fail=reason=>{throw S.exception(reason,'System.IO.IOException')};
    const magic=code('IEVT');
    // The file format packs events. Pointers use the same 20-byte header
    // but walk records at four-byte aligned addresses. Neither representation
    // may use one event's size to read through the end of its owner.
    function putHeader(view,at,e,n=size(e)){
        view.setInt32(at,e.type,true);
        view.setUint16(at+4,n,true);
        view.setUint16(at+6,e.deviceId,true);
        view.setFloat64(at+8,e.time,true);
        view.setInt32(at+16,(e.id&0x7fffffff)|(e.handled?0x80000000:0),true);
    }
    function header(view,at){
        const bits=view.getInt32(at+16,true);
        return {type:view.getInt32(at,true),deviceId:view.getUint16(at+6,true),
            time:view.getFloat64(at+8,true),id:bits&0x7fffffff,handled:bits<0};
    }
    // Raw storage uses the player's byte layout. These managed values
    // flatten NativeInputEvent and pack its handled flag into the event ID.
    function storage(type,size){
        const headerType='InputSystem.LowLevel.InputEvent';
        const ime=type==='InputSystem.LowLevel.IMECompositionString';
        if(ime&&size>=4)return {size,read(d,i){
            const n=d.getInt32(i,true);
            if(n<0||n>(size-4)/2)fail('Invalid input composition length');
            let text='';
            for(let k=0;k<n;k++)text+=String.fromCharCode(d.getUint16(i+4+k*2,true));
            return {$type:type,$struct:true,text};
        },write(d,i,v){
            const text=v?.text||'';
            if(text.length>(size-4)/2)fail('Input composition exceeds buffer capacity');
            d.setInt32(i,text.length,true);
            for(let k=0;k<(size-4)/2;k++)d.setUint16(i+4+k*2,text.charCodeAt(k)||0,true);
        }};
        if(type!==headerType||size!==20)fail('Unexpected input event storage layout');
        return {size,read(d,i){
            return {$type:headerType,$struct:true,size:d.getUint16(i+4,true),...header(d,i)};
        },write(d,i,v){
            const e=v||{};
            putHeader(d,i,e,e.size||0);
        }};
    }
    function address(e){
        if(!e)return 0;
        if(e.raw)return e.raw;
        if(e.storage)return e.storage;
        if(!e.valid)throw S.exception('Input event has expired','System.ObjectDisposedException');
        // A live event can be changed through either the control API or a
        // typed pointer. Preserve its payload identity for outstanding views.
        const n=size(e);
        if(n>65535)fail('Input event size exceeds its header');
        return S.pointers.accessor(e,n,(offset,part,write)=>{
            const data=new Uint8Array(n),view=new DataView(data.buffer);
            putHeader(view,0,e);data.set(e.payload,20);
            if(!write){part.set(data.subarray(offset,offset+part.length));return}
            data.set(part,offset);
            if(view.getUint16(4,true)!==n)fail('Cannot resize an allocated input event');
            Object.assign(e,header(view,0));e.payload.set(data.subarray(20));
        },()=>{
            if(!e.valid)throw S.exception('Input event has expired','System.ObjectDisposedException');
        });
    }
    function pointed(value){
        const memory=S.pointers;
        const p=memory.convert(value);
        if(!p)return null;
        // Next may legally return the end sentinel. Do not fetch a header
        // until a property is actually read. Validate it on every access
        // because another managed pointer can change the supplied buffer.
        function view(){
            const v=new DataView(memory.bytes(p,20).buffer);
            const n=v.getUint16(4,true);
            if(n<20)fail('Input event size is smaller than its header');
            memory.check(p,n);
            return v;
        }
        function change(field,value){
            const v=view();
            if(field===6)v.setUint16(6,value,true);
            if(field===8)v.setFloat64(8,value,true);
            if(field===16)v.setInt32(16,(v.getInt32(16,true)&0x80000000)|(value&0x7fffffff),true);
            if(field===19)v.setUint8(19,(v.getUint8(19)&127)|(value?128:0));
            memory.transfer(p,new Uint8Array(v.buffer),true);
        }
        const e={
            valid:true,
            get type(){return view().getInt32(0,true)},
            get deviceId(){return view().getUint16(6,true)},set deviceId(v){change(6,v)},
            get time(){return view().getFloat64(8,true)},set time(v){change(8,v)},
            get id(){return view().getUint32(16,true)&0x7fffffff},set id(v){change(16,v)},
            get handled(){return !!(view().getUint8(19)&128)},set handled(v){change(19,v)},
            get payload(){return memory.bytes(memory.add(p,20),view().getUint16(4,true)-20)}
        };
        // Queuing copies an event. The copy must never retain this address.
        Object.defineProperty(e,'raw',{value:p});
        return e;
    }
    function mutate(e,fn){
        if(!e.raw)return fn(e);
        const snapshot={...e},result=fn(snapshot),memory=S.pointers;
        memory.transfer(memory.add(e.raw,20),snapshot.payload,true);
        return result;
    }
    function traceBytes(events,devices,platform,fixed){
        let length=32,total=0;
        for(const event of events){
            const n=size(event);
            if(n>65535||!Number.isFinite(event.time))fail('Invalid input event');
            length+=n;total+=align(n);
            if(total>limit)fail('Trace exceeds local file capacity');
        }
        const table=length;
        length+=12;
        const strings=[];
        for(const device of devices){
            length+=12;
            for(const value of [device.layout,device.layoutJson||'']){
                if(value.length>limit-length)fail('Device description exceeds local file capacity');
                const bytes=polyUtf8(value);
                strings.push(bytes);
                length+=bytes.length+1;
                for(let n=bytes.length;n>=128;n>>>=7)length++;
            }
        }
        if(length>limit)fail('Trace exceeds local file capacity');
        const bytes=new Uint8Array(length),view=new DataView(bytes.buffer);
        let pos=0,s=0;
        function int(value){view.setInt32(pos,value,true);pos+=4}
        function wide(value){int(value);int(0)}
        function put(content){bytes.set(content,pos);pos+=content.length}
        function string(){
            const content=strings[s++];
            let n=content.length;
            while(n>=128){bytes[pos++]=(n&127)|128;n>>>=7}
            bytes[pos++]=n;put(content);
        }
        int(magic);int(1);int(+!!fixed);int(platform);wide(events.length);wide(total);
        for(const event of events){
            putHeader(view,pos,event);pos+=20;
            put(event.payload);
        }
        int(devices.length);
        for(const device of devices){
            int(device.deviceId);string();int(device.stateFormat);int(device.stateSizeInBytes);string();
        }
        wide(pos-table);
        return bytes;
    }
    function readTrace(source){
        if(!source||source.length>limit)fail('Invalid trace length');
        const bytes=source instanceof Uint8Array?source:new Uint8Array(source);
        const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        let pos=0;
        function need(n){
            if(n<0||pos+n>bytes.length)fail('Truncated input trace');
            const start=pos;pos+=n;return start;
        }
        const int=()=>view.getInt32(need(4),true);
        function wide(){
            const n=int();
            if(int()!==0||n<0||n>limit)fail('Invalid event count or size');
            return n;
        }
        function string(){
            let n=0;
            for(let shift=0;shift<=21;shift+=7){
                const octet=bytes[need(1)];
                n|=(octet&127)<<shift;
                if(octet<128)return codec.decode(bytes.subarray(need(n),pos));
            }
            fail('Invalid string length');
        }
        if(int()!==magic||int()!==1)fail('Expected a Unity Input System version 1 trace');
        const flags=int(),platform=int(),count=wide(),total=wide();
        if(count*20>total||count*20>bytes.length-pos)fail('Invalid input event count');
        let allocated=0;
        const events=[],devices=[];
        for(let i=0;i<count;i++){
            const at=need(20),n=view.getUint16(at+4,true),e=header(view,at);
            allocated+=align(n);
            if(n<20||allocated>total||!Number.isFinite(e.time))fail('Invalid input event header');
            const start=need(n-20);
            events.push({...e,valid:true,payload:bytes.slice(start,pos)});
        }
        if(allocated!==total)fail('Inconsistent trace byte count');
        const table=pos,num=int();
        if(num<0||num*14>bytes.length-pos)fail('Invalid device count');
        for(let i=0;i<num;i++){
            const deviceId=int(),layout=string(),stateFormat=int(),stateSizeInBytes=int(),layoutJson=string();
            if(stateSizeInBytes<0||stateSizeInBytes>limit)fail('Invalid device state size');
            devices.push({deviceId,layout,stateFormat,stateSizeInBytes,layoutJson});
        }
        // Unity's reader leaves the stream positioned at the table-length
        // footer. Keep the file length distinct from the stream cursor.
        const length=pos-table,cursor=count?pos:32;
        if(wide()!==length)fail('Invalid device table length');
        return {flags,platform,events,devices,total,cursor,consumed:pos};
    }
    return {align,size,code,text,readTrace,traceBytes,address,pointed,mutate,storage};
}
