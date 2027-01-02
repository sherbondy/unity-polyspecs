// Reflection is over immutable player metadata. Storage keys and method IDs
// are supplied by the build, never by a string from game or network data.
function polyMemberInfo(S){
    const binder=S.defaultBinder??=polyDefaultBinder(S);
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
        const [key,value]=args;
        const name=single?key:undefined;
        if(single&&typeof key!=='string')missing();
        const flags=single?(typeof value==='number'?value:28):key??28;
        let result=null,indices=null;
        if(single){
            if(args.length===6){
                binder.requireDefault(args[2]);
                result=args[3];
                indices=args[4];
            }else if(args.length>=3){
                result=value;indices=args[2];
            }else if(Array.isArray(value))indices=value;
            else if(typeof value==='string')result=value;
            if(args.length>=3&&indices==null)missing();
        }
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
            return name===undefined||((flags&1)?name.toUpperCase()===p.name.toUpperCase():name===p.name);
        });
        if(!single)return array(matches,propertyType);
        return binder.choose(matches,indices,flags,result);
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
            const input=args.length<5?[a,list]:[a,args[value?2:1],args[value?3:2],list,args.at(-1)];
            return S.typeInfo('System.Reflection.MethodBase','Invoke',m,input);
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
            case 'GetValue':return invoke(p.get,args.length===5?args[3]:b,false);
            case 'SetValue':return invoke(p.set,args.length===6?args[4]:c,true);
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
            return field.threadStatic?S.scheduling.thread.fields:S.statics;
        }
        if(instance==null)fail('Reflection.TargetException','A nonstatic field requires a target');
        if(!S.boxes.matches(instance,field.owner)&&!S.matches(instance,field.owner))
            fail('ArgumentException','Incompatible field target');
        return instance.$box?instance.value:instance;
    }
    const zero=shape=>shape[1]!==1?null:S.boxes.fromObject(null,shape);
    // Resolve compiler-issued handles against retained fields only. CLR
    // metadata tokens are scoped by their declaring module and generic owner.
    function resolve(handle,type){
        if(type?.$type==='System.RuntimeTypeHandle')type=type.owner??null;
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
    const attrType='System.Reflection.CustomAttributeData';
    const typedArg='System.Reflection.CustomAttributeTypedArgument',namedArg='System.Reflection.CustomAttributeNamedArgument';
    const signatures=new Map(),constantLists=new WeakMap();
    function frozenList(list,element){
        const source=array(list,element);
        return S.boxes.tag({$readOnly:true,source,$items:source},'System.Collections.ObjectModel.ReadOnlyCollection`1<'+element+'>');
    }
    function typedValue(arg){
        const value=arg.items?frozenList(arg.items.map(typedValue),typedArg):
            arg.type==='System.Type'&&arg.value!=null?S.boxes.typeObject(arg.value):
            arg.value==null?null:S.boxes.toObject(constant(arg.value),arg.shape);
        return {$type:typedArg,$struct:true,argumentType:arg.type,value};
    }
    // Reuse a retained member whenever possible. A data-only read still
    // has a real metadata token without retaining executable game code.
    function declared(owner,entry,kind){
        if(!entry)unavailable(owner);
        const key=owner+'#'+entry.token;
        if(!signatures.has(key)){
            const pool=kind===ctorType?constructors(owner,60):kind===fieldType?
                lookup(owner,undefined,60):propertyList(owner,[60],false);
            const value=pool.find(m=>m.token===entry.token&&m.owner===owner)||
                {...entry,$type:kind,owner,reflected:owner};
            if(kind===ctorType){value.name='.ctor';knownCtors.add(value)}
            else (kind===fieldType?fields:properties).add(value);
            signatures.set(key,value);
        }
        return signatures.get(key);
    }
    function describe(spec){
        return {$type:attrType,spec};
    }
    function description(name,x){
        if(x==null)S.nullCall();
        const spec=x.spec;
        switch(name){
            case 'get_AttributeType':return spec.type;
            case 'get_Constructor':return declared(spec.type,spec.constructor,ctorType);
            case 'get_ConstructorArguments':case 'get_NamedArguments':{
                let lists=constantLists.get(x);
                if(!lists)constantLists.set(x,lists={});
                if(name==='get_ConstructorArguments')
                    return lists.args??=frozenList((spec.arguments||[]).map(typedValue),typedArg);
                return lists.named??=frozenList((spec.named||[]).map(({member,argument})=>({
                    $type:namedArg,$struct:true,typed:typedValue(argument),
                    member:declared(member.owner,member,member.fieldType?fieldType:propertyType)
                })),namedArg);
            }
            case 'get_Value':return x.value;
            case 'get_ArgumentType':return x.argumentType;
            case 'get_TypedValue':return x.typed;
            case 'get_MemberName':return x.member.name;
            case 'get_MemberInfo':return x.member;
            case 'get_IsField':return +(x.member.$type===fieldType);
        }
        unavailable(name);
    }
    function attributes(type,name,obj,args,generic){
        const data=type===attrType||name==='GetCustomAttributesData'||name==='get_CustomAttributes';
        if(type===attrType){obj=S.boxes.typeKey(args[0]);args=[]}
        const extension=type==='System.Attribute'||type==='System.Reflection.CustomAttributeExtensions';
        if(extension){obj=S.boxes.typeKey(args[0]);args=args.slice(1)}
        if(obj==null)missing();
        const typed=generic||typeof args[0]==='string';
        if(!generic&&args.length&&args[0]==null)missing();
        const wanted=generic||(typed?args[0]:null);
        const inherit=args[typed&&!generic?1:0]??extension;
        const results=[],used=new Set();
        let entry=typeof obj==='string'?row(obj):obj,inherited=false;
        if(obj.$type==='System.Reflection.Assembly')entry=S.doc.types.$assemblyAttributes?.[obj.name];
        if(obj.$type==='System.Reflection.Module')entry=S.doc.types.$assemblyAttributes?.[obj.assembly.name]?.module;
        if(data)return frozenList((entry?.custom||[]).map(describe),attrType);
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
    const ctorType='System.Reflection.ConstructorInfo',parameterType='System.Reflection.ParameterInfo';
    const methodType='System.Reflection.MethodInfo',eventType='System.Reflection.EventInfo';
    const ctorCache=new Map(),parameters=new Map(),events=new Map(),knownCtors=new Set(),knownEvents=new Set();
    const reflected=()=>S.typeInfo||(S.typeInfo=polyTypeInfo(S));
    const same=(a,b,flags)=>flags&1?a.toUpperCase()===b.toUpperCase():a===b;
    const hasFlags=(m,flags)=>(m.flags&flags)===m.flags;
    function single(items){
        if(items.length>1)ambiguous();
        return items[0]??null;
    }
    function constructors(owner,flags){
        if(owner==null)S.nullCall();
        if(!ctorCache.has(owner)){
            // Metadata for a retained factory can carry parameter shapes alone.
            // A shape-free default still has an unambiguous empty signature.
            const entries=(row(owner)?.ctors||[]).filter(c=>c.args||c.params?.length===0).map(c=>{
                const t={...c,args:c.args??[],$type:ctorType,owner,reflected:owner,name:'.ctor',flags:(c.public?16:32)|4};
                knownCtors.add(t);return t;
            });
            ctorCache.set(owner,entries);
        }
        return ctorCache.get(owner).filter(c=>hasFlags(c,flags));
    }
    function findConstructor(owner,args){
        const signature=args.length===1?args[0]:args[args.length-2],flags=args.length===1?20:args[0];
        if(signature==null||signature.some(t=>t==null))missing();
        if(args.length>1)binder.requireDefault(args[1]);
        if(args.length===5&&!(args[2]&1))return null;
        return binder.choose(constructors(owner,flags),signature,flags);
    }
    function invokeConstructor(ctor,args){
        if(!knownCtors.has(ctor))fail('Reflection.TargetException','Invalid constructor descriptor');
        if(ctor.platform)fail('PlatformNotSupportedException',ctor.platform);
        if(!Number.isInteger(ctor.id))unavailable(ctor.owner+'.ctor');
        if(args.length!==1)binder.requireDefault(args[1]);
        const values=(args.length===1?args[0]:args[2])??[];
        if(values.length!==ctor.params.length)
            fail('Reflection.TargetParameterCountException','Incorrect number of arguments');
        const inputs=ctor.params.map((shape,i)=>{
            let v;
            try{v=binder.argument(shape[2]===2?null:values[i],shape)}
            catch(error){
                if(error.$type!=='System.InvalidCastException')throw error;
                fail('ArgumentException','Incompatible argument '+i);
            }
            return shape[2]?S.ref([v],0):v;
        });
        const spec=row(ctor.owner);
        try{
            S.initialize(spec.type);
            const object=ctor.factory?S.run(ctor.id,inputs):S.make(spec.type,ctor.id,inputs,-1);
            for(let i=0;i<inputs.length;i++){
                const shape=ctor.params[i];
                if(shape[2])values[i]=S.boxes.toObject(S.get(inputs[i]),shape);
            }
            return spec.zero?S.boxes.toObject(object,spec.zero):S.boxes.tag(object,ctor.owner);
        }catch(error){
            if(!S.catchable(error)||args.length===4&&(args[0]&33554432))throw error;
            throw S.exception('The target constructor threw an exception','System.Reflection.TargetInvocationException',error);
        }
    }
    function parameterList(x,result){
        if(x==null)S.nullCall();
        if(!parameters.has(x)){
            const wrap=p=>({...p,$type:parameterType,member:x});
            parameters.set(x,{args:x.parameters?.map(wrap),ret:x.returnParameter&&wrap(x.returnParameter)});
        }
        const info=parameters.get(x);
        return result?info.ret??unavailable('return parameter'):
            array((info.args??unavailable('method parameters')).slice(),parameterType);
    }
    function parameter(name,x){
        if(x==null)S.nullCall();
        const n=x.attributes;
        switch(name){
            case 'get_Name':return x.name;
            case 'get_Position':return x.position;
            case 'get_ParameterType':return x.type;
            case 'get_Member':return x.member;
            case 'get_MetadataToken':return x.token;
            case 'get_Attributes':return n;
            case 'get_IsIn':return +(!!(n&1));
            case 'get_IsOut':return +(!!(n&2));
            case 'get_IsLcid':return +(!!(n&4));
            case 'get_IsRetval':return +(!!(n&8));
            case 'get_IsOptional':return +(!!(n&16));
            case 'get_HasDefaultValue':return +own(x,'value');
            case 'get_DefaultValue':case 'get_RawDefaultValue':
                if(own(x,'value')){
                    const v=constant(x.value);
                    return v==null||!x.shape?v:S.boxes.toObject(v,x.shape);
                }
                return n&16?(S.missingValue??={$type:'System.Reflection.Missing'}):
                    (S.dbNull??={$type:'System.DBNull'});
        }
        unavailable(name);
    }
    function eventList(owner,flags){
        if(owner==null)S.nullCall();
        if(!events.has(owner)){
            const entries=(row(owner)?.events||[]).map(e=>{
                const t={...e,$type:eventType,reflected:owner};
                knownEvents.add(t);return t;
            });
            events.set(owner,entries);
        }
        return events.get(owner).filter(m=>hasFlags(m,flags)&&
            (m.owner===owner||!(flags&2)&&(!(m.flags&8)||(flags&64))));
    }
    function event(name,x,args){
        const [a,b]=args;
        if(!knownEvents.has(x))fail('Reflection.TargetException','Invalid event descriptor');
        function method(token,all){
            if(!token)return null;
            reflected();
            const value=S.retainedAccessor(x.owner,token)??unavailable(x.name);
            return all||value.flags&16?value:null;
        }
        switch(name){
            case 'get_Attributes':return x.attributes;
            case 'get_IsSpecialName':return +!!(x.attributes&512);
            case 'get_EventHandlerType':return x.handler;
            case 'get_IsMulticast':return +!!x.multicast;
            case 'GetAddMethod':case 'get_AddMethod':return method(x.add,name==='get_AddMethod'||a);
            case 'GetRemoveMethod':case 'get_RemoveMethod':return method(x.remove,name==='get_RemoveMethod'||a);
            case 'GetRaiseMethod':case 'get_RaiseMethod':return method(x.raise,name==='get_RaiseMethod'||a);
            case 'AddEventHandler':case 'RemoveEventHandler':{
                const m=method(name==='AddEventHandler'?x.add:x.remove,false);
                if(!m)fail('InvalidOperationException','Missing public event accessor');
                return reflected()('System.Reflection.MethodBase','Invoke',m,[a,[b]]);
            }
        }
        unavailable(name);
    }
    function methods(owner,flags){
        reflected();
        const result=[],hidden=new Set();
        for(let key=owner;key;key=(flags&2)?null:base(key)){
            for(const m of S.retainedMethods(key)){
                if(!hasFlags(m,flags)||key!==owner&&((m.attributes&7)===1||m.flags&8&&!(flags&64)))continue;
                if(m.dispatch){
                    if(hidden.has(m.dispatch))continue;
                    hidden.add(m.dispatch);
                }
                result.push(m);
            }
        }
        return result;
    }
    function findMethod(owner,args){
        let [name,flags]=args,types=null,arity=null,convention=3;
        if(name==null)missing();
        if(args.length===7||args.length===6&&typeof args[2]==='number'||
            (args.length===3||args.length===4)&&typeof flags==='number'){
            arity=flags;
            if(arity<0)fail('ArgumentException','Invalid generic parameter count');
            args=[name,...args.slice(2)];
            flags=args[1];
        }
        if(args.length<4){
            if(typeof flags!=='number'){
                if(args.length>1&&(types=flags)==null)missing();
                flags=28;
            }
        }else{
            binder.requireDefault(args[2]);
            if(args.length===6)convention=args[3];
            types=args[args.length-2];
            if(types==null)missing();
        }
        const rows=methods(owner,flags).filter(m=>same(m.name,name,flags)&&
            (arity==null||arity===(m.arity??0))&&((m.convention??1)&convention&3));
        return binder.choose(rows,types,flags);
    }
    function getMembers(name,owner,args){
        if(owner==null)S.nullCall();
        const [a,b,c]=args;
        if(name==='GetConstructors')return array(constructors(owner,a??20),ctorType);
        if(name==='GetConstructor')return findConstructor(owner,args);
        if(name==='GetMethod')return findMethod(owner,args);
        if(name==='GetMethods')return array(methods(owner,a??28),methodType);
        if(name==='GetEvents')return array(eventList(owner,a??28),eventType);
        if(name==='GetEvent'){
            if(a==null)missing();
            return single(eventList(owner,b??28).filter(e=>same(e.name,a,b??28)));
        }
        const search=name==='GetMember',flags=(search?c??b:a)??28,mask=search&&args.length===3?b:191;
        if(search&&a==null)missing();
        const prefix=search&&a.endsWith('*')?a.slice(0,-1):null;
        const all=[];
        function append(seq){
            for(const m of seq){
                const key=typeof m==='string'?(row(m)?.name||m.split(/[.+]/).pop()):m.name;
                if(!search||(prefix==null?same(key,a,flags):same(key.slice(0,prefix.length),prefix,flags)))all.push(m);
            }
        }
        if(mask&8)append(methods(owner,flags));
        if(mask&1)append(constructors(owner,flags));
        if(mask&16)append(propertyList(owner,[flags],false));
        if(mask&2)append(eventList(owner,flags));
        if(mask&4)append(lookup(owner,undefined,flags));
        if(mask&128){
            const nested=facts?.[owner]?.nested||row(owner)?.nested||[];
            const dot=search?a.lastIndexOf('.'):-1;
            const key=search?a.slice(dot+1):null;
            for(const m of nested){
                if(!(m.flags&flags))continue;
                const info=facts?.[m.type];
                if(dot>=0&&info?.ns!==a.slice(0,dot))continue;
                const label=info?.name||m.type.split(/[.+]/).pop();
                if(!search||(prefix==null?same(label,key,flags):same(label.slice(0,key.length-1),key.slice(0,-1),flags)))
                    all.push(m.type);
            }
        }
        return array(all,'System.Reflection.MemberInfo');
    }
    function methodFlag(name,x){
        const v=x.attributes,k=v&7;
        switch(name){
            case 'get_Attributes':return v;
            case 'get_IsConstructor':return +((knownCtors.has(x)||!!S.frames?.isConstructor(x))&&x.name!=='.cctor');
            case 'get_CallingConvention':return x.convention??(x.flags&8?1:33);
            case 'get_IsPrivate':return +(k===1);
            case 'get_IsFamilyAndAssembly':return +(k===2);
            case 'get_IsAssembly':return +(k===3);
            case 'get_IsFamily':return +(k===4);
            case 'get_IsFamilyOrAssembly':return +(k===5);
            case 'get_IsFinal':return +!!(v&32);
            case 'get_IsVirtual':return +!!(v&64);
            case 'get_IsHideBySig':return +!!(v&128);
            case 'get_IsAbstract':return +!!(v&1024);
            case 'get_IsSpecialName':return +!!(v&2048);
        }
        unavailable(name);
    }
    function construct(type,second,binderArg,parameters,culture,activation){
        if(type==null)missing();
        if(activation?.length)fail('PlatformNotSupportedException','Remote activation is unavailable');
        const extended=arguments.length>=4;
        if(extended)binder.requireDefault(binderArg);
        const values=(extended?parameters:Array.isArray(second)?second:null)??[];
        let flags=extended?second:!Array.isArray(second)&&second?52:20;
        if(!(flags&255))flags|=20;
        const spec=row(type);
        if(!values.length&&(flags&20)===20){
            if(type==='System.Object')return {$type:'System.Object'};
            if(spec?.zero&&!spec.ctors?.some(c=>c.public&&c.params?.length===0))
                return S.boxes.toObject(spec.scalar?0:zero(spec.zero),spec.zero);
        }
        const eligible=constructors(type,flags).filter(c=>c.params||c.platform);
        const types=values.map(v=>v==null?null:S.boxes.name(v));
        const selected=binder.choose(eligible,types,flags,null,true);
        if(!selected)fail('MissingMethodException','No matching retained constructor for '+type);
        return invokeConstructor(selected,[flags,binderArg,values,culture]);
    }
    return function(type,name,x,args,generic){
        const [a,b]=args;
        if(name==='op_Equality'||name==='op_Inequality')return +((a===b)===(name==='op_Equality'));
        if((type===attrType&&name!=='GetCustomAttributes')||type===typedArg||type===namedArg)
            return description(name,x);
        if(name==='GetCustomAttributesData'||name==='get_CustomAttributes'||name==='GetCustomAttributes'||name==='GetCustomAttribute'||name==='IsDefined')
            return attributes(type,name,x,args,generic);
        if(type==='System.Type'&&['GetConstructor','GetConstructors','GetEvent','GetEvents','GetMembers','GetMethod','GetMethods','GetMember'].includes(name))
            return getMembers(name,x,args);
        if(type===parameterType)return parameter(name,x);
        if(name==='GetParameters'||name==='GetIndexParameters'||name==='get_ReturnParameter')
            return parameterList(x,name==='get_ReturnParameter');
        if(name==='Invoke'&&type===ctorType)return invokeConstructor(x,args);
        if(type===eventType)return event(name,x,args);
        if(type==='System.Reflection.MethodBase'&&name.startsWith('get_'))return methodFlag(name,x);
        if(type==='System.Activator')return construct(...args);
        if(type===propertyType)return property(name,x,args);
        if(name==='GetProperty'||name==='GetProperties')return propertyList(x,args,name==='GetProperty');
        if(name==='GetFields')return lookup(x,undefined,a);
        if(name==='GetField')return lookup(x,a,b);
        if(name==='HasSameMetadataDefinitionAs'){
            if(a==null)missing();
            const metadata=value=>{
                const key=S.boxes.typeKey(value);
                if(typeof key==='string')return row(key);
                const module=row(key.owner)?.module??S.doc.types.$reflection?.[key.owner]?.assembly;
                return {token:key.token,module};
            };
            const left=metadata(x),right=metadata(a);
            return +(left?.module!=null&&left.module===right?.module&&left.token!=null&&left.token===right.token);
        }
        if(name==='get_MetadataToken')return (typeof x==='string'?row(x)??facts?.[x]:x)?.token??unavailable(name);
        if(name==='get_ReflectedType')return typeof x==='string'?row(x)?.owner??facts?.[x]?.owner??null:x.reflected||x.owner;
        if(name==='get_DeclaringType')return typeof x==='string'?row(x)?.owner??S.doc.types.$typeFacts?.[x]?.owner??null:x.owner;
        if(name==='get_MemberType')return typeof x==='string'?((row(x)?.owner??facts?.[x]?.owner)?128:32):(knownCtors.has(x)||S.frames?.isConstructor(x))?1:knownEvents.has(x)?2:fields.has(x)?4:properties.has(x)?16:8;
        return field(name,x,args);
    };
}
