// Reflection is over retained metadata only. A string from user input
// cannot load a module, evaluate code, or access a JavaScript property.
function polyTypeInfo(S){
    const fail=(message,type='System.InvalidOperationException')=>{throw S.exception(message,type)};
    const meta=S.doc.types.$reflection,aliases=new Map(),assemblies=new Map(),methods=new Map(),callable=new Set();
    for(const [key,record] of Object.entries(meta)){
        aliases.set(record.full,key);aliases.set(key,key);
        if(!assemblies.has(record.assembly))assemblies.set(record.assembly,{$type:'System.Reflection.Assembly',name:record.assembly});
        methods.set(key,record.methods.map(entry=>{
            const token={$type:'System.Reflection.MethodInfo',...entry,owner:key};
            callable.add(token);
            return token;
        }));
    }
    const addresses=new Map();
    S.delegateMethod=fn=>{
        const last=fn.chain?fn.chain[fn.chain.length-1]:fn;
        if(addresses.has(last.id))return addresses.get(last.id);
        const description=S.doc.types.$delegateMethods?.[last.id];
        if(!description)fail('Delegate method was not retained','System.MissingMethodException');
        const entry=methods.get(description.owner)?.find(t=>t.id===last.id)||
            {$type:'System.Reflection.MethodInfo',...description};
        if(entry.params)callable.add(entry);
        addresses.set(last.id,entry);
        return entry;
    };
    S.retainedAccessor=(type,token)=>methods.get(type)?.find(m=>m.token===token);
    const tables=S.doc.types.$assemblyTypes||{};
    const table=name=>Object.prototype.hasOwnProperty.call(tables,name)?tables[name]:null;
    for(const name of Object.keys(tables))if(!assemblies.has(name))
        assemblies.set(name,{$type:'System.Reflection.Assembly',name});
    const own=key=>Object.prototype.hasOwnProperty.call(meta,key)?meta[key]:null;
    function lookup(text,throwOnError,ignoreCase,assembly){
        if(typeof text!=='string')fail('Missing type name','System.ArgumentNullException');
        const [qualified,owner]=text.split(',').map(v=>v.trim());
        const k=ignoreCase?Array.from(aliases.keys()).find(n=>n.toLowerCase()===qualified.toLowerCase()):qualified;
        const found=aliases.get(k);
        if(found&&(!owner||own(found)?.assembly===owner)&&(!assembly||own(found)?.assembly===assembly))return found;
        if(throwOnError)fail('Type was not retained by this build','System.TypeLoadException');
        return null;
    }
    function resolve(owner,name,flags=28,types){
        const matches=(methods.get(owner)||[]).filter(item=>
            (flags&1?item.name.toUpperCase()===name.toUpperCase():item.name===name)&&
            (flags&item.flags)===item.flags&&(!types||types.length===item.args.length&&types.every((t,i)=>t===item.args[i])));
        if(matches.length>1)fail('Ambiguous method name','System.Reflection.AmbiguousMatchException');
        return matches[0]??null;
    }
    const facts=S.doc.types.$typeFacts;
    const descriptor=k=>facts&&Object.prototype.hasOwnProperty.call(facts,k)?facts[k]:S.rectArrays?.info(k);
    function typeQuery(name,x,a,b){
        const f=descriptor(x);
        const list=xs=>S.boxes.tag((xs||[]).slice(),'System.Type[]');
        if(name==='GetTypeCode')return a==null?0:descriptor(a)?.code??1;
        if(name==='GetUnderlyingType'){
            if(a==null)fail('Missing nullable type','System.ArgumentNullException');
            return descriptor(a)?.nullable??null;
        }
        if(x==null)S.nullCall();
        if(!f)fail('Type metadata unavailable for '+x,'System.TypeLoadException');
        switch(name){
            case 'get_AssemblyQualifiedName':return f.qualified;
            case 'get_BaseType':return f.base??null;
            case 'get_UnderlyingSystemType':return x;
            case 'get_Attributes':return f.attributes;
            case 'GetGenericArguments':return list(f.arguments);
            case 'get_GenericTypeArguments':return list(f.open?null:f.arguments);
            case 'GetGenericTypeDefinition':
                if(!f.definition)fail('The type is not generic');
                return f.definition;
            case 'MakeGenericType':{
                if(!f.open)fail('Expected a generic type definition');
                if(a==null||a.includes(null))fail('Missing type arguments','System.ArgumentNullException');
                if(f.arguments.length!==a.length)fail('Incorrect number of type arguments','System.ArgumentException');
                const found=Object.keys(facts).find(k=>facts[k].definition===x&&facts[k].arguments.every((v,i)=>v===a[i]));
                if(!found)fail('The closed generic type must be retained by the build','System.NotSupportedException');
                return found;
            }
            case 'get_GenericParameterPosition':case 'get_GenericParameterAttributes':case 'GetGenericParameterConstraints':
                if(f.position==null)fail('Expected a generic parameter');
                return name==='get_GenericParameterPosition'?f.position:name==='GetGenericParameterConstraints'?list(f.constraints):f.attributes;
            case 'GetArrayRank':
                if(!f.rank)fail('Expected an array','System.ArgumentException');
                return f.rank;
            case 'GetElementType':return f.element??null;
            case 'GetEnumUnderlyingType':
                if(!f.number)fail('Expected an enum','System.ArgumentException');
                return f.number;
            case 'GetInterfaces':return list(f.interfaces);
            case 'GetInterface':{
                if(a==null)fail('Missing interface name','System.ArgumentNullException');
                const norm=n=>b?n?.toUpperCase():n;
                const found=(f.interfaces||[]).filter(k=>norm(descriptor(k)?.[a.includes('.')?'full':'name'])===norm(a));
                if(found.length>1)fail('Ambiguous interface name','System.Reflection.AmbiguousMatchException');
                return found[0]??null;
            }
            case 'IsSubclassOf':{
                if(a==null)fail('Missing base type','System.ArgumentNullException');
                for(let k=f.base;k!=null;k=descriptor(k)?.base)if(k===a)return 1;
                return +(a==='System.Object'&&x!==a);
            }
            case 'IsAssignableFrom':case 'IsInstanceOfType':{
                if(a==null)return 0;
                const other=name==='IsAssignableFrom'?a:S.boxes.name(a);
                return +(x===other||!!descriptor(other)?.assign?.includes(x));
            }
        }
        if(name.startsWith('get_'))return +!!f[name.slice(4)];
        fail('Missing type query '+name);
    }
    // Enum arrays have the underlying numeric storage, with each value
    // boxed as its declared enum when crossing System.Array or object.
    function enumQuery(name,type,args,generic){
        const info=descriptor(type)?.enum;
        const arg=(message='Expected an enum')=>fail(message,'System.ArgumentException');
        const missing=()=>fail('Missing enum argument','System.ArgumentNullException');
        if(type==null)missing();
        if(!info)arg();
        const {signed,width,names,base,code}=info,wide=width===64;
        function narrow(n){
            if(wide)return n;
            const shift=32-width;
            return signed?(n<<shift)>>shift:(n<<shift)>>>shift;
        }
        const raw=n=>n?.$box?n.value:n;
        function number(s){
            const negative=s[0]==='-';
            if(!wide){
                const n=Number(s),r=2**(width-(signed?1:0));
                return n>=(signed?-r:0)&&n<r?n:null;
            }
            const digits=s.replace(/^[+-]?0*/,'')||'0';
            const limit=negative?(signed?'9223372036854775808':'0'):signed?'9223372036854775807':'18446744073709551615';
            if(digits.length>limit.length||digits.length===limit.length&&digits>limit)return null;
            let n=0;
            for(const digit of digits)n=S.i64.op('add',S.i64.op('mul',n,10),Number(digit));
            return negative?S.i64.neg(n):n;
        }
        const decimal=n=>wide?S.i64.string(n,!signed):String(n);
        const values=info.values,lookup=n=>values.indexOf(decimal(n));
        function format(n,style,required){
            if(required&&style==null)missing();
            if(required&&style==='')fail('Empty enum format','System.FormatException');
            switch((style||'G').toUpperCase()){
                case 'G':return S.enumName(type,n);
                case 'D':return decimal(n);
                case 'X':return wide?S.i64.string(n,true,'X16'):
                    (n>>>0).toString(16).padStart(width/4,'0').slice(-width/4).toUpperCase();
                case 'F':{
                    let rest=n;
                    const labels=[];
                    if(!n)return S.enumName(type,n);
                    for(let i=values.length-1;i>=0;i--){
                        const mask=number(values[i]);
                        if(!mask)continue;
                        if(wide){
                            if(S.i64.compare(S.i64.op('and',rest,mask),mask))continue;
                            rest=S.i64.op('xor',rest,mask);
                        }else{
                            if((rest&mask)!==(mask|0))continue;
                            rest=narrow(rest^mask);
                        }
                        labels.push(names[i]);
                        if(!rest)return labels.reverse().join(', ');
                    }
                    return decimal(n);
                }
                default:fail('Unknown enum format','System.FormatException');
            }
        }
        const [a,b,c]=args,n=raw(a);
        function check(obj,strict){
            if(obj==null)missing();
            if(!obj.$box)return;
            if(obj.$type===type||obj.$type===base)return;
            if(strict&&descriptor(obj.$type)?.enum)arg('Enum type mismatch');
            if(!/^System\.(?:S?Byte|U?Int(?:16|32|64))$/.test(obj.$type)&&!descriptor(obj.$type)?.enum)
                arg('Expected a number or enum');
            if(strict)arg('Underlying type mismatch');
        }
        switch(name){
            case 'GetTypeCode':return code;
            case 'GetUnderlyingType':return base;
            case 'GetNames':return S.boxes.tag(names.slice(),'System.String[]');
            case 'GetValues':return S.boxes.tag(values.map(number),type+'[]');
            case 'GetName':{
                check(a,false);
                const k=lookup(narrow(n));
                return k<0?null:info.preferred[k];
            }
            case 'IsDefined':{
                if(typeof a==='string')return +names.includes(a);
                check(a,true);return +(lookup(n)>=0);
            }
            case 'ToObject':check(a,false);return S.boxes.wrap(type,narrow(n));
            case 'ToString':return format(n,typeof b==='string'?b:null,false);
            case 'Format':check(a,true);return format(n,b,true);
            case 'CompareTo':
                if(b==null)return 1;
                if(b.$type!==type)arg('Enum type mismatch');
                return wide?S.i64.compare(n,raw(b),!signed):n===raw(b)?0:n<raw(b)?-1:1;
            case 'Equals':return +(b?.$type===type&&decimal(n)===decimal(raw(b)));
            case 'GetHashCode':return S.boxes.hash(S.boxes.wrap(base,n));
            case 'Parse':case 'TryParse':{
                const test=name==='TryParse';
                const dest=test?args[args.length-1]:null,ignore=args.length>(test?2:1)&&!!b;
                const answer=x=>generic?x:S.boxes.wrap(type,x);
                function invalid(nullInput=false,overflow=false){
                    if(test){S.write(dest,generic?0:null);return 0}
                    if(nullInput)missing();
                    if(overflow)fail('Enum value out of range','System.OverflowException');
                    arg('Requested value was not found');
                }
                if(a==null)return invalid(true);
                const input=a.trim();
                let result=0;
                if(/^[+-]?\d+$/.test(input)){
                    result=number(input);
                    if(result==null)return invalid(false,true);
                }else{
                    for(const token of input.split(',')){
                        S.step();
                        const key=token.trim(),k=ignore?names.findIndex(s=>s.toUpperCase()===key.toUpperCase()):names.indexOf(key);
                        if(k<0)return invalid();
                        const v=number(values[k]);
                        result=wide?S.i64.op('or',result,v):narrow(result|v);
                    }
                }
                if(test){S.write(dest,answer(result));return 1}
                return answer(result);
            }
        }
        fail('Unknown enum query '+name);
    }
    const domain={$type:'System.AppDomain'};
    return function(type,name,x,args,generic){
        if(type==='System.Enum'){
            if(generic)return enumQuery(name,generic,args,true);
            if(x!=null)return enumQuery(name,x.$type,[x,...args],false);
            return enumQuery(name,args[0],args.slice(1),false);
        }
        if(type==='System.Type'){
            if(name==='IsEnumDefined')return enumQuery("IsDefined",x,args,false);
            if(name==='GetEnumName'||name==='GetEnumNames'||name==='GetEnumValues')
                return enumQuery('Get'+name.slice(7),x,args,false);
        }
        const [a,b,c]=args;
        if(type==='Assemblies.CurrentAssemblies'&&name==='GetLoadedAssemblies')
            return S.boxes.tag(Array.from(assemblies.values()),'System.Reflection.Assembly[]');
        if(type==='System.AppDomain'){
            if(name==='get_CurrentDomain')return domain;
            if(name==='GetAssemblies')return S.boxes.tag(Array.from(assemblies.values()),'System.Reflection.Assembly[]');
        }
        if(type==='System.Reflection.Assembly'){
            if(name==='GetName')return {$type:'System.Reflection.AssemblyName',name:x.name};
            if(name==='get_FullName')return table(x.name)?.full||x.name;
            if(name==='GetType')return lookup(a,b,c,x.name);
            if(name==='GetTypes'||name==='GetExportedTypes'){
                const keep=table(x.name)?.types||Object.keys(meta).filter(k=>meta[k].assembly===x.name);
                const list=name==='GetTypes'?keep.slice():keep.filter(k=>own(k)?.visible);
                return S.boxes.tag(list,'System.Type[]');
            }
        }
        if(type==='System.Nullable')return typeQuery(name,x,a,b);
        if(type==='System.Type'){
            const info=own(x)||descriptor(x);
            switch(name){
                case 'GetTypeFromHandle':return a;
                case 'GetType':return lookup(a,b,c);
                case 'GetMethod':return resolve(x,a,typeof b==='number'?b:28,Array.isArray(b)?b:c);
                case 'get_Assembly':return assemblies.get(info?.assembly)??null;
                case 'get_Namespace':return info&&'ns' in info?info.ns:x.slice(0,Math.max(0,x.lastIndexOf('.')))||null;
                case 'get_FullName':return info&&'full'in info?info.full:x;
                case 'get_Name':return info?.name||x.split(/[.+]/).pop();
                case 'op_Equality':return +(a===b);
                case 'op_Inequality':return +(a!==b);
                default:return typeQuery(name,x,a,b);
            }
        }
        if(name==='op_Equality'||name==='op_Inequality')return +(name==='op_Equality'?a===b:a!==b);
        if(name==='get_Name')return typeof x==='string'?own(x)?.name||descriptor(x)?.name||x.split(/[.+]/).pop():x.name;
        if(name==='get_DeclaringType')return x.owner;
        if(name==='get_IsStatic')return +!!(x.flags&8);
        if(name==='get_IsPublic')return +!!(x.flags&16);
        if(name==='get_ReturnType')return x.returns;
        if(name==='Invoke'){
            if(!callable.has(x))fail('Invocation requires a retained MethodInfo');
            const values=b??[];
            if(values.length!==x.args.length)fail('Incorrect number of arguments','System.Reflection.TargetParameterCountException');
            const instance=!(x.flags&8);
            if(instance&&(!a||!S.matches(a,x.owner)))fail('Incompatible method target','System.Reflection.TargetException');
            const inputs=values.slice();
            if(x.params)for(let i=0;i<x.params.length;i++){
                const shape=x.params[i];
                try{inputs[i]=S.boxes.fromObject(shape[2]===2?null:values[i],shape)}
                catch(error){
                    if(error.$type!=='System.InvalidCastException')throw error;
                    fail('Incompatible argument '+i,'System.ArgumentException');
                }
                if(shape[2])inputs[i]=S.ref([inputs[i]],0);
            }
            try{
                // Reflected accessors use the most derived override, including
                // when the PropertyInfo came from a base class declaration.
                let method=x;
                if(instance&&x.dispatch){
                    for(let key=S.boxes.name(a);key&&key!==x.owner;key=descriptor(key)?.base){
                        const member=methods.get(key)?.find(m=>m.dispatch===x.dispatch);
                        if(member){method=member;break}
                    }
                }
                const receiver=a?.$box?S.ref(a,'value'):S.receiver(a);
                const result=S.run(method.id,instance?[receiver,...inputs]:inputs);
                if(!x.params)return result;
                for(let i=0;i<x.params.length;i++){
                    const shape=x.params[i];
                    if(shape[2])values[i]=S.boxes.toObject(S.get(inputs[i]),shape);
                }
                return x.result?S.boxes.toObject(result,x.result):null;
            }
            catch(error){
                if(!S.catchable(error))throw error;
                throw S.exception('The target method threw an exception','System.Reflection.TargetInvocationException',error);
            }
        }
        fail('Unavailable reflection member '+type+'.'+name);
    };
}
