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
            int(event.type);
            view.setUint16(pos,size(event),true);
            view.setUint16(pos+2,event.deviceId,true);
            view.setFloat64(pos+4,event.time,true);pos+=12;
            int((event.id&0x7fffffff)|(event.handled?0x80000000:0));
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
            const type=int(),n=view.getUint16(need(2),true),deviceId=view.getUint16(need(2),true);
            const time=view.getFloat64(need(8),true),id=int();
            allocated+=align(n);
            if(n<20||allocated>total||!Number.isFinite(time))fail('Invalid input event header');
            const start=need(n-20);
            events.push({type,deviceId,time,id:id&0x7fffffff,handled:id<0,valid:true,payload:bytes.slice(start,pos)});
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
    return {align,size,code,text,readTrace,traceBytes};
}
