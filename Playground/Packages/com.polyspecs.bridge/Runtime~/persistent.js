// Lens stores accept an overflowing write but stop persisting the whole
// dictionary. Check both the callback and the stored bytes, and roll the
// key back before returning control to game code. This is synchronous.
function polyStoreWrite(store,key,value,log){
    const present=store.has(key);
    const previous=present?store.getString(key):null;
    const quota=typeof store.getMaxSizeInBytes==='function'&&typeof store.getSizeInBytes==='function';
    const handler=quota?store.onStoreFull:null;
    let full=false;
    try{
        if(quota)store.onStoreFull=()=>{full=true};
        store.putString(key,value);
        if(full||!store.has(key)||store.getString(key)!==value||
            quota&&store.getSizeInBytes()>store.getMaxSizeInBytes())throw Error('storage quota exceeded');
    }catch(e){
        if(!present)store.remove(key);
        else if(!store.has(key)||store.getString(key)!==previous)store.putString(key,previous);
        throw e;
    }finally{
        // Lens Studio can return null here but rejects assigning it back.
        if(quota)store.onStoreFull=typeof handler==='function'?handler:()=>log?.('Persistent storage quota reached');
    }
}
