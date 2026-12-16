// Managed resource sets are data from reachable player assemblies.
// No host system switches, file paths, or object deserializers are used.
function polyManagedResources(S){
    const {owners,catalog}=S.doc.managedResources,switches=new Map();
    const own=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k);
    const fail=(type,text)=>{throw S.exception(text,'System.'+type)};
    const required=x=>x??fail('ArgumentNullException','A name is required');
    function context(op,key,v){
        if(op==='get_BaseDirectory')return '/data/';
        if(op==='get_TargetFrameworkName')return null;
        required(key);
        if(op==='GetData')return key==='APP_CONTEXT_BASE_DIRECTORY'?'/data/':null;
        if(key==='')fail('ArgumentException','The switch name cannot be empty');
        if(op==='SetSwitch')switches.set(key,!!v);
        else {S.write(v,+(switches.get(key)??false));return switches.has(key)}
    }
    function manager(a,b){
        required(a);
        const pair=own(owners,a)?owners[a]:null;
        const info=own(S.doc.types?.$reflection,a)?S.doc.types.$reflection[a]:null;
        const assembly=b?.name??pair?.[0]??info?.assembly,name=b?a:(pair?.[1]??info?.full??a);
        return {$type:'System.Resources.ResourceManager',base:name,root:assembly+'/'+name,ignore:false,cache:new Map()};
    }
    function* paths(root,culture,parents=true){
        let code=culture?.culture?.name??S.civil?.call('System.Globalization.CultureInfo','get_CurrentUICulture',null,[])?.culture?.name;
        while(code){
            yield root+'.'+code;
            if(!parents)return;
            const sep=code.lastIndexOf('-');code=sep<0?'':code.substring(0,sep);
        }
        yield root;
    }
    function table(m,k,create){
        if(m.cache.has(k))return m.cache.get(k);
        if(!create||!own(catalog,k))return null;
        const set={$type:'System.Resources.ResourceSet',rows:catalog[k],objects:new Map()};
        m.cache.set(k,set);
        return set;
    }
    function get(set,key,ignore,str){
        if(!set.rows)fail('ObjectDisposedException','This resource set has been closed');
        if(!own(set.rows,key)){
            if(!ignore)return null;
            key=Object.keys(set.rows).find(k=>k.toUpperCase()===key.toUpperCase());
            if(key===undefined)return null;
        }
        const row=set.rows[key];
        if(row==null||typeof row==='string')return row;
        if(str)fail('InvalidOperationException','Resource '+key+' is not a string');
        if(set.objects.has(key))return set.objects.get(key);
        const [type,v,hi]=row;
        if(type==='Unsupported')fail('NotSupportedException','Cannot deserialize resource of type '+v);
        const value=type==='ByteArray'?S.boxes.tag(Array.from(S.adapter.bytes(v)),'System.Byte[]'):
            S.boxes.wrap('System.'+type,hi!==undefined?S.i64.make(v,hi):+v);
        set.objects.set(key,value);
        return value;
    }
    return function(kind,op,x,[a,b,c]){
        if(kind==='AppContext')return context(op,a,b);
        if(op==='.ctor')return manager(a,b);
        if(!x)S.nullCall();
        if(kind==='ResourceSet'){
            if(op==='Dispose'||op==='Close'){x.rows=null;x.objects.clear();return}
            return get(x,required(a),b,op==='GetString');
        }
        if(op==='get_BaseName')return x.base;
        if(op==='get_IgnoreCase')return x.ignore;
        if(op==='set_IgnoreCase'){x.ignore=!!a;return}
        if(op==='ReleaseAllResources'){
            for(const set of x.cache.values()){set.rows=null;set.objects.clear()}
            x.cache.clear();return;
        }
        const sets=op==='GetResourceSet';
        required(a);
        for(const k of paths(x.root,sets?a:b,sets?c:true)){
            const set=table(x,k,!sets||b);
            if(set){
                if(sets)return set;
                const v=get(set,a,x.ignore,op==='GetString');
                if(v!=null)return v;
            }else if(k===x.root&&(!sets||b))
                fail('Resources.MissingManifestResourceException','Missing embedded resource '+x.base+'.resources');
        }
        return null;
    };
}
