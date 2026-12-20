// The map owns its entries. Bucket views share their live value fields and
// expose stable slot indices until a structural change invalidates the view.
// Bucket links are read-only to keep the managed key index coherent.
function polyBucketViews(M,S){
    const cache=new WeakMap(),P=S.pointers,B=S.buffers;
    const pair=new DataView(new ArrayBuffer(8));
    function hash(key,kind){
        switch(kind){
            case 'Int64':case 'UInt64':return (key|0)^(key?.$i64?key.hi:Math.floor(key/4294967296));
            case 'Single':return M.floatHash(key);
            case 'Double':
                if(!key)return 0;
                pair.setFloat64(0,key,true);
                return pair.getInt32(0,true)^pair.getInt32(4,true);
            case 'Boolean':case 'Byte':case 'UInt16':case 'UInt32':case 'Int32':return key|0;
            case 'SByte':return key^(key<<8);
            case 'Int16':case 'Char':return (key&65535)|(key<<16);
            case 'Vector2Int':case 'Vector3Int':return S.values.call(kind,'GetHashCode',key,[]);
            case 'Vector2':case 'Vector3':case 'Vector4':case 'Quaternion':
                return M.floatHash(key.x)^(M.floatHash(key.y)<<2)^(key.z==null?0:M.floatHash(key.z)>>2)^
                    (key.w==null?0:M.floatHash(key.w)>>1);
            case 'Color':return M.floatHash(key.r)^(M.floatHash(key.g)<<2)^(M.floatHash(key.b)>>2)^(M.floatHash(key.a)>>1);
            case 'Color32':return key.r|(key.g<<8)|(key.b<<16)|(key.a<<24);
            default:
                if(key?.$fixed)return S.fixedValues.call(key.$type,'GetHashCode',key,[],'');
                return S.numerics.call(kind,'GetHashCode',key,[],'Int32','');
        }
    }
    return function view(x,kind,keyLayout,valueLayout){
        const block=B.check(x),t=block.data;
        if(!t.parallel||t.set)throw S.exception('Expected a parallel hash map');
        const prior=cache.get(block);
        if(prior&&prior.version===block.version)return {...prior.view};
        const capacity=block.capacity,n=capacity?2**Math.ceil(Math.log2(capacity*2)):0;
        if(capacity>1048576)throw S.exception('Excessive bucket capacity','System.OutOfMemoryException');
        const heads=new Int32Array(n).fill(-1),links=new Int32Array(capacity).fill(-1);
        const entries=t.entries.filter(Boolean);
        // Match front insertion per bucket even after a removed slot is reused.
        entries.sort((a,b)=>a.revision-b.revision);
        for(const entry of entries){
            const h=(t.keys?entry.id.code:hash(entry.key,kind))&(n-1);
            links[entry.slot]=heads[h];heads[h]=entry.slot;
        }
        const handle={...x,version:block.version};
        function field(count,shape,read,write=null){
            const p=P.typed({},0,count,shape,read,write,!write);
            p.region.check=writing=>B.check(handle,writing);
            return p;
        }
        function entry(i){
            const value=t.entries[i];
            if(!value)throw S.exception('Unoccupied hash slot','System.IndexOutOfRangeException');
            return value;
        }
        const view={$type:'Unity.Collections.LowLevel.Unsafe.UnsafeParallelHashMapBucketData',$struct:true,
            bucketCapacityMask:n-1,
            buckets:field(n,'Int32',i=>heads[i]),next:field(capacity,'Int32',i=>links[i]),
            keys:field(capacity,keyLayout,i=>entry(i).key),
            values:field(capacity,valueLayout,i=>entry(i).value,(i,v)=>{entry(i).value=M.copy(v)})};
        cache.set(block,{version:block.version,view});
        return {...view};
    };
}
