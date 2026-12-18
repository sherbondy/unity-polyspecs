// One store per Lens runtime. A key is the full pair of signed 64-bit
// context hashes. The value type names a view, never a separate allocation.
function polySharedStorage(S){
    const records=new Map(),known=S.doc.types.$shared;
    function hash(type,narrow=false){
        if(type==null)throw S.exception('Null context type','System.NullReferenceException');
        if(!Object.prototype.hasOwnProperty.call(known,type))
            throw S.exception('Type was not retained as a Burst context','System.TypeLoadException');
        const row=known[type];
        return narrow?row[2]:S.i64.make(row[0],row[1]);
    }
    function acquire(layout,alignment,context,sub){
        const size=S.pointers.width(layout),align=alignment||16;
        if(!Number.isSafeInteger(align)||align<=0||align>65536||(align&(align-1)))
            throw S.exception('Invalid shared storage alignment','System.ArgumentException');
        const key=S.i64.string(context,false)+'/'+S.i64.string(sub,false);
        let region=records.get(key);
        if(!region){
            const address=S.pointers.permanent(size);
            region={size,address};
            records.set(key,region);
        }else if(region.size!==size)
            throw S.exception('A shared key already has a different storage size','System.InvalidOperationException');
        return {$type:'Unity.Burst.SharedStatic`1',$struct:true,address:region.address};
    }
    function pointer(storage){return storage?.address||0}
    function data(storage,layout){
        const address=pointer(storage);
        if(!address)throw S.exception('Uninitialized shared storage','System.NullReferenceException');
        return S.pointers.reference(address,layout);
    }
    return {hash,acquire,pointer,data};
}
