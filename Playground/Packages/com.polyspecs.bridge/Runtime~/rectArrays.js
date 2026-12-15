// CLR rectangular arrays are row-major. Keep a flat checked buffer so
// Array.Copy, array initializers and refs all use the same element storage.
function polyRectArrays(M,S){
    const layout=new WeakMap();
    const fail=message=>{throw S.exception(message)};
    function note(items,zero,kind,shape=null){
        layout.set(items,{zero,kind,shape});
    }
    function inherit(src,dst){if(layout.has(src))layout.set(dst,layout.get(src));S.boxes?.inherit(src,dst)}
    function allocate(shape,zero,kind){
        if(!Array.isArray(shape)||shape.length<2||shape.length>8)fail('Array rank out of range');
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
            const k=at[i];
            if(!Number.isInteger(k)||k<0||k>=shape[i])fail('Index outside dimension '+i);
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
    function bounds(arr,first,count){
        if(!Array.isArray(arr)||!Number.isInteger(first)||!Number.isInteger(count)||
            first<0||count<0||first>arr.length-count)fail('Array range out of bounds');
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
            case 'get_Rank':return dims(x).length;
            case 'get_Length':case 'get_LongLength':return x.length;
            case 'GetLowerBound':case 'GetUpperBound':case 'GetLength':case 'GetLongLength':{
                const shape=dims(x);
                if(!Number.isInteger(a)||a<0||a>=shape.length)fail('Dimension out of range');
                if(name==='GetLowerBound')return 0;
                return shape[a]-(name==='GetUpperBound'?1:0);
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
                const start=b??0,count=c??a.length;
                bounds(a,start,count);
                const value=empty(a);
                for(let i=0;i<count;i++){S.step();S.put(a,start+i,value)}
                return;
            }
            case 'Copy':{
                const from=args.length===3?0:b,to=args.length===3?0:args[3],dest=args.length===3?b:c;
                const count=args[args.length-1];
                bounds(a,from,count);bounds(dest,to,count);
                if(dims(a).length!==dims(dest).length)fail('Array ranks must match');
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
    function resize(reference,length,zero,kind){
        const original=S.get(reference);
        if(original?.length===length)return;
        const target=S.array(length,zero,kind);
        if(original){
            if(!Array.isArray(original)||dims(original).length!==1)fail('Resize requires a one-dimensional array');
            for(let i=0;i<Math.min(length,original.length);i++)S.put(target,i,original[i]);
        }
        if(original)S.boxes?.inherit(original,target);
        S.write(reference,target);
    }
    return {call,access,note,inherit,decode,resize};
}
