// NativeArray, NativeSlice and Span operations which depend on real
// element widths. A reinterpretation changes the view, never the bytes.
function polyMemoryViews(S){
    const ptr=S.pointers,b=S.buffers;
    const native='Unity.Collections.NativeArray`1',slice='Unity.Collections.NativeSlice`1';
    const span='System.Span`1',readSpan='System.ReadOnlySpan`1';
    const invalid=(msg,kind='InvalidOperationException')=>{throw S.exception(msg,'System.'+kind)};
    const width=shape=>typeof shape==='string'?S.pointers.width(shape):shape[0];
    const check=(n,m)=>{if(!Number.isInteger(n)||n<0||n>m)invalid('Invalid length or index','ArgumentOutOfRangeException')};
    const ids=new WeakMap();
    let id=0;
    function identity(x){
        if(!x.block)return 0;
        const region=x.block.origin;
        const key=region?region.region.key:x.block;
        if(typeof key!=='object')return Number(key)|0;
        if(!ids.has(key))ids.set(key,++id);
        return Math.imul(ids.get(key),397)^((region?.offset||0)+(x.start||0)*x.block.stride)^b.count(x);
    }
    function nativeView(type,base,n,layout,stride=width(layout),readOnly=false,allocator=1){
        check(n,16777216);
        if(!base?.$ptr)base=ptr.native(base);
        const bytes=width(layout);
        if(stride<bytes||!Number.isSafeInteger(stride))invalid('Element does not fit in the given stride','ArgumentException');
        if(!base){
            if(n)invalid('Nonempty native view requires storage','ArgumentNullException');
            base=ptr.stack(0);
        }
        ptr.check(base,n?(n-1)*stride+bytes:0);
        const data={length:n,loadItem(i){return ptr.load(ptr.add(base,i*stride),layout)},
            storeItem(i,value){ptr.store(ptr.add(base,i*stride),layout,value)}};
        const result=b.borrow(data,stride);
        result.$type=type;result.readOnly=readOnly||!!base.region.readOnly;
        result.block.origin=base;result.block.width=bytes;
        if(allocator>1){
            if(!base.region.allocator||base.offset||base.region.allocator!==allocator)
                invalid('A native view may only own the original allocation');
            result.owns=true;
            result.block.free=()=>ptr.utility('Free',[base,allocator]);
        }
        return result;
    }
    function nativeCall(type,name,target,args,src,dst){
        const [a,z]=args,x=S.get(target);
        if(name==='GetHashCode')return identity(x);
        const p=ptr.array(x,src),n=b.count(x),size=width(src),stride=x.block.stride;
        if(name==='UnsafeElementAt'){
            check(a,n-1);return ptr.reference(ptr.add(p,a*stride),src);
        }
        if(name==='AsSpan'||name==='AsReadOnlySpan')
            return fromPointer(name==='AsSpan'?span:readSpan,p,n,src);
        const bytes=width(dst);
        if(name==='SliceWithStride'){
            const offset=a??0;
            check(offset,size-bytes);
            return nativeView(slice,ptr.add(p,offset),n,dst,stride);
        }
        if(name==='ReinterpretLoad'||name==='ReinterpretStore'){
            check(a,n-1);
            if(a*size+bytes>n*size)invalid('Reinterpretation exceeds storage','ArgumentOutOfRangeException');
            const address=ptr.add(p,a*size);
            if(name==='ReinterpretLoad')return ptr.load(address,dst);
            return ptr.store(address,dst,z);
        }
        if(name!=='SliceConvert'&&name!=='Reinterpret')invalid('Unsupported native view operation '+name);
        if(name==='Reinterpret'&&(args.length===0?size!==bytes:size!==a))
            invalid('The expected element size does not match source storage');
        if(stride!==size||n*size%bytes)invalid('The original range must be contiguous and divisible by the target element size');
        return nativeView(type,p,n*size/bytes,dst,bytes,!!x.readOnly);
    }

    // Keep Span's ordinary indexing interface for all consumers, from
    // numeric formatting to the game's own ref-returning C# methods.
    function fromPointer(type,p,n,shape){
        const bytes=width(shape);
        check(n,Math.floor(16777216/bytes));
        if(!p&&n)invalid('A nonempty span requires storage','ArgumentNullException');
        if(!p)p=ptr.stack(0);
        if(!p.$ptr)p=ptr.native(p);
        ptr.check(p,n*bytes);
        const index=value=>typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value);
        const values=new Proxy(new Array(n),{
            get(target,key){
                if(key==='$range')return {p,shape,bytes};
                if(!index(key))return target[key];
                const i=+key;
                if(i>=n)return;
                return ptr.load(ptr.add(p,bytes*i),shape);
            },
            set(target,key,value){
                if(!index(key))return false;
                check(+key,n-1);
                ptr.store(ptr.add(p,bytes*Number(key)),shape,value);return true;
            },
            has:(target,key)=>index(key)?Number(key)<n:key in target
        });
        return {$type:type,$struct:true,values,source:p.region.key,first:0,length:n};
    }
    function address(x,shape){
        if(!x.values&&!x.length)return ptr.stack(0);
        const p=ptr.array(x.values,shape);
        return ptr.add(p,x.first*width(shape));
    }
    function location(x,i){
        const r=x.values.$range;
        if(!r)return S.ref(x.values,x.first+i,undefined,true);
        return ptr.reference(ptr.add(r.p,(x.first+i)*r.bytes),r.shape);
    }
    function marshal(name,type,self,args,shape,other,zero){
        const [a,z,d]=args;
        if(name==='.ctor'){
            const result=fromPointer(type,a,z,shape);
            if(self?.$ref)S.write(self,result);
            return result;
        }
        if(name==='CreateSpan'||name==='CreateReadOnlySpan')
            return fromPointer(type,ptr.local(a,shape),z,shape);
        if(name==='AsBytes'||name==='Cast'){
            const layout=name==='Cast'?other:'Byte';
            const count=Math.floor(a.length*width(shape)/width(layout));
            return fromPointer(type,address(a,shape),count,layout);
        }
        if(name==='GetPinnableReference'){
            const x=S.get(self);
            if(!x.length)return 0;
            return ptr.mark(location(x,0),shape,true);
        }
        if(name==='GetReference'){
            if(!a.values)return 0;
            return ptr.mark(location(a,0),shape,true);
        }
        if(name==='ConvertExistingDataToNativeArray'){
            if(a?.values)return nativeView(native,address(a,shape),a.length,shape,width(shape),false,z);
            return nativeView(native,a,z,shape,width(shape),false,d);
        }
        if(name==='ConvertExistingDataToNativeSlice')return nativeView(slice,a,d,shape,z);
        if(a.length<width(shape)){
            if(name==='TryWrite')return 0;
            if(name==='TryRead'){S.write(z,zero);return 0}
            invalid('The source or destination is too short','ArgumentOutOfRangeException');
        }
        const p=address(a,'Byte');
        if(name==='Read')return ptr.load(p,shape);
        if(name==='TryRead'){S.write(z,ptr.load(p,shape));return 1}
        if(name==='Write'||name==='TryWrite'){ptr.store(p,shape,S.get(z));return name==='TryWrite'?1:undefined}
        invalid('Unrecognized memory operation '+name,'NotSupportedException');
    }
    return {nativeView,fromPointer,address,location,nativeCall,marshal};
}
