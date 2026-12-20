// Reflection is over immutable player metadata. Storage keys and method IDs
// are supplied by the build, never by a string from game or network data.
function polyMemberInfo(S){
    const rows=S.doc.types.$members,facts=S.doc.types.$typeFacts;
    const own=(x,k)=>x!=null&&Object.prototype.hasOwnProperty.call(x,k);
    const row=k=>own(rows,k)?rows[k]:null;
    const base=k=>own(facts,k)?facts[k].base:null;
    const fail=(type,message)=>{throw S.exception(message,'System.'+type)};
    const missing=()=>fail('ArgumentNullException','Missing type, name or member');
    const unavailable=name=>fail('NotSupportedException','No retained player metadata for '+name);
    const ambiguous=()=>fail('Reflection.AmbiguousMatchException','More than one member matches');
    const array=(xs,type)=>S.boxes.tag(xs,type+'[]');
    const fieldType='System.Reflection.FieldInfo';
    const cache=new Map(),fields=new Set();
    function lookup(type,name,flags=28){
        if(type==null)S.nullCall();
        if(name===null)missing();
        if(!cache.has(type)){
            const members=(row(type)?.fields||[]).map(entry=>{
                const f={...entry,$type:fieldType,reflected:type};
                fields.add(f);return f;
            });
            cache.set(type,members);
        }
        const matches=cache.get(type).filter(f=>{
            if((flags&f.flags)!==f.flags)return false;
            if(f.owner!==type&&((flags&2)||(f.flags&8)&&!(flags&64)))return false;
            return name===undefined||((flags&1)?f.name.toUpperCase()===name.toUpperCase():f.name===name);
        });
        if(name===undefined)return array(matches,fieldType);
        if(matches.length>1){
            const own=matches.filter(m=>m.owner===type);
            if(own.length===1)return own[0];
            ambiguous();
        }
        return matches[0]??null;
    }
    const propertyType='System.Reflection.PropertyInfo';
    const properties=new Set(),byType=new Map();
    function propertyList(owner,args,single){
        if(owner==null)S.nullCall();
        const [key,value,signature]=args;
        const name=single?key:undefined;
        if(single&&typeof key!=='string')missing();
        const flags=single?(typeof value==='number'?value:28):key??28;
        const result=single&&typeof value==='string'?value:null;
        const indices=single?(Array.isArray(value)?value:signature):null;
        if(single&&(value===null||signature===null||indices?.some(i=>i==null)))missing();
        if(!byType.has(owner)){
            const list=(row(owner)?.properties||[]).map(entry=>{
                const p={...entry,$type:propertyType,reflected:owner};
                properties.add(p);
                return p;
            });
            byType.set(owner,list);
        }
        const matches=byType.get(owner).filter(p=>{
            if((p.flags&flags)!==p.flags||p.owner!==owner&&((flags&2)||p.flags&8&&!(flags&64)))return false;
            if(result&&result!==p.propertyType)return false;
            if(indices&&(p.index.length!==indices.length||indices.some((x,i)=>p.index[i]!==x)))return false;
            return name===undefined||((flags&1)?name.toUpperCase()===p.name.toUpperCase():name===p.name);
        });
        if(!single)return array(matches,propertyType);
        if(matches.length>1)ambiguous();
        return matches[0]??null;
    }
    function property(name,p,args){
        const [a,b,c]=args;
        if(name==='op_Equality'||name==='op_Inequality')return +((a===b)===(name==='op_Equality'));
        if(p==null)S.nullCall();
        if(!properties.has(p))fail('Reflection.TargetException','Invalid property descriptor');
        function method(slot,privateAccess){
            if(!slot||!slot.public&&!privateAccess)return null;
            if(!S.typeInfo)S.typeInfo=polyTypeInfo(S);
            return S.retainedAccessor(p.owner,slot.token)??unavailable(p.name);
        }
        function invoke(slot,indices,value){
            if(!slot)fail('ArgumentException','Missing property accessor '+p.name);
            const m=method(slot,true);
            const list=indices==null?[]:indices.slice();
            if(value)list.push(b);
            return S.typeInfo('System.Reflection.MethodBase','Invoke',m,[a,list]);
        }
        switch(name){
            case 'get_PropertyType':return p.propertyType;
            case 'get_Attributes':return p.attributes;
            case 'get_IsSpecialName':return +!!(p.attributes&512);
            case 'get_CanRead':return +!!p.get;
            case 'get_CanWrite':return +!!p.set;
            case 'get_GetMethod':return method(p.get,true);
            case 'get_SetMethod':return method(p.set,true);
            case 'GetGetMethod':return method(p.get,a);
            case 'GetSetMethod':return method(p.set,a);
            case 'GetAccessors':return array([method(p.get,a),method(p.set,a)].filter(Boolean),'System.Reflection.MethodInfo');
            case 'GetValue':return invoke(p.get,b,false);
            case 'SetValue':return invoke(p.set,c,true);
        }
        unavailable(name);
    }
    function constant(data){
        if(Array.isArray(data))return data.map(constant);
        if(data?.bits)return S.i64.make(data.bits[0],data.bits[1]);
        if(data?.special)return Number(data.special);
        return data;
    }
    function target(field,instance){
        if(!field.slot)unavailable(field.name);
        if(field.flags&8){
            S.initialize(row(field.owner)?.type||field.owner);
            return S.statics;
        }
        if(instance==null)fail('Reflection.TargetException','A nonstatic field requires a target');
        if(!S.boxes.matches(instance,field.owner)&&!S.matches(instance,field.owner))
            fail('ArgumentException','Incompatible field target');
        return instance.$box?instance.value:instance;
    }
    const zero=shape=>shape[1]!==1?null:S.zero(shape[0]);
    // Resolve compiler-issued handles against retained fields only. CLR
    // metadata tokens are scoped by their declaring module and generic owner.
    function resolve(handle,type){
        if(!handle||handle.$type!=='System.RuntimeFieldHandle'||!handle.owner||
            type!==undefined&&type!==handle.owner||type===undefined&&handle.owner.includes('<')&&handle.owner.includes('`'))
            fail('ArgumentException','Invalid field handle or declaring type');
        const f=lookup(handle.owner,undefined,2|4|8|16|32).find(item=>item.token===handle.token);
        if(!f)fail('ArgumentException','Unknown field handle');
        return f;
    }
    function field(name,f,args){
        if(name==='GetFieldFromHandle')return resolve(...args);
        if(name==='op_Equality'||name==='op_Inequality')return +((args[0]===args[1])===(name==='op_Equality'));
        if(!fields.has(f))fail('Reflection.TargetException','Invalid field descriptor');
        const [a,b]=args,flags=f.attributes,access=flags&7;
        switch(name){
            case 'get_FieldHandle':return {$type:'System.RuntimeFieldHandle',$struct:true,owner:f.owner,token:f.token};
            case 'get_FieldType':return f.fieldType;
            case 'get_Attributes':return flags;
            case 'get_IsPublic':return +(access===6);
            case 'get_IsPrivate':return +(access===1);
            case 'get_IsFamilyAndAssembly':return +(access===2);
            case 'get_IsAssembly':return +(access===3);
            case 'get_IsFamily':return +(access===4);
            case 'get_IsFamilyOrAssembly':return +(access===5);
            case 'get_IsStatic':return +!!(flags&16);
            case 'get_IsInitOnly':return +!!(flags&32);
            case 'get_IsLiteral':return +!!(flags&64);
            case 'get_IsNotSerialized':return +!!(flags&128);
            case 'get_IsSpecialName':return +!!(flags&512);
            case 'get_IsPinvokeImpl':return +!!(flags&8192);
            case 'get_IsSecurityCritical':return +!!(f.security&1);
            case 'get_IsSecuritySafeCritical':return +!!(f.security&2);
            case 'get_IsSecurityTransparent':return +!!(f.security&4);
            case 'GetRawConstantValue':
                if(!own(f,'constant'))fail('InvalidOperationException','Field has no constant');
                return S.boxes.toObject(constant(f.constant),f.constantType?[f.constantType,1]:f.shape);
            case 'GetValue':{
                const v=own(f,'constant')?constant(f.constant):S.field(target(f,a),f.slot,zero(f.shape));
                return S.boxes.toObject(v,f.shape);
            }
            case 'SetValue':{
                if(own(f,'constant'))fail('FieldAccessException','Cannot write a constant');
                if(args.length>2&&(args[2]||args[3]||args[4]))unavailable('custom field binder');
                const owner=target(f,a);
                let v;
                try{v=S.boxes.fromObject(b,f.shape)}
                catch(e){
                    if(e.$type!=='System.InvalidCastException')throw e;
                    fail('ArgumentException','Incompatible value for field '+f.name);
                }
                S.set(owner,f.slot,v);
                return;
            }
        }
        unavailable(name);
    }
    function build(spec){
        if(!Number.isInteger(spec.ctor))unavailable('attribute '+spec.type);
        S.initialize(spec.type);
        const item=S.make(spec.type,spec.ctor,spec.args.map(constant),-1);
        for(const q of spec.init||[]){
            const v=constant(q.value);
            if(own(q,'setter'))S.run(q.setter,[item,v]);
            else S.set(item,q.name,v);
        }
        return item;
    }
    function attributes(type,name,obj,args,generic){
        const extension=type==='System.Attribute'||type==='System.Reflection.CustomAttributeExtensions';
        if(extension){obj=args[0];args=args.slice(1)}
        if(obj==null)missing();
        const typed=generic||typeof args[0]==='string';
        if(!generic&&args.length&&args[0]==null)missing();
        const wanted=generic||(typed?args[0]:null);
        const inherit=args[typed&&!generic?1:0]??extension;
        const results=[],used=new Set();
        let entry=typeof obj==='string'?row(obj):obj,inherited=false;
        while(entry){
            const block=[];
            for(const spec of entry.custom||[]){
                if(wanted&&!spec.parents.includes(wanted))continue;
                if(inherited&&(spec.Inherited===false||!spec.AllowMultiple&&used.has(spec.type)))continue;
                if(name==='IsDefined')return 1;
                block.push(spec.type);
                results.push(build(spec));
            }
            for(const k of block)used.add(k);
            if(!inherit||typeof obj!=='string')break;
            inherited=true;
            obj=base(obj);entry=row(obj);
        }
        if(name==='IsDefined')return 0;
        if(name==='GetCustomAttribute'){
            if(results.length>1)ambiguous();
            return results[0]??null;
        }
        return array(results,wanted||(extension?'System.Attribute':'System.Object'));
    }
    function construct(type,second){
        if(type==null)missing();
        const values=Array.isArray(second)?second:[],nonPublic=!Array.isArray(second)&&!!second;
        const spec=row(type);
        if(!values.length&&type==='System.Object')return {$type:'System.Object'};
        if(!values.length&&spec?.zero)return S.boxes.toObject(spec.scalar?0:zero(spec.zero),spec.zero);
        let best=null,score=-1,tie=false;
        for(const ctor of spec?.ctors||[]){
            if(!ctor.public&&!nonPublic||ctor.params.length!==values.length)continue;
            let rank=0,valid=true;
            const args=[];
            for(let i=0;i<values.length;i++){
                const shape=ctor.params[i],value=values[i];
                try{args.push(S.boxes.fromObject(value,shape))}
                catch(e){
                    if(e.$type!=='System.InvalidCastException')throw e;
                    valid=false;break;
                }
                if(value!=null&&S.boxes.name(value)===shape[0])rank+=2;
                else if(shape[0]!=='System.Object')rank++;
            }
            if(!valid)continue;
            if(rank===score)tie=true;
            if(rank>score){best={ctor,args};score=rank;tie=false}
        }
        if(tie)ambiguous();
        if(!best)fail('MissingMethodException','No matching retained constructor for '+type);
        try{
            S.initialize(spec.type);
            const obj=S.make(spec.type,best.ctor.id,best.args,-1);
            return spec.zero?S.boxes.toObject(obj,spec.zero):S.boxes.tag(obj,type);
        }catch(error){
            if(!S.catchable(error))throw error;
            throw S.exception('The target constructor threw an exception','System.Reflection.TargetInvocationException',error);
        }
    }
    return function(type,name,x,args,generic){
        const [a,b]=args;
        if(type==='System.Activator')return construct(a,b);
        if(type===propertyType)return property(name,x,args);
        if(name==='GetProperty'||name==='GetProperties')return propertyList(x,args,name==='GetProperty');
        if(name==='GetFields')return lookup(x,undefined,a);
        if(name==='GetField')return lookup(x,a,b);
        if(name==='GetCustomAttributes'||name==='GetCustomAttribute'||name==='IsDefined')
            return attributes(type,name,x,args,generic);
        if(name==='get_MetadataToken')return (typeof x==='string'?row(x):x)?.token??unavailable(name);
        if(name==='get_ReflectedType')return typeof x==='string'?row(x)?.owner??null:x.reflected||x.owner;
        if(name==='get_DeclaringType')return typeof x==='string'?row(x)?.owner??null:x.owner;
        if(name==='get_MemberType')return typeof x==='string'?(row(x)?.owner?128:32):fields.has(x)?4:properties.has(x)?16:8;
        return field(name,x,args);
    };
}
