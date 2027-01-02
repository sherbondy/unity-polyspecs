// StateEvent and DeltaStateEvent carry the device's binary format, not
// action values. Keep bits intact across recording, playback and remapping.
function polyInputState(M,S,P,h){
    const {v2,copy}=M,ns='InputSystem.LowLevel.',fcc='InputSystem.Utilities.FourCC';
    const stat=P.code('STAT'),delta=P.code('DLTA');
    // Match DpadControl.MakeDpadVector's single-precision constant for
    // both the parent vector and its component controls.
    const diagonal=Math.fround(.707107);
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
        // DeltaStateEvent holds an unmanaged state slice. Preserve
        // raw scalar bytes even on controls with normalization.
        if(block[3]==='VC2B')writeControl(control,value,bytes,block[0]);
        else store(block,value,bytes,block[0]);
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
    // Build the report from the installed control tree. The same gamepad
    // action can be backed by floats, compact byte sticks and triggers,
    // a bit per direction or a shared discrete hat. Offsets are layout data.
    const padPlans=new WeakMap();
    function padPlan(device){
        if(!device||device.device!=='gamepad')return null;
        if(padPlans.has(device))return padPlans.get(device);
        const roots=h.roots(device);
        // Older exports identify a declared default through the discrete hat.
        const hasDefaults=roots.some(n=>n.children.some(k=>k.row[14]?.[0]==='hat'&&k.row[14][3]>0));
        const shape={fields:Object.create(null),byteAxes:false,hasDefaults};
        padPlans.set(device,shape);
        for(const node of roots){
            const name=node.name.toLowerCase(),block=node.row[12];
            if(!block)continue;
            const field=shape.fields[name]={block,key:node.name};
            if(name==='dpad'){
                const bits=Object.create(null);
                for(const child of node.children){
                    const key=child.name.toLowerCase();
                    if(!['left','right','up','down'].includes(key))continue;
                    const meta=child.row[14],b=child.row[12];
                    if(!b)continue;
                    if(meta?.[0]==='hat'){
                        const [,min,max,idle,wrap]=meta;
                        if(idle>0)field.idle=idle;
                        bits[key]=v=>+(v!==idle&&(min<=max?v>=min&&v<=max:v>=min&&v<=wrap||v<=max));
                    }else if(b[2]===1){
                        const flag=1<<((b[0]-block[0])*8+b[1]-block[1]);
                        bits[key]=v=>+(!!(v&flag));
                    }
                }
                if(!bits.left||!bits.up||!bits.right||!bits.down)continue;
                const masks=[],count=1<<Math.min(8,block[2]);
                for(let code=0;code<count;code++)masks.push({
                    x:bits.right(code)-bits.left(code),y:bits.up(code)-bits.down(code),code});
                field.encode=(x,y)=>!x&&!y?field.idle||0:
                    masks.find(m=>m.x===Math.sign(x)&&m.y===Math.sign(y))?.code??field.idle??0;
                field.read=(code,k)=>{
                    if(bits[k])return bits[k](code);
                    const m=masks[code]||{x:0,y:0};
                    const factor=m.x&&m.y?diagonal:1;
                    return k==='x'?m.x*factor:k==='y'?m.y*factor:v2(m.x*factor,m.y*factor);
                };
            }else if(block[3]==='VC2B'){
                const axis=k=>{
                    const info=node.children.find(c=>c.name.toLowerCase()===k)?.row[14];
                    const [,min,max,zero,invert,initial]=info||['axis',0,1,.5,k==='y'];
                    const sign=invert?-1:1;
                    return {
                        initial:initial??(shape.hasDefaults?Math.trunc(255*zero):0),
                        encode(x){
                            x=sign*M.clamp(x,-1,1);
                            return Math.round(255*(zero+x*(x<0?zero-min:max-zero)));
                        },
                        read(b){
                            // NormalizeProcessor leaves out-of-range values intact.
                            // The scalar and radial dead zones run after both axes.
                            const f=Math.fround,value=f(b/255),low=f(min),high=f(max),mid=Math.max(low,f(zero));
                            if(value===low)return low<mid?-sign:0;
                            if(mid===low)return sign*f(f(value-low)/f(high-low));
                            return sign*f(f(value-mid)/f(value<mid?mid-low:high-mid));
                        }
                    };
                };
                field.x=axis('x');field.y=axis('y');shape.byteAxes=true;
            }
        }
        return shape;
    }
    function padDefaults(d,bytes){
        const plan=padPlan(d);
        if(!plan)return;
        for(const {block,x,y,idle} of Object.values(plan.fields)){
            if(x&&y){
                // GameController reports separate changes. Start a physical
                // controller centered until SnapOS delivers both axes.
                const center=d.controllerRole==='buttons';
                bytes[block[0]]=center?x.encode(0):x.initial;
                bytes[block[0]+1]=center?y.encode(0):y.initial;
            }
            else if(idle)store(block,idle,bytes,0);
        }
    }
    function padPacket(d,values){
        const plan=padPlan(d),bytes=defaults(d).slice();
        for(const [name,field] of Object.entries(plan.fields)){
            const {block,x,y,encode,key}=field;
            const value=values[key];
            if(encode){
                store(block,encode(value?.[0]??0,value?.[1]??0),bytes,0);
            }else if(x&&y){
                bytes[block[0]]=x.encode(value?.[0]??0);
                bytes[block[0]+1]=y.encode(value?.[1]??0);
            }else if(block[3]==='VEC2'){
                if(value)store(block,v2(...value),bytes,0);
            }else if(value!=null){
                const b=block[3]==='BYTE'?Math.round(255*M.clamp(value)):value;
                store(block,b,bytes,0);
            }
        }
        return statePacket(describe(d).stateFormat,bytes);
    }
    function padValue(c,bytes,pos,format,shift){
        const plan=padPlan(h.owner(c));
        if(!plan)return;
        const [name,part]=c.name.split('/'),field=plan.fields[name];
        if(!field)return;
        if(field.read){
            const block=field.block;
            // Each dpad child may use a different bit of the same byte.
            // Read the entire group to normalize a diagonal only once.
            return field.read(bitValue(bytes,pos,block[1]&7,block[2]),part);
        }
        if(field.x){
            if(!part)return v2(field.x.read(bytes[pos]),field.y.read(bytes[pos+1]));
            const horizontal=part==='left'||part==='right'||part==='x';
            const x=(horizontal?field.x:field.y).read(bytes[pos]);
            if(part==='left'||part==='down')return Math.max(0,-x);
            if(part==='right'||part==='up')return Math.max(0,x);
            return x;
        }
        if(format==='BYTE'&&(name==='lefttrigger'||name==='righttrigger'))return bytes[pos]/255;
    }
    function defaults(d){
        if(!d.defaultState){
            const bytes=new Uint8Array(describe(d).stateSizeInBytes);
            padDefaults(d,bytes);
            h.library?.init(d,bytes,store);
            d.defaultState=bytes;
        }
        return d.defaultState;
    }
    function resetInEvent(c,e){
        const p=payload(e),block=h.block(c);
        if(!block||!accepts(c,p,e))return 0;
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
    function pressed(c,v){
        return v>=(c.pressPoint>0?c.pressPoint:h.settings.defaultButtonPressPoint);
    }
    function vector(control,profile,bytes,offset,processed){
        const parts=h.paths.lanes(control,profile);
        if(profile.axis)return sample(parts[0],bytes,offset,processed)?.value[profile.axis];
        if(profile.dpad){
            const [up,down,left,right]=parts.map(c=>+pressed(c,sample(c,bytes,offset,processed)?.value));
            const x=right-left,y=up-down,k=x&&y?diagonal:1;
            return v2(x*k,y*k);
        }
        // Vector controls read the axes before processors. Their individual
        // normalizers still apply, but axis deadzones do not stack with the
        // parent's radial deadzone.
        const [x,y,z,w]=parts.map(c=>sample(c,bytes,offset,processed)?.raw);
        return parts.length===2?v2(x,y):parts.length===3?M.v(x,y,z):M.q(x,y,z,w);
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
        if(profile?.lanes||profile?.axis)raw=vector(control,profile,bytes,offset,processed);
        else if(control.device==='gamepad'&&(format==='BYTE'||format==='VC2B'||name.startsWith('dpad')))
            raw=padValue(control,bytes,pos,format,shift);
        if(raw===undefined&&profile&&(format==='BIT '||format==='SBIT')&&size<=32){
            raw=bitValue(bytes,pos,shift,size);
            if(format==='SBIT'&&!packed(control))raw=size===1?(raw?1:-1):raw-Math.pow(2,size-1);
        }else if(raw!==undefined){
            // The installed stick, hat or byte format already decoded it.
        }else if((format==='BIT '||format==='SBIT')&&size!==4){
            raw=0;
            for(let i=0;i<size;i++)if(bytes[pos+((shift+i)>>>3)]>>((shift+i)&7)&1){raw=1;break}
        }else if(/^dpad($|\/[xy]$)/.test(name)&&size===4){
            const mask=bytes[pos]>>>shift;
            const x=((mask>>>3)&1)-((mask>>>2)&1),y=(mask&1)-((mask>>>1)&1);
            const unit=x&&y?diagonal:1;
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
        // Static descriptors omit the optional layout library. Keep the
        // raw bytes intact for ReadUnprocessedValue and event playback.
        if(h.settings.compensateForScreenOrientation&&raw?.z!==undefined&&
            /^(accelerometer|gyroscope|biascorrectedgyroscope|gravitysensor|attitudesensor|linearaccelerationsensor)$/.test(control.device))
            return {raw,value:M.orientSensor(S.screen.orientation,raw)};
        const joystick=control.device==='joystick'&&name==='stick';
        if(!joystick&&(control.device!=='gamepad'||!/^((left|right)stick)(\/|$)/.test(name)))return {raw,value:raw};
        if(processed&(name.startsWith('leftstick')?1:2))return {raw,value:raw};
        const lo=h.settings.defaultDeadzoneMin,hi=h.settings.defaultDeadzoneMax;
        return {raw,value:polyDeadzone(raw,lo,hi,v2)};
    }
    function neutral(c){
        const format=h.block(c)?.[3];
        if(format==='TOUC')return zero(ns+'TouchState');
        if(format==='VEC3')return M.v();
        if(format==='QUAT')return M.q(0,0,0,0);
        if(format==='VEC2'||format==='VC2B'||format==='VC2S'||/^(position|scroll|delta|leftstick|rightstick|dpad|radius)$/.test(c.name))return v2();
        if(format==='VC3B'||format==='VC3S')return M.v();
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
    function accepts(c,p,e){
        if(!p)return false;
        const owner=h.owner(c);
        if(describe(owner).stateFormat===p.format)return true;
        // The byte offset belongs to this control and this event only.
        // Leave the original packet unmodified for other readers.
        const at=h.eventOffset?.(owner,e,p.offset,c);
        if(at!=null){p.offset=at;return true}
        // Unity exposes a single contact through primaryTouch and its
        // children only. It cannot stand in for all ten slot controls.
        return p.format===P.code('TOUC')&&c.device==='touchscreen'&&/^primarytouch(\/|$)/i.test(c.name);
    }
    function fromEvent(c,e,raw){
        const p=payload(e);
        if(!accepts(c,p,e))return;
        const result=sample(c,p.bytes,p.offset,e.processedSticks);
        if(result)return raw?result.raw:result.value;
    }
    function toEvent(c,e,value){
        const p=payload(e),block=h.block(c);
        if(!block||!accepts(c,p,e))fault('Wrong state event format');
        writeControl(c,value,p.bytes,p.offset);
    }
    function writeControl(c,value,bytes,offset){
        const block=h.block(c);
        if(c.device==='gamepad'){
            const [name,part]=c.name.split('/'),field=padPlan(h.owner(c))?.fields[name];
            if(field?.x){
                const pos=block[0]-offset;
                if(pos<0||pos+block[2]/8>bytes.length)fault('Control is outside the event');
                if(!part){
                    bytes[pos]=field.x.encode(value.x);bytes[pos+1]=field.y.encode(value.y);return;
                }
                const axis=['left','right','x'].includes(part)?field.x:field.y;
                bytes[pos]=axis.encode(part==='left'||part==='down'?-value:value);return;
            }
            if(field?.encode&&!part)return store(block,field.encode(value.x,value.y),bytes,offset);
            if(block[3]==='BYTE'&&(name==='lefttrigger'||name==='righttrigger'))
                return store(block,Math.round(M.clamp(value)*255),bytes,offset);
        }
        const profile=h.library&&h.profile(c);
        if(profile?.lanes){
            const parts=h.paths.lanes(c,profile);
            for(let i=0;i<parts.length;i++){
                const v=profile.dpad?[value.y,-value.y,-value.x,value.x][i]:value[profile.lanes[i]];
                writeControl(parts[i],profile.dpad&&!pressed(parts[i],v)?0:v,bytes,offset);
            }
            return;
        }
        if(profile){
            value=h.library.encode(value,profile.p);
            if(packed(c)&&block[3]!=='FLT '&&block[3]!=='DBL ')value=discrete(value,block[2],block[3]);
        }
        store(block,value,bytes,offset);
    }
    return {padPacket,putTouch,takeTouch,zero,four,fourCall,structure,unpack,describe,full,part,payload,fromEvent,toEvent,accepts,writeControl,sample,statePacket,store,neutral,same,defaults,resetInEvent};
}
