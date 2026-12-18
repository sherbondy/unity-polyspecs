// PlayerPrefs keys live in a separate typed namespace, including when a
// game chooses a key that looks like a Lens file path or an anchor index.
function polyPreferences(S){
    const prefix='PolySpecs.Prefs.1/',items=prefix+'key/',reset=prefix+'reset';
    const memory=new Map();
    const store=S.adapter.store||{
        has:k=>memory.has(k),getString:k=>memory.get(k),putString:(k,v)=>memory.set(k,v),
        getAllKeys:()=>Array.from(memory.keys()),remove:k=>memory.delete(k)
    };
    const fail=reason=>{throw S.exception(reason,'PlayerPrefsException')};
    function write(k,v){
        try{polyStoreWrite(store,k,v,S.adapter.log)}
        catch{fail('Could not store preference value')}
    }
    // Untyped game keys can still be read until overwritten or deleted.
    // A Lens extension can own an unprefixed key too. Do not sweep raw
    // entries or expose internal files when a game resets its progress.
    function legacy(key){
        return !key.startsWith('PolySpecs.')&&!store.has(reset)&&store.has(key);
    }
    function clear(){
        if(typeof store.getAllKeys!=='function')fail('Cannot enumerate preferences');
        const keys=Array.from(store.getAllKeys()).filter(k=>k.startsWith(items));
        for(const k of keys)store.remove(k);
        if(!store.has(reset))write(reset,'1');
    }
    function text(value){
        const s=value==null?'':String(value),i=s.indexOf('\x00');
        return i<0?s:s.slice(0,i);
    }
    function number(value){return Object.is(value,-0)?'-0':String(value)}
    function get(key,k,name,fallback){
        const tag=name.charAt(3),empty=tag==='S'?text(fallback):fallback===undefined?0:fallback;
        let value;
        if(store.has(k)){
            const raw=store.getString(k);
            if(typeof raw!=='string'||raw[0]!==tag)return empty;
            value=raw.slice(1);
        }else if(legacy(key)){
            value=store.getString(key);
            if(typeof value!=='string')return empty;
        }else return empty;
        if(tag==='S')return value;
        const n=Number(value);
        if(!value.length||(Number.isNaN(n)&&value!=='NaN'))return empty;
        return tag==='I'?((n|0)===n?n:empty):Math.fround(n);
    }
    return function call(name,a,b){
        if(name==='Save')return; // The persistent store receives every successful setter.
        if(name==='DeleteAll'){clear();return}
        const key=text(a),k=items+key;
        switch(name){
            case 'DeleteKey':
                if(legacy(key))write(k,'D');
                else store.remove(k);
                return;
            case 'HasKey':return +(store.has(k)?store.getString(k)!=='D':legacy(key));
            case 'SetInt':return write(k,'I'+(b|0));
            case 'SetFloat':return write(k,'F'+number(Math.fround(b)));
            case 'SetString':return write(k,'S'+text(b));
            case 'GetInt':case 'GetFloat':case 'GetString':return get(key,k,name,b);
        }
        throw Error('PlayerPrefs.'+name);
    };
}
