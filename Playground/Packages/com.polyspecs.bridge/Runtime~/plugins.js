// Marshals reachable C ABI imports into one aligned, bounded call frame.
// The matched NDK module contains statically linked, target-typed calls.
// No script can resolve a symbol or manufacture a process address.
function polyPlugins(S){
    const api=S.doc.plugins;
    const limit=16*1024*1024,base=0x80000000;
    const align=n=>Math.ceil(n/8)*8;
    const codec=polyStorageViews(S).codec,text=polyByteText(S);
    const fail=(message,kind='System.Runtime.InteropServices.MarshalDirectiveException')=>{
        throw S.exception(message,kind);
    };
    const size=n=>{
        if(!Number.isSafeInteger(n)||n<0||n>limit)fail('Native call exceeds the 16 MiB budget','System.ArgumentOutOfRangeException');
        return n;
    };
    const encoding=width=>width===2?'utf-16':'utf-8';
    function encode(value,width){
        if(value.length*width>limit)fail('Native string is too long');
        return text.encode(value,encoding(width));
    }
    function string(bytes,width,terminated=true){
        let n=bytes.length;
        if(terminated)for(let i=0;i<n;i+=width)if(bytes[i]===0&&(width===1||bytes[i+1]===0)){n=i;break}
        return text.decode(bytes.subarray(0,n),encoding(width));
    }
    // Handle tokens have a high 20-bit id and a low 32-bit byte offset.
    // Their bits are meaningful only within this instance of the module.
    const handle=codec('UInt64'),int=codec('UInt32');
    function layout(shape){
        if(shape==='Void')return {size:0};
        if(shape==='Handle')return handle;
        if(shape==='Bool1'||shape==='Bool4'){
            const cell=codec(shape==='Bool1'?'Byte':'Int32');
            return {size:cell.size,read:(v,i)=>+!!cell.read(v,i),write:(v,i,x)=>cell.write(v,i,+!!x)};
        }
        if(typeof shape==='string')return codec(shape);
        if(Array.isArray(shape)){
            const [stride,type,fields]=shape;
            const members=fields.map(([k,at,sub])=>[k,at,layout(sub)]);
            return {size:stride,read(v,p){
                const value={$type:type,$struct:true};
                for(const [k,at,item] of members)value[k]=item.read(v,p+at);
                return value;
            },write(v,p,value){
                for(const [k,at,item] of members)item.write(v,p+at,value?.[k]);
            }};
        }
        const {count,width}=shape;
        if(width){
            const length=count*width;
            return {size:length,read:(v,p)=>string(new Uint8Array(v.buffer,v.byteOffset+p,length),width),
                write(v,p,value){
                    const a=new Uint8Array(v.buffer,v.byteOffset+p,length);
                    a.fill(0);
                    if(value)a.set(encode(value,width).slice(0,length-width));
                }};
        }
        const cell=layout(shape.element);
        return {size:count*cell.size,read:(v,p)=>Array.from({length:count},(_,i)=>cell.read(v,p+i*cell.size)),
            write(v,p,value){
                if(value!=null&&value.length!==count)fail('Fixed native array has the wrong length','System.ArgumentException');
                for(let i=0;i<count;i++)cell.write(v,p+i*cell.size,value?.[i]);
            }};
    }
    let driver,lastError=0;
    function dispatch(id,slots,callback,saveError){
        if(!driver){
            if(!S.adapter.openPlugins)fail('Native plugin module is unavailable','System.DllNotFoundException');
            driver=S.adapter.openPlugins();
        }
        let n=16+slots.length*8;
        // Union every window with the same backing owner. An array,
        // ref array[i] and byte* into it must see identical bytes during
        // the call, not just agree after the final copy back.
        const groups=new Map();
        for(const item of slots){
            if(!item?.owner)continue;
            const start=Math.floor(item.offset/8)*8,end=item.offset+size(item.size);
            const g=groups.get(item.owner);
            if(g){g.start=Math.min(g.start,start);g.end=Math.max(g.end,end)}
            else groups.set(item.owner,{start,end});
        }
        for(const g of groups.values()){
            g.pos=n;n+=align(size(g.end-g.start)+1);
        }
        for(const item of slots){
            if(!item||item.pos)continue;
            const g=item.owner&&groups.get(item.owner);
            if(g){item.pos=g.pos+item.offset-g.start;continue}
            item.pos=n;n+=align(Math.max(1,size(item.size)));
        }
        const buffer=new ArrayBuffer(size(n)),view=new DataView(buffer);
        view.setUint32(0,0x31505350,true);
        view.setUint32(4,id,true);
        view.setUint32(8,slots.length,true);
        for(let i=0;i<slots.length;i++){
            const item=slots[i];
            if(!item)continue;
            view.setUint32(16+i*8,item.pos,true);
            view.setUint32(20+i*8,item.size|(item.token?base:0),true);
            if(!item.written&&item.write){
                item.write(view,item.pos,item.value);
                item.written=true;
            }
        }
        let pending;
        const result=callback?driver(buffer,(slot,data)=>{
            try{callback(slot,data)}
            catch(e){pending=e;return false}
        }):driver(buffer);
        if(pending)throw pending;
        if(typeof result==='string')fail(result,'System.Runtime.InteropServices.ExternalException');
        if(saveError)lastError=view.getInt32(12,true);
        for(const item of slots)if(item?.after&&!item.done){
            item.after(view,item.pos);item.done=true;
        }
        return slots[0]?.read?.(view,slots[0].pos,result);
    }

    const item=(cell,value)=>({...cell,value});
    function createCallback(signature){
        const result=layout(signature[0]);
        let bytes=align(result.size);
        const params=signature.slice(1).map(p=>{
            const cell=layout(p.layout),offset=bytes;
            bytes+=align(cell.size);
            return {cell,offset,ref:p.ref};
        });
        return (fn,buffer)=>{
            if(buffer.byteLength!==Math.max(bytes,1))fail('Incorrect native callback layout');
            const v=new DataView(buffer),values=[],args=[];
            for(const {cell,offset,ref} of params){
                const k=values.length;
                const value=cell.read(v,offset);
                values.push(value);
                args.push(ref?S.ref(values,k):value);
            }
            const returned=S.broadcast(fn,args);
            if(result.size)result.write(v,0,returned);
            params.forEach(({cell,offset,ref},i)=>{if(ref)cell.write(v,offset,values[i])});
        };
    }
    const compile=p=>({...p,cell:p.layout?layout(p.layout):null,callback:p.args&&createCallback(p.args)});
    const contracts=api.calls.map(c=>({...c,result:compile(c.result),args:c.args.map(compile)}));
    function invoke(index,args){
        const spec=contracts[index];
        if(!spec||spec.args.length!==args.length)fail('Invalid native import');
        const output=spec.result;
        const slots=[output.kind==='void'?null:output.kind==='string'?{
            size:4,read(v,p,data){
                const len=int.read(v,p);
                if(!len)return null;
                if(len===1)return '';
                if(data?.byteLength!==len-1)fail('Inconsistent native text result');
                return string(new Uint8Array(data),output.width,false);
            }
        }:{size:output.cell.size,read:output.cell.read}];
        const shared=new Map();
        let callback;
        function address(owner,k,cell,length,read,write,source,dest){
            let group=shared.get(owner);
            if(!group){group=new Map();shared.set(owner,group)}
            let entry=group.get(k);
            const bytes=size(length*cell.size);
            if(!entry){
                entry={size:bytes};
                group.set(k,entry);
            }
            if(entry.size!==bytes)fail('Conflicting widths for aliased native arguments');
            if(read&&!entry.write)entry.write=source;
            if(write&&!entry.after)entry.after=dest;
            return entry;
        }
        function window(p,length){
            const permission=S.pointers.check(p,length);
            const bytes=size(length);
            return {owner:permission.key,offset:p.offset,size:bytes,
                write:(v,i)=>S.pointers.copyToPlugin(p,new Uint8Array(v.buffer,i,bytes)),
                after:!permission.readOnly?(v,i)=>S.pointers.transfer(p,new Uint8Array(v.buffer,i,bytes),true):null};
        }
        for(let i=0;i<args.length;i++){
            const p=spec.args[i],a=args[i],cell=p.cell;
            const read=!p.outOnly,write=!p.inOnly;
            switch(p.kind){
                case 'value':slots.push(item(cell,a));break;
                case 'handle':case 'pointer':{
                    if(a==null||a===0){slots.push(null);break}
                    const ptr=a.$ref?S.pointers.local(a,p.layout):a;
                    if(!ptr?.$ptr){slots.push({...item(handle,ptr),token:true});break}
                    if(ptr.region.native){
                        const r=S.pointers.check(ptr);
                        slots.push({...item(handle,r.key+ptr.offset),token:true});break;
                    }
                    slots.push(window(ptr,ptr.region.end-ptr.offset));break;
                }
                case 'ref':case 'handleRef':{
                    if(!a?.$ref)fail('Expected a managed address for native argument '+i);
                    if(a.$pointer?.$ptr){slots.push(window(a.$pointer,cell.size));break}
                    const target=address(a.owner,a.key,cell,1,read,write,
                        (v,at)=>cell.write(v,at,S.get(a)),(v,at)=>S.write(a,cell.read(v,at)));
                    if(a.element){target.owner=a.owner;target.offset=a.key*cell.size}
                    slots.push(target);
                    break;
                }
                case 'callback':
                    slots.push(item(int,a?1:0));
                    callback=(k,bytes)=>{
                        if(!spec.args[k-1]?.callback||!args[k-1])fail('Unregistered native callback');
                        spec.args[k-1].callback(args[k-1],bytes);
                    };
                    break;
                case 'array':{
                    if(a==null){slots.push(null);break}
                    const array=a,count=array.length;
                    if(!Number.isInteger(count)||count<0)fail('Expected an array for native argument '+i);
                    const declared=p.lengthArg==null?0:number(S.get(args[p.lengthArg]));
                    const min=(p.min||0)+declared;
                    if(!Number.isSafeInteger(min)||declared<0||min>count)fail('Native array is shorter than its declared count','System.ArgumentException');
                    const slot=address(array,'[]',cell,count,read,write,
                        (v,at)=>{
                            if(p.layout==='Byte')new Uint8Array(v.buffer,at,count).set(array);
                            else for(let k=0;k<count;k++)cell.write(v,at+k*cell.size,array[k]);
                        },(v,at)=>{
                            for(let k=0;k<count;k++)array[k]=cell.read(v,at+k*cell.size);
                        });
                    slot.owner=array;slot.offset=0;slots.push(slot);
                    break;
                }
                case 'string':case 'builder':{
                    if(a==null){slots.push(null);break}
                    const mutable=p.kind==='builder';
                    const bytes=read?encode(mutable?a.text:a,p.width):[];
                    const n=size(Math.max(mutable?a.capacity*p.width:0,bytes.length)+p.width);
                    slots.push({size:n,write:(v,pos)=>new Uint8Array(v.buffer,pos,n).set(bytes),
                        after:mutable&&write?(v,pos)=>{
                            a.text=string(new Uint8Array(v.buffer,pos,n),p.width);
                            a.capacity=Math.max(a.capacity,a.text.length);
                        }:null});
                    break;
                }
                default:fail('Unknown native argument kind');
            }
        }
        return dispatch(index,slots,callback,spec.error);
    }

    function number(value){
        if(value?.$box)value=value.value;
        if(value?.$i64)value=S.i64.value(value);
        if(!Number.isSafeInteger(value))fail('Native integer outside the portable range','System.OverflowException');
        return value;
    }
    function pointer(method,self,args,returns,unsigned=false){
        const [a,b]=args;
        const convert=v=>{
            if(v?.$ref)v=S.pointers.local(v);
            if(v?.$ptr){
                if(v.region.native)return convert(v.region.key+v.offset);
                if(['Int64','UInt64','Int32','UInt32'].includes(returns))
                    fail('A pinned location has no process address','System.NotSupportedException');
                return v;
            }
            if(returns==='Int32')return v|0;
            if(returns==='UInt32')return v>>>0;
            return v?.$i64?v:number(v);
        };
        const equal=(x,y)=>x?.$ptr||y?.$ptr?S.pointers.compare('===',x,y):S.i64.compare(x||0,y||0)===0;
        const offset=(x,n)=>x?.$ptr?S.pointers.add(x,n):S.i64.op('add',x,n);
        switch(method){
            case 'get_Size':return 8;
            case 'ToPointer':return S.pointers.native(self);
            case 'op_Explicit':case '.ctor':return returns.endsWith('*')?S.pointers.native(a):convert(a);
            case 'ToInt64':case 'ToInt32':case 'ToUInt64':case 'ToUInt32':return convert(self);
            case 'op_Equality':return +equal(a,b);
            case 'op_Inequality':return +!equal(a,b);
            case 'Equals':return +(a!=null&&equal(self,a?.$box?a.value:a));
            case 'Add':case 'op_Addition':return offset(a,b);
            case 'Subtract':case 'op_Subtraction':return offset(a,-b);
            case 'GetHashCode':return self?.$ptr?self.offset|0:self|0;
            case 'ToString':return S.i64.string(convert(self),unsigned,a||'');
        }
        fail('Unknown pointer operation '+method);
    }
    const fixed=cell=>({size:cell.size,read:cell.read});
    const allocation=n=>dispatch(base,[fixed(handle),item(int,size(number(n)))]);
    const release=p=>dispatch(base+1,[null,item(handle,p)]);
    function transfer(ptr,length,read,write,pointers=false){
        size(length);
        if(!length)return;
        if(ptr?.$ptr){
            const bytes=new Uint8Array(length),v=new DataView(bytes.buffer);
            if(write)write(v,0);
            S.pointers.transfer(ptr,bytes,!!write);
            if(read)read(v,0);
            return;
        }
        dispatch(base+(pointers?6:3)+(write?1:0),[null,item(handle,ptr),{size:length,write,after:read}]);
    }
    function memory(method,args,shape){
        const [a,b,c,d]=args;
        if(method==='AllocCoTaskMem'||method==='AllocHGlobal')return allocation(a);
        if(method==='ReAllocHGlobal'||method==='ReAllocCoTaskMem')
            return dispatch(base+2,[fixed(handle),item(handle,a),item(int,size(number(b)))]);
        if(method==='FreeHGlobal'||method==='FreeCoTaskMem')return release(a);
        if(method==='Copy'){
            const to=Array.isArray(a)||ArrayBuffer.isView(a)||a==null;
            const array=to?a:b,ptr=to?c:a,start=to?b:c;
            if(!array)fail('Expected an array','System.ArgumentNullException');
            if(!Number.isInteger(start)||!Number.isInteger(d)||start<0||d<0||start>array.length-d)
                fail('Marshal.Copy exceeds array bounds','System.ArgumentOutOfRangeException');
            const cell=layout(shape);
            const op=(view,pos)=>{
                for(let i=0;i<d;i++,pos+=cell.size){
                    if(to)cell.write(view,pos,array[start+i]);
                    else array[start+i]=cell.read(view,pos);
                }
            };
            transfer(ptr,size(cell.size*d),to?null:op,to?op:null,shape==='Handle');
            return;
        }
        if(method.startsWith('StringTo')){
            if(a==null)return 0;
            const width=method.endsWith('Uni')?2:1;
            const bytes=encode(a,width),n=size(bytes.length+width),ptr=allocation(n);
            try{
                transfer(ptr,n,null,(v,p)=>new Uint8Array(v.buffer,p,n).set(bytes));
                return ptr;
            }catch(e){release(ptr);throw e}
        }
        if(method.startsWith('PtrToString')||method.startsWith('ZeroFree')){
            const empty=method.startsWith('ZeroFree');
            if(!a)return empty?undefined:null;
            const width=method.endsWith('Uni')||method.endsWith('Unicode')?2:1;
            const length=b===undefined?dispatch(base+5,[fixed(int),item(handle,a),item(int,width)]):size(b*width);
            if(empty){
                transfer(a,length+width,null,()=>{});
                release(a);return;
            }
            let result='';
            transfer(a,length,(v,p)=>{result=string(new Uint8Array(v.buffer,p,length),width,false)});
            return result;
        }
        if(!shape){
            const value=method==='PtrToStructure'?b:method==='DestroyStructure'?b:a;
            const type=typeof value==='string'?value:value?.$type||S.boxes?.name(value);
            shape=api.layouts?.[type];
            if(!shape)fail('Native layout was not retained for '+type+'. Use the generic overload.');
        }
        const cell=layout(shape);
        if(method==='SizeOf')return cell.size;
        if(method==='OffsetOf'){
            const name=args[args.length-1];
            const field=Array.isArray(shape)&&shape[2].find(x=>x[0]===name);
            if(!field)fail('Unknown native field '+name,'System.ArgumentException');
            return field[1];
        }
        if(method==='DestroyStructure')return; // Only inline, unmanaged storage.
        if(method==='StructureToPtr'){
            const value=a?.$box?a.value:a;
            transfer(b,cell.size,null,(v,p)=>cell.write(v,p,value),shape==='Handle');
            return;
        }
        if(method==='PtrToStructure'){
            if(!a)return null;
            let result;
            transfer(a,cell.size,(v,p)=>{result=cell.read(v,p)},null,shape==='Handle');
            if(b&&typeof b==='object'){
                Object.assign(b,result);
                return;
            }
            return result;
        }
        const write=method.startsWith('Write');
        if(write||method.startsWith('Read')){
            const offset=args.length===(write?3:2)?b:0;
            let result;
            const p=a?.$ptr?S.pointers.add(a,offset):a+offset;
            if(write)transfer(p,cell.size,null,(v,p)=>cell.write(v,p,args[args.length-1]),shape==='Handle');
            else transfer(p,cell.size,(v,p)=>{result=cell.read(v,p)},null,shape==='Handle');
            return result;
        }
        fail('Unknown Marshal operation '+method);
    }
    return {invoke,layout,memory,pointer,transfer,get lastError(){return lastError}};
}
