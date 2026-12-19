// Preserve a processor instance per binding. Parameter names come only from
// the game's managed field table. No JavaScript is evaluated from an action.
function polyInputProcessors(M,S){
    const registry=new Map(),types=S.doc.types?.$processors||{};
    const key=name=>name.toLowerCase();
    const fail=(s,t='System.ArgumentException')=>{throw S.exception(s,t)};
    for(const name of ['Invert','InvertVector2','InvertVector3','Clamp','Normalize','NormalizeVector2',
        'NormalizeVector3','Scale','ScaleVector2','ScaleVector3','StickDeadzone','AxisDeadzone',
        'CompensateDirection','CompensateRotation'])
        registry.set(key(name),{name,type:'InputSystem.Processors.'+name+'Processor',builtin:key(name)});
    function install(type,name){
        if(!type)fail('Provide a processor type.','System.ArgumentNullException');
        const hooks=types[type];
        const builtin=!hooks&&Array.from(registry.values()).find(row=>row.type===type)?.builtin;
        if(!name)name=(hooks?.name||type.split(/[.+]/).pop()).replace(/Processor$/,'');
        if(!name)fail('Provide a processor name.');
        registry.set(key(name),{name,type,builtin,hooks});
    }
    function find(type){
        for(const entry of registry.values())if(entry.type===type)return entry.name;
        fail('Processor '+type+' has not been registered.','System.NotSupportedException');
    }
    function invoke(record,x,value,control){
        return S.run(record.process,[x,M.copy(value),control||null]);
    }
    function call(name,x,args,generic){
        const [a,b]=args;
        switch(name){
            case '.ctor':return;
            case 'ListProcessors':return S.boxes.tag(Array.from(registry.values(),v=>v.name),'System.String[]');
            case 'TryGetProcessor':
                if(!a)fail('Provide a processor name.','System.ArgumentNullException');
                return registry.get(key(a))?.type||null;
            case 'RegisterProcessor':return generic?install(generic,a):install(a,b);
        }
        const hooks=types[x?.$type];
        if(name==='get_cachingPolicy')return hooks?.policy!=null?S.run(hooks.policy,[x]):0;
        if(!hooks)fail('Missing process callback for '+x?.$type,'System.NotSupportedException');
        if(name==='Process')return invoke(hooks,x,a,b);
        if(name==='ProcessAsObject'){
            if(a==null)fail('Provide a processor value.','System.ArgumentNullException');
            if(!a.$box||S.boxes.name(a)!==hooks.value)fail('Expected value type '+hooks.value);
            return S.boxes.wrap(hooks.value,invoke(hooks,x,a.value,b));
        }
        fail('Unsupported processor method '+name,'System.NotSupportedException');
    }
    function configure(p){
        const entry=registry.get(p.name);
        if(!entry)return;
        if(entry.builtin){p.name=entry.builtin;return}
        instance(entry,p);
    }
    function instance(entry,p){
        const h=entry.hooks;
        if(!h)fail('Processor '+entry.name+' has no retained player implementation.','System.NotSupportedException');
        const x=Object.create(null);
        x.$type=entry.type;
        if(h.struct)x.$struct=true;
        if(h.ctor!=null)S.run(h.ctor,[h.struct?S.ref([x],0):x]);
        for(const k of Object.keys(p)){
            if(k==='name'||!Object.prototype.hasOwnProperty.call(h.parameters,k))continue;
            const [field,t]=h.parameters[k],n=p[k];
            switch(t){
                case 'System.Boolean':x[field]=+!!n;break;
                case 'System.Single':x[field]=Math.fround(n);break;
                case 'System.Double':x[field]=n;break;
                case 'System.UInt32':x[field]=n>>>0;break;
                case 'System.UInt16':case 'System.Char':x[field]=n&65535;break;
                case 'System.Int16':x[field]=(n<<16)>>16;break;
                case 'System.Byte':x[field]=n&255;break;
                case 'System.SByte':x[field]=(n<<24)>>24;break;
                default:x[field]=n|0;break;
            }
        }
        p.custom={h,x};
    }
    function apply(entry,value,control){
        const type=typeof value==='number'?'System.Single':
            value?.w!==undefined?'Quaternion':value?.z!==undefined?'Vector3':value?.x!==undefined?'Vector2':value?.$type;
        return type===entry.h.value?invoke(entry.h,entry.x,value,control):value;
    }
    return {call,find,configure,instance,apply,parameters:name=>registry.get(key(name))?.hooks?.parameters};
}
