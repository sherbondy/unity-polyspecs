// StateEvent and DeltaStateEvent carry the device's binary format, not
// action values. Keep bits intact across recording, playback and remapping.
function polyInputState(M,S,P,h){
    const {v2,copy}=M,ns='InputSystem.LowLevel.',fcc='InputSystem.Utilities.FourCC';
    const stat=P.code('STAT'),delta=P.code('DLTA');
    const family={Keyboard:['KEYS',16],Gamepad:['GPAD',28],Mouse:['MOUS',30],Pen:['PEN ',36],Touch:['TOUC',56],Touchscreen:['TSCR',616]};
    const four=code=>({$type:fcc,$struct:true,code:code|0});
    const fault=(reason,kind='ArgumentException')=>{throw S.exception(reason,'System.'+kind)};
    function fourCall(name,x,args){
        const [a,b]=args;
        switch(name){
            case '.ctor':
                if(a==null)fault('A code is required','ArgumentNullException');
                if(typeof a==='string'){
                    if(a.length<1||a.length>4)fault('Expected one to four characters');
                    return four(P.code(a.padEnd(4,' ')));
                }
                return four(args.length===1?a:P.code(String.fromCharCode(...args)));
            case 'op_Implicit':return typeof a==='number'?four(a):a.code;
            case 'FromInt32':return four(a);
            case 'ToInt32':return a.code;
            case 'ToString':return P.text(x.code);
            case 'Equals':return +(x.code===(a?.$box?a.value:a)?.code);
            case 'op_Equality':return +(a.code===b.code);
            case 'op_Inequality':return +(a.code!==b.code);
            case 'GetHashCode':return x.code;
        }
        throw Error('Unknown FourCC operation '+name);
    }
    function zero(type){
        const value={$type:type,$struct:true};
        switch(type){
            case ns+'KeyboardState':return {...value,k0:0,k1:0,k2:0,k3:0};
            case ns+'GamepadState':return {...value,buttons:0,leftStick:v2(),rightStick:v2(),leftTrigger:0,rightTrigger:0};
            case ns+'TouchState':return {...value,touchId:0,position:v2(),delta:v2(),pressure:0,radius:v2(),
                phaseId:0,tapCount:0,displayIndex:0,flags:0,updateStepCount:0,startTime:0,startPosition:v2()};
            case ns+'PenState':return {...value,buttons:0,position:v2(),delta:v2(),tilt:v2(),pressure:0,twist:0,displayIndex:0};
            case ns+'MouseState':return {...value,buttons:0,position:v2(),delta:v2(),scroll:v2(),displayIndex:0,clickCount:0};
            case ns+'InputEventPtr':return {...value,event:null};
            case ns+'InputEventListener':return value;
            case fcc:return four(0);
        }
        return null;
    }
    const bit=(mask,index,on)=>on?mask|1<<index:mask&~(1<<index);
    function setKey(x,k,on){
        if(!Number.isInteger(k)||k<0||k>127)fault('Invalid key','ArgumentOutOfRangeException');
        const key='k'+(k>>>5);
        x[key]=bit(x[key],k&31,on);
    }
    function structure(type,name,x,args){
        const [a,b]=args,kind=type.slice(ns.length,-5);
        if(name==='get_format'||name==='get_Format')return four(P.code(family[kind][0]));
        if(name==='.ctor'){
            const value=zero(type);
            if(!args.length)return value;
            const keys=args[args.length-1];
            if(!keys)fault('Missing buttons','ArgumentNullException');
            if(kind==='Keyboard'){
                if(args.length===2&&a)setKey(value,127,true);
                for(const k of keys)setKey(value,k,true);
            }else for(const k of keys)value.buttons=bit(value.buttons,k,true);
            return value;
        }
        if(name==='WithButton'){
            x.buttons=bit(x.buttons,a,b===undefined||b);
            return copy(x);
        }
        if(name==='Press'||name==='Release'||name==='Set'){
            setKey(x,a,name==='Set'?b:name==='Press');return;
        }
        if(name==='IsPressed')return x['k'+(a>>>5)]>>>(a&31)&1;
        throw Error('Unknown input state operation '+name);
    }
    const data=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    // A Touchscreen accepts both a complete device state (TSCR) and a
    // single 56-byte contact (TOUC). The contact starts at byte zero of
    // the packet, regardless of which slot receives it.
    function putTouch(x,view,i=0){
        view.setInt32(i,x.touchId,true);
        const pair=(offset,p)=>{
            view.setFloat32(i+offset,p?.x??0,true);
            view.setFloat32(i+offset+4,p?.y??0,true);
        };
        pair(4,x.position);pair(12,x.delta);
        view.setFloat32(i+20,x.pressure??0,true);
        pair(24,x.radius);
        view.setUint8(i+32,x.phaseId);
        view.setUint8(i+33,x.tapCount);
        view.setUint8(i+34,x.displayIndex);
        view.setUint8(i+35,x.flags);
        view.setUint32(i+36,x.updateStepCount,true);
        view.setFloat64(i+40,x.startTime??0,true);
        pair(48,x.startPosition);
    }
    function takeTouch(view,i=0){
        const pair=offset=>v2(view.getFloat32(i+offset,true),view.getFloat32(i+offset+4,true));
        return {$type:ns+'TouchState',$struct:true,
            touchId:view.getInt32(i,true),position:pair(4),delta:pair(12),
            pressure:view.getFloat32(i+20,true),radius:pair(24),phaseId:view.getUint8(i+32),
            tapCount:view.getUint8(i+33),displayIndex:view.getUint8(i+34),flags:view.getUint8(i+35),
            updateStepCount:view.getUint32(i+36,true),startTime:view.getFloat64(i+40,true),startPosition:pair(48)};
    }
    function pack(x){
        const kind=x.$type.slice(ns.length,-5),layout=family[kind];
        if(!layout)fault('No state format for '+x.$type,'NotSupportedException');
        const bytes=new Uint8Array(layout[1]),view=data(bytes);
        function pair(offset,p){view.setFloat32(offset,p.x,true);view.setFloat32(offset+4,p.y,true)}
        switch(kind){
            case 'Touch':putTouch(x,view);break;
            case 'Keyboard':
                for(let i=0;i<4;i++)view.setInt32(4*i,x['k'+i],true);
                break;
            case 'Gamepad':
                view.setUint32(0,x.buttons,true);pair(4,x.leftStick);pair(12,x.rightStick);
                view.setFloat32(20,x.leftTrigger,true);view.setFloat32(24,x.rightTrigger,true);
                break;
            case 'Pen':
                pair(0,x.position);pair(8,x.delta);pair(16,x.tilt);
                view.setFloat32(24,x.pressure,true);view.setFloat32(28,x.twist,true);
                view.setUint16(32,x.buttons,true);view.setUint16(34,x.displayIndex,true);
                break;
            case 'Mouse':
                pair(0,x.position);pair(8,x.delta);pair(16,x.scroll);
                view.setUint16(24,x.buttons,true);view.setUint16(26,x.displayIndex,true);view.setUint16(28,x.clickCount,true);
                break;
        }
        return {format:P.code(layout[0]),bytes};
    }
    function unpack(type,event){
        if(!event?.valid)fault('Missing input event','ArgumentNullException');
        if(event.type!==stat)fault('Expected a StateEvent','InvalidCastException');
        const kind=type?.slice(ns.length,-5),layout=family[kind];
        if(!layout)fault('No state format for '+type,'NotSupportedException');
        const p=payload(event);
        if(!p||p.format!==P.code(layout[0]))fault('Mismatched input state','InvalidOperationException');
        const bytes=new Uint8Array(layout[1]);
        bytes.set(p.bytes.subarray(0,bytes.length));
        const value=zero(type),view=data(bytes);
        const pair=i=>v2(view.getFloat32(i,true),view.getFloat32(i+4,true));
        switch(kind){
            case 'Touch':return takeTouch(view);
            case 'Keyboard':
                for(let i=0;i<4;i++)value['k'+i]=view.getInt32(i*4,true);
                break;
            case 'Gamepad':
                value.buttons=view.getUint32(0,true);
                value.leftStick=pair(4);value.rightStick=pair(12);
                value.leftTrigger=view.getFloat32(20,true);value.rightTrigger=view.getFloat32(24,true);
                break;
            case 'Pen':
                value.position=pair(0);value.delta=pair(8);value.tilt=pair(16);
                value.pressure=view.getFloat32(24,true);value.twist=view.getFloat32(28,true);
                value.buttons=view.getUint16(32,true);value.displayIndex=view.getUint16(34,true);
                break;
            case 'Mouse':
                value.position=pair(0);value.delta=pair(8);value.scroll=pair(16);
                value.buttons=view.getUint16(24,true);
                value.displayIndex=view.getUint16(26,true);
                value.clickCount=view.getUint16(28,true);
                break;
        }
        return value;
    }
    function describe(device){
        const layout=device.layout,metadata=h.block(device),entry=family[layout];
        return {deviceId:device.deviceId,layout,layoutJson:'',
            stateFormat:metadata?P.code(metadata[3]):entry?P.code(entry[0]):0,
            stateSizeInBytes:metadata?Math.ceil(metadata[2]/8):entry?entry[1]:0};
    }
    function statePacket(format,bytes,offset){
        const partial=offset!==undefined;
        const payload=new Uint8Array(bytes.length+(partial?8:4)),view=data(payload);
        view.setInt32(0,format,true);
        if(partial)view.setUint32(4,offset,true);
        payload.set(bytes,partial?8:4);
        return {type:partial?delta:stat,payload};
    }
    function full(x){
        const {format,bytes}=pack(x);
        return statePacket(format,bytes);
    }
    function part(control,value){
        const header=describe(h.owner(control)),block=h.block(control);
        if(!block||block[1]||block[2]%8)fault('A delta requires a byte-aligned control','InvalidOperationException');
        const bytes=new Uint8Array(block[2]/8);
        store(block,value,bytes,block[0]);
        return statePacket(header.stateFormat,bytes,block[0]);
    }
    function payload(event){
        const off=event.type===delta?8:4;
        if(event.type!==stat&&event.type!==delta||event.payload.length<off)return null;
        const view=data(event.payload);
        return {format:view.getInt32(0,true),offset:off===8?view.getUint32(4,true):0,bytes:event.payload.subarray(off)};
    }
    // Keep event bytes independent from processed values. Deltas carry
    // uninterpreted bytes. A typed WriteValueIntoEvent follows the control's
    // storage conversion, including integer normalization for an axis.
    function bitValue(bytes,base,shift,size){
        let v=0;
        for(let i=0;i<size;i++)v|=((bytes[base+((shift+i)>>>3)]>>>((shift+i)&7))&1)<<i;
        return v>>>0;
    }
    function packed(control){
        return control.$type==='InputSystem.Controls.AxisControl'||control.$type==='InputSystem.Controls.ButtonControl';
    }
    function normalized(n,size,fmt){
        const f=Math.fround,max=Math.pow(2,size)-1;
        if(fmt==='SBIT')return f(f(n/max)*2-1);
        if(fmt==='SBYT'||fmt==='SHRT'||fmt==='INT ')return f(f((n+Math.pow(2,size-1))/max)*2-1);
        return f(n/max);
    }
    function discrete(n,size,fmt){
        const signed=fmt==='SBYT'||fmt==='SHRT'||fmt==='INT ';
        const x=signed||fmt==='SBIT'?Math.fround(n*.5+.5):n;
        const offset=signed?Math.pow(2,size-1):0;
        return Math.trunc(Math.max(0,Math.min(1,x))*(Math.pow(2,size)-1)-offset);
    }
    function defaults(d){
        if(!d.defaultState){
            const bytes=new Uint8Array(describe(d).stateSizeInBytes);
            h.library?.init(d,bytes,store);
            d.defaultState=bytes;
        }
        return d.defaultState;
    }
    function resetInEvent(c,e){
        const p=payload(e),block=h.block(c);
        if(!block||!accepts(c,p))return 0;
        const bytes=defaults(h.owner(c));
        const start=block[0]*8+block[1],end=start+block[2];
        if(start<p.offset*8||end>(p.offset+p.bytes.length)*8)return 0;
        for(let i=start;i<end;i++){
            const to=(i>>>3)-p.offset;
            p.bytes[to]=bit(p.bytes[to],i&7,bytes[i>>>3]&(1<<(i&7)));
        }
        return 1;
    }
    function store(block,value,bytes,offset){
        const [start,bitOffset,size,format]=block,shift=bitOffset&7,pos=start+(bitOffset>>>3)-offset;
        if(pos<0||pos+Math.ceil((size+shift)/8)>bytes.length)fault('Control is outside the event');
        const view=data(bytes);
        if((format==='BIT '||format==='SBIT')&&size>1&&size<=32){
            for(let i=0;i<size;i++){
                const to=pos+((shift+i)>>>3);
                bytes[to]=bit(bytes[to],(shift+i)&7,(value>>>i)&1);
            }
            return;
        }
        if((format==='BIT '||format==='SBIT')&&size===1){
            const at=pos+(shift>>>3);
            bytes[at]=bit(bytes[at],shift&7,value>0);return;
        }
        if(format==='VEC2'||format==='VEC3'||format==='QUAT'){
            view.setFloat32(pos,value.x,true);
            view.setFloat32(pos+4,value.y,true);
            if(format!=='VEC2')view.setFloat32(pos+8,value.z,true);
            if(format==='QUAT')view.setFloat32(pos+12,value.w,true);
            return;
        }
        if(format==='TOUC'){putTouch(value,view,pos);return}
        if(format==='DBL '){view.setFloat64(pos,value,true);return}
        if(format==='FLT '){view.setFloat32(pos,value,true);return}
        if(format==='USHT'||format==='SHRT'){view.setUint16(pos,value,true);return}
        if(format==='INT '||format==='UINT'){view.setInt32(pos,value,true);return}
        if(format==='BYTE'||format==='SBYT'){bytes[pos]=value;return}
        fault('Cannot write '+format+' to a control','NotSupportedException');
    }
    function sample(control,bytes,offset=0,processed=0){
        const block=h.block(control);
        if(!block)return null;
        const [start,bitOffset,size,format]=block,shift=bitOffset&7,pos=start+(bitOffset>>>3)-offset;
        if(pos<0||pos+Math.ceil((size+shift)/8)>bytes.length)return null;
        const view=data(bytes),name=control.name;
        const float=at=>view.getFloat32(at,true);
        let raw;
        // A state block's bit offset can span the entire keyboard and
        // is not necessarily normalized to the first byte of the control.
        const profile=h.library&&h.profile(control);
        if(profile&&(format==='BIT '||format==='SBIT')&&size<=32){
            raw=bitValue(bytes,pos,shift,size);
            if(format==='SBIT'&&!packed(control))raw=size===1?(raw?1:-1):raw-Math.pow(2,size-1);
        }else if((format==='BIT '||format==='SBIT')&&size!==4){
            raw=0;
            for(let i=0;i<size;i++)if(bytes[pos+((shift+i)>>>3)]>>((shift+i)&7)&1){raw=1;break}
        }else if(/^dpad($|\/[xy]$)/.test(name)&&size===4){
            const mask=bytes[pos]>>>shift;
            const x=((mask>>>3)&1)-((mask>>>2)&1),y=(mask&1)-((mask>>>1)&1);
            const unit=x&&y?Math.SQRT1_2:1;
            raw=name==='dpad'?v2(x*unit,y*unit):name.endsWith('/x')?x*unit:y*unit;
        }else if(format==='VEC2')raw=v2(float(pos),float(pos+4));
        else if(format==='VEC3')raw=M.v(float(pos),float(pos+4),float(pos+8));
        else if(format==='QUAT')raw=M.q(float(pos),float(pos+4),float(pos+8),float(pos+12));
        else if(format==='TOUC')raw=takeTouch(view,pos);
        else if(format==='DBL ')raw=view.getFloat64(pos,true);
        else if(control.device==='touchscreen'&&(name==='press'||name.endsWith('/press'))){
            const phase=bytes[pos];
            raw=+(phase===1||phase===2||phase===5);
        }
        else if(format==='FLT ')raw=float(pos);
        else if(format==='BIT '||format==='SBIT')raw=+!!(bytes[pos+(shift>>>3)]>>>(shift&7)&((1<<size)-1));
        else if(format==='USHT')raw=view.getUint16(pos,true);
        else if(format==='SHRT')raw=view.getInt16(pos,true);
        else if(format==='UINT')raw=view.getUint32(pos,true);
        else if(format==='INT ')raw=view.getInt32(pos,true);
        else if(format==='BYTE')raw=bytes[pos];
        else if(format==='SBYT')raw=view.getInt8(pos);
        else return null;
        if(profile){
            if(typeof raw==='number'&&packed(control)&&format!=='FLT '&&format!=='DBL ')
                raw=normalized(raw,size,format);
            return h.library.sample(control,raw,profile);
        }
        const part=name.split('/').pop();
        if(typeof raw==='number'&&name.includes('/')&&format==='FLT '){
            if(part==='left'||part==='down')raw=Math.max(0,-raw);
            if(part==='right'||part==='up')raw=Math.max(0,raw);
        }
        const joystick=control.device==='joystick'&&name==='stick';
        if(!joystick&&(control.device!=='gamepad'||!/^((left|right)stick)(\/|$)/.test(name)))return {raw,value:raw};
        if(processed&(name.startsWith('leftstick')?1:2))return {raw,value:raw};
        const lo=h.settings.defaultDeadzoneMin,hi=h.settings.defaultDeadzoneMax;
        const magnitude=typeof raw==='number'?Math.abs(raw):Math.hypot(raw.x,raw.y);
        const fraction=magnitude<=lo?0:(magnitude>=hi?1:(magnitude-lo)/(hi-lo))/magnitude;
        return {raw,value:typeof raw==='number'?raw*fraction:v2(raw.x*fraction,raw.y*fraction)};
    }
    function neutral(c){
        const format=h.block(c)?.[3];
        if(format==='TOUC')return zero(ns+'TouchState');
        if(format==='VEC3')return M.v();
        if(format==='QUAT')return M.q(0,0,0,0);
        if(format==='VEC2'||/^(position|scroll|delta|leftstick|rightstick|dpad|radius)$/.test(c.name))return v2();
        return 0;
    }
    function same(a,b){
        if(a===b)return true;
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        if(a.$type===ns+'TouchState')
            return b.$type===a.$type&&a.touchId===b.touchId&&a.phaseId===b.phaseId&&
                same(a.position,b.position)&&same(a.delta,b.delta)&&a.pressure===b.pressure&&same(a.radius,b.radius)&&
                a.tapCount===b.tapCount&&a.flags===b.flags&&a.displayIndex===b.displayIndex&&
                a.startTime===b.startTime&&a.updateStepCount===b.updateStepCount&&same(a.startPosition,b.startPosition);
        return a.x===b.x&&a.y===b.y&&a.z===b.z&&a.w===b.w;
    }
    function accepts(c,p){
        if(!p)return false;
        if(describe(h.owner(c)).stateFormat===p.format)return true;
        // Unity exposes a single contact through primaryTouch and its
        // children only. It cannot stand in for all ten slot controls.
        return p.format===P.code('TOUC')&&c.device==='touchscreen'&&/^primarytouch(\/|$)/i.test(c.name);
    }
    function fromEvent(c,e,raw){
        const p=payload(e);
        if(!accepts(c,p))return;
        const result=sample(c,p.bytes,p.offset,e.processedSticks);
        if(result)return raw?result.raw:result.value;
    }
    function toEvent(c,e,value){
        const p=payload(e),block=h.block(c);
        if(!block||!accepts(c,p))fault('Wrong state event format');
        writeControl(c,value,p.bytes,p.offset);
    }
    function writeControl(c,value,bytes,offset){
        const block=h.block(c);
        if(h.library&&h.profile(c)){
            value=h.library.encode(value,h.profile(c).p);
            if(packed(c)&&block[3]!=='FLT '&&block[3]!=='DBL ')value=discrete(value,block[2],block[3]);
        }
        store(block,value,bytes,offset);
    }
    return {putTouch,takeTouch,zero,four,fourCall,structure,unpack,describe,full,part,payload,fromEvent,toEvent,accepts,writeControl,sample,statePacket,store,neutral,same,defaults,resetInEvent};
}
