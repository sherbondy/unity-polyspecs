// CLR rectangular arrays are row-major. Keep a flat checked buffer so
// Array.Copy, array initializers and refs all use the same element storage.
function polyRectArrays(M,S){
    const layout=new WeakMap();
    const fail=(message,type='Argument')=>{throw S.exception(message,'System.'+type+'Exception')};
    const required=items=>{if(items==null)fail('Array cannot be null','ArgumentNull')};
    const intIndex=value=>{
        if(!Number.isInteger(value)||value<-2147483648||value>2147483647)fail('Array index exceeds Int32','ArgumentOutOfRange');
        return value;
    };
    const lower=(arr,k=0)=>layout.get(arr)?.bases?.[k]??0;
    const allocated=new Map();
    // Type.MakeArrayType is independent of allocating an instance.
    // The rank-one overload denotes T[*]. The parameterless one is T[].
    function makeType(type,rank,vector){
        required(type);
        if(rank<1||!Number.isInteger(rank))fail('Invalid array rank','IndexOutOfRange');
        if(rank>32)fail('Array rank exceeds 32','TypeLoad');
        const item=type.endsWith('&')?type.slice(0,-1):type;
        const suffix='['+(rank===1&&!vector?'*':','.repeat(rank-1))+']';
        const key=item+suffix;
        const facts=S.doc.types.$typeFacts;
        if(!allocated.has(key)&&!facts?.[key]){
            const f=facts?.[item]||allocated.get(item);
            if(!f)fail('Element type was not retained','TypeLoad');
            const full=f.full===null?null:(f.full??item)+suffix;
            const where=f.qualified?.lastIndexOf(', '+f.assembly+',')??-1;
            const base=facts?.['System.Array'];
            const t={element:item,rank,IsArray:true,HasElementType:true,IsSZArray:vector,
                IsVariableBoundArray:!vector,IsPublic:true,IsSerializable:true,IsClass:true,
                IsSealed:true,IsAutoLayout:true,IsAnsiClass:true,IsVisible:!!f.IsVisible,
                ContainsGenericParameters:!!f.ContainsGenericParameters,code:1,attributes:0x2101,
                base:'System.Array',name:(f.name??item.split(/[.+]/).pop())+suffix,full,
                qualified:where<0?null:full+f.qualified.slice(where),ns:f.ns,assembly:f.assembly,
                interfaces:base?.interfaces,assign:['System.Array','System.Object',...(base?.assign||[])],
                shape:f.storage?.[0]??[item,0],storage:[[key,0],false,0]};
            allocated.set(key,t);
        }
        return key;
    }
    function dynamic(type,args){
        required(type);
        const record=S.doc.types?.$typeFacts?.[type]||allocated.get(type);
        if(!record?.storage)fail('Type cannot be used as an array element: '+type,'NotSupported');
        required(args[0]);
        const lengths=Array.isArray(args[0])?args[0]:args;
        const bases=lengths===args[0]&&args.length===2?args[1]:lengths.map(()=>0);
        required(bases);
        if(lengths.length<1||lengths.length>32||lengths.length!==bases.length)fail('Invalid rank or lower bounds');
        let count=1;
        for(let i=0;i<lengths.length;i++){
            if(intIndex(lengths[i])<0)fail('Negative length','ArgumentOutOfRange');
            if(intIndex(bases[i])+lengths[i]>2147483647)fail('Lower bound and length exceed Int32');
            count*=lengths[i];
        }
        const [shape,primitive,kind]=record.storage;
        const zero=shape[1]!==1?null:primitive?0:S.zero(shape[0]);
        const data=S.array(count,zero,kind),rank=lengths.length;
        const key=makeType(type,rank,rank===1&&!bases[0]);
        layout.set(data,{zero,kind,shape:lengths.slice(),bases:bases.slice()});
        return S.boxes.tag(data,key);
    }
    function note(items,zero,kind,shape=null){
        layout.set(items,{zero,kind,shape});
    }
    function inherit(src,dst){if(layout.has(src))layout.set(dst,layout.get(src));S.boxes?.inherit(src,dst)}
    function allocate(shape,zero,kind){
        if(!Array.isArray(shape)||shape.length<2||shape.length>32)fail('Array rank out of range');
        let count=1;
        for(const d of shape){
            if(!Number.isInteger(d)||d<0||d>1000000)fail('Array length out of range');
            count*=d;
        }
        const data=S.array(count,zero,kind);
        note(data,zero,kind,shape.slice());
        return data;
    }
    function decode(value,remap){
        const zero=value.primitive?0:value.element?S.zero(value.element):null;
        const items=allocate(value.$dimensions,zero,value.numeric);
        if(value.items?.length!==items.length)fail('Rectangular array data length mismatch');
        for(let i=0;i<items.length;i++)S.put(items,i,S.decode(value.items[i],remap));
        return items;
    }
    const dims=arr=>layout.get(arr)?.shape||[arr.length];
    function offset(arr,at,writing=false){
        const shape=dims(arr);
        if(at.length!==shape.length+(writing?1:0))fail('Incorrect array rank');
        let index=0;
        for(let i=0;i<shape.length;i++){
            const k=intIndex(at[i])-lower(arr,i);
            if(!Number.isInteger(k)||k<0||k>=shape[i])fail('Index outside dimension '+i,'IndexOutOfRange');
            index=index*shape[i]+k;
        }
        return index;
    }
    function access(name,target,args,zero,kind){
        if(name==='.ctor')return allocate(args,zero,kind);
        const arr=S.get(target);
        if(!Array.isArray(arr))fail('Missing array reference');
        const index=offset(arr,args,name==='Set');
        if(name==='Address')return S.ref(arr,index);
        if(name==='Set')return S.put(arr,index,args[args.length-1]);
        return S.at(arr,index);
    }
    function bounds(arr,first,count,type='Argument'){
        required(arr);intIndex(first);intIndex(count);
        if(!Array.isArray(arr)||!Number.isInteger(first)||!Number.isInteger(count)||
            first<0||count<0||first>arr.length-count)fail('Array range out of bounds',type);
    }
    function empty(items){
        if(layout.has(items))return layout.get(items).zero;
        // Arrays from the scene may have no managed allocation record.
        const t=items.find(v=>v!=null);
        if(typeof t==='number'||typeof t==='boolean')return 0;
        if(t?.$struct)return S.zero(t.$type);
        if(t?.r!==undefined&&t.a!==undefined)return M.color(0,0,0,0);
        if(t?.x!==undefined)return t.w!==undefined?M.q(0,0,0,0):t.z!==undefined?M.v():M.v2();
        return null;
    }
    function call(name,x,args){
        const [a,b,c]=args;
        switch(name){
            case 'get_IsSynchronized':case 'get_IsReadOnly':return 0;
            case 'get_IsFixedSize':return 1;
            case 'get_SyncRoot':return x;
            case 'get_Rank':return dims(x).length;
            case 'CreateInstance':return dynamic(a,args.slice(1));
            case 'Initialize':return; // Unity's C# value types have implicit zero constructors.
            case 'CopyTo':return call('Copy',null,[x,lower(x),a,b,x.length]);
            case 'get_Length':case 'get_LongLength':return x.length;
            case 'GetLowerBound':case 'GetUpperBound':case 'GetLength':case 'GetLongLength':{
                const shape=dims(x);
                if(!Number.isInteger(a)||a<0||a>=shape.length)fail('Dimension out of range','IndexOutOfRange');
                return name==='GetLowerBound'?lower(x,a):name==='GetUpperBound'?lower(x,a)+shape[a]-1:shape[a];
            }
            case 'GetValue':{
                const v=S.at(x,offset(x,Array.isArray(a)?a:args));
                return S.boxes?S.boxes.load(x,v):v;
            }
            case 'SetValue':return S.put(x,offset(x,Array.isArray(b)?b:args.slice(1)),S.boxes?S.boxes.store(x,a,empty(x)):a);
            case 'Clone':{
                const result=S.array(x.length,empty(x),layout.get(x)?.kind);
                for(let i=0;i<x.length;i++){S.step();S.put(result,i,x[i])}
                inherit(x,result);return result;
            }
            case 'Clear':{
                required(a);const start=b==null?0:b-lower(a),count=c??a.length;
                bounds(a,start,count,'IndexOutOfRange');
                const value=empty(a);
                for(let i=0;i<count;i++){S.step();S.put(a,start+i,value)}
                return;
            }
            case 'Copy':case 'ConstrainedCopy':{
                const dest=args.length===3?b:c;
                required(a);required(dest);
                const from=args.length===3?0:intIndex(b)-lower(a),to=args.length===3?0:intIndex(args[3])-lower(dest);
                if(from<0||to<0||args[args.length-1]<0)fail('Negative index or length','ArgumentOutOfRange');
                const count=args[args.length-1];
                bounds(a,from,count);bounds(dest,to,count);
                if(dims(a).length!==dims(dest).length)fail('Array ranks must match','Rank');
                if(name==='ConstrainedCopy'&&a!==dest&&S.boxes&&S.boxes.name(a)!==S.boxes.name(dest)){
                    const staged=[];
                    for(let i=0;i<count;i++){
                        S.step();staged.push(S.boxes.store(dest,S.boxes.load(a,a[from+i]),empty(dest)));
                    }
                    for(let i=0;i<count;i++)S.put(dest,to+i,staged[i]);
                    return;
                }
                for(let j=0;j<count;j++){
                    S.step();
                    const i=a===dest&&to>from?count-j-1:j;
                    const v=a[from+i];
                    if(S.boxes&&a!==dest&&S.boxes.name(a)!==S.boxes.name(dest))
                        S.put(dest,to+i,S.boxes.store(dest,S.boxes.load(a,v),empty(dest)));
                    else S.put(dest,to+i,v);
                }
                return;
            }
        }
        fail('Unsupported Array method '+name);
    }
    function resize(reference,length,zero,kind,type){
        if(length<0)fail('Negative array length','ArgumentOutOfRange');
        const original=S.get(reference);
        if(original?.length===length)return;
        const target=S.array(length,zero,kind);
        if(original){
            if(!Array.isArray(original)||dims(original).length!==1)fail('Resize requires a one-dimensional array');
            for(let i=0;i<Math.min(length,original.length);i++)S.put(target,i,original[i]);
        }
        if(type)S.boxes.tag(target,type);
        else if(original)S.boxes?.inherit(original,target);
        S.write(reference,target);
    }
    return {call,access,note,inherit,decode,resize,lower,makeType,rank:a=>dims(a).length,info:k=>allocated.get(k)};
}
