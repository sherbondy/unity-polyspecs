// NativeText shares a header across copies. UnsafeText copies the header
// itself. Both use the same checked allocations and byte layout as UnsafeList.
// Length and capacity exclude the trailing NUL. Embedded NULs are content.
function polyNativeText(M,S){
    const base='Unity.Collections.',native=base+'NativeText',raw=base+'LowLevel.Unsafe.UnsafeText';
    const ro=native+'+ReadOnly',enumerator=native+'+Enumerator',list=base+'LowLevel.Unsafe.UnsafeList`1';
    const f=S.fixedValues,p=S.pointers,kind=t=>t===native||t===raw||t===ro;
    const fail=(message,type='InvalidOperationException')=>{throw S.exception(message,'System.'+type)};
    const empty=type=>({$type:type,$struct:true,$textStorage:null});
    const operation=(x,name,...args)=>S.unsafeContainers.call(list,name,x,args,'Byte',0);
    function storage(x,write=false){
        if(write&&x?.$type===ro)fail('Cannot modify read-only text');
        const h=x?.$textStorage;
        const data=x?.$type===raw?h:h?.data;
        if(!data?.Ptr)fail('The text allocation is not live','ObjectDisposedException');
        p.check(data.Ptr,data.m_length,write);
        return data;
    }
    function bytes(x){
        const h=storage(x);
        return p.bytes(h.Ptr,h.m_length-1);
    }
    function size(n){
        if(!Number.isSafeInteger(n)||n<0||n>=1000000)
            fail('Invalid UTF-8 buffer length','ArgumentOutOfRangeException');
        return n+1;
    }
    function resize(h,n,clear){
        operation(h,'Resize',size(n),clear);
        p.store(p.add(h.Ptr,n),'Byte',0);
    }
    function construct(type,target,args){
        const [a,b]=args.map(S.get);
        if(type===enumerator){
            const value={$type:type,$struct:true,$enumerator:true,owner:M.copy(a),index:0,current:f.rune(0)};
            if(target?.$ref)S.write(target,value);
            return value;
        }
        const src=b==null||typeof a==='number'?null:f.bytesOf(a);
        const capacity=b==null?512:src?typeof a==='string'?a.length*2:src.length:a;
        const data=operation(null,'.ctor',size(capacity),b??a);
        try{
            if(src&&src.length>=data.m_capacity)fail('Source exceeds the allocated UTF-8 capacity','ArgumentException');
            resize(data,src?.length??0,0);
            if(src?.length)p.transfer(data.Ptr,Uint8Array.from(src),true);
            const x=empty(type);
            x.$textStorage=type===raw?data:{$type:'$textOwner',data};
            if(target?.$ref)S.write(target,x);
            return x;
        }catch(error){
            operation(data,'Dispose');
            throw error;
        }
    }
    function call(type,name,target,args){
        if(name==='.ctor')return construct(type,target,args);
        const x=S.get(target),[a,b]=args.map(S.get);
        if(type===enumerator){
            switch(name){
                case 'Dispose':return;
                case 'Reset':x.index=0;x.current=f.rune(0);return;
                case 'get_Current':return M.copy(x.current);
                case 'MoveNext':{
                    const h=storage(x.owner),n=h.m_length-1-x.index;
                    if(n<=0)return 0;
                    const [cp,step]=f.read(p.bytes(p.add(h.Ptr,x.index),Math.min(n,4)),0);
                    x.index+=step;x.current=f.rune(cp);return 1;
                }
            }
            fail('Unknown text iterator operation '+name,'NotSupportedException');
        }
        if(name==='op_Equality'||name==='op_Inequality'){
            const equal=f.compare(f.bytesOf(a),f.bytesOf(b))===0;
            return +(equal===(name==='op_Equality'));
        }
        if(name==='Dispose'){
            if(x.$textStorage){
                const h=storage(x,true);
                operation(h,'Dispose');
                x.$textStorage=null;
            }
            if(args.length)return S.jobs.done();
            return;
        }
        if(name==='get_IsCreated')return +!!x.$textStorage;
        if(!x.$textStorage){
            if(name==='get_IsEmpty')return 1;
            if(name==='ToString'||name==='get_Value')return '';
        }
        const write=/^(set_|Clear|ElementAt|TryResize|Add)/.test(name);
        const h=storage(x,write),n=h.m_length-1;
        switch(name){
            case 'get_IsEmpty':return +(n===0);
            case 'get_Length':return n;
            case 'get_Capacity':return h.m_capacity-1;
            case 'get_Value':case 'ToString':return f.decode(bytes(x));
            case 'AsReadOnly':return {...x,$type:ro};
            case 'GetUnsafePtr':return type===ro?p.window(h.Ptr,h.m_capacity,true):h.Ptr;
            case 'get_Item':case 'set_Item':case 'ElementAt':
                if(!Number.isSafeInteger(a)||a<0||a>=n)fail('Index outside UTF-8 buffer','IndexOutOfRangeException');
                return operation(h,name,a,b);
            case 'Clear':return resize(h,0,0);
            case 'set_Length':return resize(h,a,0);
            case 'set_Capacity':return operation(h,'SetCapacity',size(a));
            case 'TryResize':resize(h,a,type===raw?b:0);return 1;
            case 'Add':resize(h,n+1,0);return operation(h,'set_Item',n,a);
            case 'GetEnumerator':return construct(enumerator,null,[x]);
            case 'GetHashCode':return f.code(bytes(x));
            case 'Equals':case 'CompareTo':{
                const other=a?.$box?a.value:a;
                if(!other?.$fixed&&!other?.$textStorage&&typeof other!=='string')return 0;
                const c=f.compare(bytes(x),f.bytesOf(other));
                return name==='Equals'?+(c===0):c;
            }
        }
        fail('Unknown native text operation '+name,'NotSupportedException');
    }
    return {call,bytes,empty,owns:kind,allocator:x=>storage(S.get(x)).Allocator};
}
