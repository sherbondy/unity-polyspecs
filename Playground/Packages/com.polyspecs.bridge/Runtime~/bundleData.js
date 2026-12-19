// Class 114 stores a MonoScript reference and field data. Resolve the
// reference against the player compiler's allowlist before reading fields.
// Only linked types, members and lifecycle methods can be invoked.
function polyBundleData(M,S,require){
    const archive=S.doc.types.$archives,own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    function identity(script){
        const assembly=script.m_AssemblyName.replace(/\.dll$/i,'');
        return assembly+':'+(script.m_Namespace?script.m_Namespace+'.':'')+script.m_ClassName;
    }
    function typeOf(script,component=false){
        const table=component?archive.components:archive.scripts,name=identity(script);
        return table&&own(table,name)?table[name]:null;
    }
    function matches(actual,expected){
        return expected==='Object'||expected==='System.Object'||expected==='ScriptableObject'||
            actual===expected||S.doc.types.$contracts?.[expected]?.includes(actual)||
            S.doc.types.$bases?.[actual]?.includes(expected);
    }
    function allocate(type,name){
        const host=Object.assign(Object.create(null),{$asset:true,$clone:false,$type:type,name});
        S.invoke(host,'$init');
        return host;
    }
    function hydrate(host,value,resolve,graph,records){
        let budget=1048576;
        const numeric=x=>{require(typeof x==='number','Invalid numeric asset field');return x;};
        const xyz=a=>[numeric(a.x),numeric(a.y),numeric(a.z)];
        function event(shape,raw){
            const calls=raw?.m_PersistentCalls?.m_Calls;
            require(Array.isArray(calls)&&calls.length<=budget,'Invalid bundled UnityEvent');
            budget-=calls.length;
            const typeName=s=>(s||'').split(',')[0].trim().replace(/^UnityEngine\./,'');
            const listeners=calls.map(call=>{
                const name=call.m_MethodName,mode=call.m_Mode,state=call.m_CallState,args=call.m_Arguments;
                require(typeof name==='string'&&mode>=0&&mode<=6&&state>=0&&state<=2,'Invalid persistent listener');
                const entry={persistent:true,name,state};
                const receiver=resolve(call.m_Target);
                if(!name)return {...entry,missing:true};
                let target=receiver?.$type;
                if(!target){
                    const [cls,module]=call.m_TargetAssemblyTypeName.split(',').map(s=>s.trim());
                    const identity=module+':'+cls;
                    target=archive.components?.[identity]||archive.scripts?.[identity];
                }
                let signature=shape[2];
                switch(mode){
                    case 1:signature='';break;
                    case 2:{
                        signature=typeName(args.m_ObjectArgumentAssemblyTypeName)||'Object';
                        entry.constant=resolve(args.m_ObjectArgument);
                        const value=entry.constant;
                        if(value&&signature!=='Object'&&!S.matches(value,signature)&&
                            !(value.$node&&S.component(value.$node,signature)===value))entry.constant=null;
                        break;
                    }
                    case 3:signature='System.Int32';entry.constant=numeric(args.m_IntArgument);break;
                    case 4:signature='System.Single';entry.constant=numeric(args.m_FloatArgument);break;
                    case 5:signature='System.String';entry.constant=args.m_StringArgument;break;
                    case 6:signature='System.Boolean';entry.constant=args.m_BoolArgument?1:0;break;
                }
                const key=name+'('+signature+')';
                const table=archive.listeners?.[target];
                const linked=table&&own(table,key)?table[key]:null;
                if(!receiver&&!linked?.static)return {...entry,missing:true};
                require(linked,'Unlinked bundled UnityEvent listener '+target+'.'+key);
                return Object.assign(entry,linked,{receiver:linked.static?null:receiver});
            });
            return {$type:shape[1],key:'Invoke',signals:{Invoke:listeners}};
        }
        function decode(shape,raw,level){
            require(--budget>=0&&level<64,'Bundled script field limit exceeded');
            if(Array.isArray(shape)){
                const [kind,type]=shape;
                if(kind==='event')return event(shape,raw);
                if(kind==='ref'){
                    require(Array.isArray(raw?.rid)&&raw.rid.length===2,'Missing managed reference ID');
                    const id=raw.rid.join(':');
                    if(id==='4294967294:4294967295')return null;
                    const row=entries.get(id);
                    require(row&&archive.contracts[type]?.[row.$type]===true,'Managed reference does not match '+type);
                    return row;
                }
                if(kind==='object'){
                    const linked=resolve(raw);
                    if(linked!=null){
                        const actual=linked.$type;
                        require(actual===type||type==='Object'||type==='Texture'&&actual==='Texture2D'||
                            linked.$node&&(S.matches(linked,type)||S.component(linked.$node,type)===linked)||
                            linked.$asset&&own(archive.fields,actual)&&matches(actual,type),
                            'Bundled object does not match '+type);
                    }
                    return linked;
                }
                if(kind==='data'){
                    const row=Object.assign(Object.create(null),{$type:type});
                    const schema=S.doc.types.$data?.[type];
                    if(schema?.ctor!=null)S.run(schema.ctor,[row]);
                    fields(row,raw,level);
                    if(schema?.$after!=null)graph.callbacks.push([schema.$after,row]);
                    return row;
                }
                require((kind==='array'||kind==='list')&&(Array.isArray(raw)||raw instanceof Uint8Array)&&
                    raw.length<=budget,'Invalid bundled array');
                const values=Array.from(raw,item=>decode(type,item,level+1));
                return kind==='list'?S.collections.create('List',values,true):values;
            }
            switch(shape){
                case 'String':require(typeof raw==='string','Invalid bundled string');return raw;
                case 'Boolean':require(raw===1||raw===0,'Invalid bundled Boolean');return raw;
                case 'Char':case 'Byte':case 'SByte':case 'UInt16':case 'Int16':
                case 'Int32':case 'UInt32':case 'Single':case 'Double':return numeric(raw);
                case 'Int64':case 'UInt64':
                    require(Array.isArray(raw)&&raw.length===2,'Invalid bundled integer');
                    return S.i64.make(numeric(raw[0]),numeric(raw[1]));
                case 'Vector2':case 'Vector2Int':return M.v2(numeric(raw.x),numeric(raw.y));
                case 'Vector3':case 'Vector3Int':return M.v(...xyz(raw));
                case 'Vector4':case 'Quaternion':return M.q(...xyz(raw),numeric(raw.w));
                case 'LayerMask':return numeric(raw.m_Bits)|0;
                case 'Hash128':{
                    const bytes=new Uint8Array(16);
                    for(let i=0;i<16;i++)bytes[i]=numeric(raw['bytes['+i+']']);
                    return S.hashes.read(bytes);
                }
                case 'Color':return M.color(numeric(raw.r),numeric(raw.g),numeric(raw.b),numeric(raw.a));
                case 'Color32':{
                    const bits=numeric(raw.rgba);
                    return M.color(bits&255,bits>>>8&255,bits>>>16&255,bits>>>24);
                }
                case 'Bounds':return S.values.decode(shape,[...xyz(raw.m_Center),...xyz(raw.m_Extent).map(x=>2*x)]);
                case 'BoundsInt':return S.values.decode(shape,[...xyz(raw.m_Position),...xyz(raw.m_Size)]);
                case 'Rect':case 'RectInt':return S.values.decode(shape,
                    [numeric(raw.x),numeric(raw.y),numeric(raw.width),numeric(raw.height)]);
                case 'AnimationCurve':{
                    // Infinity type in player files differs from the WrapMode enum.
                    const modes=[4,2,8,0];
                    const keys=raw.m_Curve;
                    require(Array.isArray(keys)&&keys.length<=budget&&modes[raw.m_PreInfinity]!=null&&
                        modes[raw.m_PostInfinity]!=null,'Invalid bundled AnimationCurve');
                    budget-=keys.length;
                    return S.curves.decode({$curve:keys.map(k=>[numeric(k.time),numeric(k.value),numeric(k.inSlope),
                        numeric(k.outSlope),numeric(k.weightedMode),numeric(k.inWeight),numeric(k.outWeight)]),
                        pre:modes[raw.m_PreInfinity],post:modes[raw.m_PostInfinity]});
                }
                case 'Gradient':{
                    const n=raw.m_NumColorKeys,a=raw.m_NumAlphaKeys;
                    require(n>=0&&n<=8&&a>=0&&a<=8,'Invalid bundled Gradient');
                    const rgb=Array.from({length:n},(_,i)=>{
                        const key=raw['key'+i];
                        return [numeric(raw['ctime'+i])/65535,numeric(key.r),numeric(key.g),numeric(key.b)];
                    });
                    const alpha=Array.from({length:a},(_,i)=>[numeric(raw['atime'+i])/65535,numeric(raw['key'+i].a)]);
                    return S.curves.decode({$gradient:rgb,alpha,mode:raw.m_Mode,space:raw.m_ColorSpace});
                }
                case 'Matrix4x4':return S.values.decode(shape,Array.from({length:16},(_,i)=>numeric(raw['e'+i%4+Math.floor(i/4)])));
                default:require(false,'Unsupported bundled field type '+shape);
            }
        }
        function fields(out,record,level){
            const schema=archive.fields[out.$type];
            require(schema&&record&&typeof record==='object','Missing bundled fields for '+out.$type);
            for(const [name,type,...aliases] of schema){
                const key=own(record,name)?name:aliases.find(alias=>own(record,alias));
                if(key!==undefined)out[name]=decode(type,record[key],level+1);
            }
        }
        const entries=new Map();
        for(const {id,names} of records||[]){
            const [name,ns,assembly]=names;
            const identity=assembly.replace(/\.dll$/i,'')+':'+(ns?ns+'.':'')+name;
            const type=archive.managed?.[identity],schema=S.doc.types.$data?.[type];
            require(schema,'No compiled managed type for '+identity);
            const row=Object.assign(Object.create(null),{$type:type});
            if(schema.ctor!=null)S.run(schema.ctor,[row]);
            entries.set(id,row);
        }
        for(const {id,fields:raw} of records||[])fields(entries.get(id),raw,0);
        fields(host,value,0);
        if(entries.size)S.trackReferences(host,Array.from(entries.values()));
    }
    function finish(graph){
        for(const [method,row] of graph.callbacks)S.run(method,[row]);
        for(const item of graph.components||[])S.afterFields(item);
        for(const asset of graph.assets)S.afterFields(asset);
        for(const asset of graph.assets){
            if(asset.$dead)continue;
            S.resources?.register(asset);
            S.invoke(asset,'OnEnable');
        }
    }
    return {typeOf,identity,matches,allocate,hydrate,finish};
}
