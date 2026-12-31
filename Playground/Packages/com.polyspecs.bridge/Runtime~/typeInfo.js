// Reflection is over retained metadata only. A string from user input
// cannot load a module, evaluate code, or access a JavaScript property.

// Mono's default binder allows primitive widening in addition to
// assignable reference types. Reuse one ordering for reflected methods,
// indexed properties and constructors. Never widen an ordinary cast.
function polyDefaultBinder(S){
    const instance=Object.freeze({$type:'System.Reflection.Binder'});
    const facts=S.doc.types.$typeFacts;
    const descriptor=t=>Object.prototype.hasOwnProperty.call(facts??{},t)?facts[t]:S.rectArrays?.info(t);
    const fail=(type,msg)=>{throw S.exception(msg,'System.'+type)};
    const conversions={
        SByte:'Int16 Int32 Int64 Single Double',
        Byte:'Char Int16 UInt16 Int32 UInt32 Int64 UInt64 Single Double',
        Int16:'Int32 Int64 Single Double',
        UInt16:'Int32 UInt32 Int64 UInt64 Single Double',
        Char:'UInt16 Int32 UInt32 Int64 UInt64 Single Double',
        Int32:'Int64 Single Double',
        UInt32:'Int64 UInt64 Single Double',
        Int64:'Single Double',UInt64:'Single Double',Single:'Double'
    };
    function widen(from,to,invoke=false){
        if(!from.startsWith('System.')||!to.startsWith('System.'))return false;
        const a=from.slice(7),b=to.slice(7);
        if(invoke&&a==='UInt16'&&b==='Char')return true;
        return Object.prototype.hasOwnProperty.call(conversions,a)&&conversions[a].split(' ').includes(b);
    }
    function requireDefault(binder){
        if(binder!=null&&binder!==instance)fail('NotSupportedException','Expected the default reflection binder');
    }
    function accepts(src,dest){
        return src===dest||dest==='System.Object'&&!src.endsWith('&')||
            !!descriptor(src)?.assign?.includes(dest)||widen(src,dest);
    }
    function argument(value,shape){
        if(value?.$box&&shape[1]&&!shape[2]&&widen(value.$type,shape[0],true)){
            let n=value.value;
            if(value.$type==='System.UInt64'||value.$type==='System.Int64')
                n=S.i64.value(n,value.$type==='System.UInt64');
            return shape[0]==='System.Single'?Math.fround(n):n;
        }
        return S.boxes.fromObject(value,shape);
    }
    // Keep incomparable overloads ambiguous. Summing a few type costs
    // can incorrectly resolve e.g. (object,string) vs (string,object).
    function choose(list,types,flags,result,values=false){
        if(!values&&types?.some(t=>t==null))fail('ArgumentNullException','Missing parameter type');
        const args=c=>c.args??c.index;
        const acceptable=(s,t)=>s==null||s===t||!(flags&65536)&&accepts(s,t);
        const filtered=list.filter(c=>(!types||types.length===args(c).length&&
            types.every((t,i)=>acceptable(t,args(c)[i])))&&(!result||acceptable(result,c.propertyType)));
        if(filtered.length<2)return filtered[0]??null;
        function better(a,b){
            const x=args(a),y=args(b);
            if(x.length!==y.length)return false;
            let advantage=false;
            for(let i=0;i<x.length;i++){
                if(x[i]===y[i])continue;
                if(!types||y[i]===types[i]||!accepts(x[i],y[i]))return false;
                advantage=true;
            }
            if(advantage)return true;
            if(a.propertyType!==b.propertyType&&result)return a.propertyType===result;
            return a.owner!==b.owner&&accepts(a.owner,b.owner);
        }
        const best=filtered.filter(c=>!filtered.some(other=>c!==other&&better(other,c)));
        if(best.length!==1)fail('Reflection.AmbiguousMatchException','Multiple matching members');
        return best[0];
    }
    return {instance,requireDefault,argument,choose};
}

function polyTypeInfo(S){
    const binder=S.defaultBinder??=polyDefaultBinder(S);
    const fail=(message,type='System.InvalidOperationException')=>{throw S.exception(message,type)};
    const meta=S.doc.types.$reflection,aliases=new Map(),assemblies=new Map(),methods=new Map(),callable=new Set();
    const definitions=new Map(),resolved=new Map();
    function tokenFor(entry,owner,open){
        const token={$type:'System.Reflection.MethodInfo',...entry,owner};
        if(entry.definitions)token.definitions=entry.definitions.map(v=>tokenFor(v,owner,token));
        if(open)definitions.set(token,open);
        if(!entry.definitions){
            if(entry.id!=null)resolved.set(entry.id,token);
            callable.add(token);
        }
        return token;
    }
    function specialize(method,types){
        if(!method.definitions)fail('Expected a generic method definition');
        if(types==null||types.some(v=>v==null))fail('Missing method type arguments','System.ArgumentNullException');
        if(types.length!==method.arity)fail('Incorrect number of method type arguments','System.ArgumentException');
        const match=method.definitions.find(m=>m.generic.every((v,i)=>types[i]===v));
        if(!match){
            if(types.some(t=>t==='System.Void'||t.endsWith('&')||t.endsWith('*'))||
                method.rejected?.some(xs=>xs.every((t,i)=>types[i]===t)))
                fail('Type arguments do not satisfy the method constraints','System.ArgumentException');
            fail('The closed generic method must be retained by the build','System.NotSupportedException');
        }
        return match;
    }
    for(const [key,record] of Object.entries(meta)){
        aliases.set(record.full,key);aliases.set(key,key);
        if(!assemblies.has(record.assembly))assemblies.set(record.assembly,{$type:'System.Reflection.Assembly',name:record.assembly});
        methods.set(key,record.methods.map(entry=>tokenFor(entry,key)));
    }
    const addresses=new Map();
    S.delegateMethod=fn=>{
        const last=fn.chain?fn.chain[fn.chain.length-1]:fn;
        if(last.method)return last.method;
        if(addresses.has(last.id))return addresses.get(last.id);
        const description=S.doc.types.$delegateMethods?.[last.id];
        if(!description)fail('Delegate method was not retained','System.MissingMethodException');
        const entry=resolved.get(last.id)||
            {$type:'System.Reflection.MethodInfo',...description};
        if(entry.params)callable.add(entry);
        addresses.set(last.id,entry);
        return entry;
    };
    S.retainedMethods=owner=>methods.get(owner)||[];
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
    const facts=S.doc.types.$typeFacts;
    const descriptor=k=>facts&&Object.prototype.hasOwnProperty.call(facts,k)?facts[k]:S.rectArrays?.info(k);
    // Resolve a retained CLR slot by identity, not name. Reflected calls
    // and open instance delegates can receive a new target on every call.
    // A closed delegate captures the selected method once at binding time.
    function resolveSlot(method,target){
        if(!method.dispatch||target==null)return method;
        for(let key=S.boxes.name(target);key&&key!==method.owner;key=descriptor(key)?.base){
            const entry=methods.get(key)?.find(m=>m.dispatch===method.dispatch);
            if(entry)return definitions.has(method)?specialize(entry,method.generic):entry;
        }
        return method;
    }
    S.resolveSlot=resolveSlot;
    // IL newobj, MethodInfo.CreateDelegate and Delegate.CreateDelegate
    // share the invocation machinery. Bind name-based overloads against
    // metadata, with the return and parameter variance checks Mono applies
    // to reference types. Never add a name to the runtime from user input.
    function bind(mode,token,argv){
        const [requested,target,selector,ignore]=argv;
        const delegate=S.boxes.typeKey(requested);
        const spec=S.doc.types.$bindDelegates?.[delegate];
        const arg=msg=>fail(msg,'System.ArgumentException');
        const missing=()=>fail('Missing delegate argument','System.ArgumentNullException');
        if(requested==null)missing();
        if(!spec)arg('A concrete delegate type is required');
        const byName=mode==='static'||mode==='instance';
        const throwOnError=byName?(argv[4]??true):mode==='open'?(argv[2]??true):mode==='closed'?(argv[3]??true):true;
        const invalid=()=>{if(throwOnError)arg('Method cannot be bound to the requested delegate');return null};
        const same=(dest,src)=>dest===src||dest!=='System.Void'&&src!=='System.Void'&&
            !descriptor(src)?.IsValueType&&!descriptor(dest)?.IsValueType&&!dest?.endsWith('&')&&!src?.endsWith('&')&&
            (dest==='System.Object'||descriptor(src)?.assign?.includes(dest));
        const compatible=(m,expected)=>same(spec.returns,m.returns)&&expected.length===spec.args.length&&
            expected.every((p,i)=>same(p,spec.args[i]));
        if(byName){
            if(target==null||selector==null)missing();
            const direct=mode==='static';
            const text=ignore?selector.toUpperCase():selector;
            const root=direct?S.boxes.typeKey(target):S.boxes.name(target);
            for(let k=root;k;k=descriptor(k)?.base){
                const hit=(methods.get(k)||[]).filter(m=>!!(m.flags&8)===direct&&
                    (ignore?m.name.toUpperCase():m.name)===text&&compatible(m,m.args));
                if(hit.length>1)fail('Ambiguous delegate name','System.Reflection.AmbiguousMatchException');
                if(hit.length){token=hit[0];break}
            }
            if(!token)return invalid();
        }else if(mode!=='method')token=mode==='open'?target:selector;
        if(!token)missing();
        if(!callable.has(token))return invalid();
        const instance=!(token.flags&8);
        const params=instance?[token.owner,...token.args]:token.args;
        const able=mode!=='open'&&mode!=='static'&&(mode!=='method'||argv.length>1);
        const closed=able&&params.length===spec.args.length+1;
        const bound=closed?target:null;
        if(!closed&&able&&target!=null)return invalid();
        if(!compatible(token,closed?params.slice(1):params))return invalid();
        if(closed&&(bound==null?descriptor(params[0])?.IsValueType:
            !S.boxes.matches(bound,params[0])&&!same(params[0],S.boxes.name(bound))))return invalid();
        if(instance&&closed)token=resolveSlot(token,bound);
        return S.boxes.tag({id:token.id,receiver:bound,args:spec.args.length,$type:spec.type,
            bound:closed,openInstance:instance&&!closed,method:token},delegate);
    }
    // CLR signature modifiers have no method bodies. Their metadata is
    // derived lazily so asking about one pointer never materializes every
    // possible pointer and reference combination in the entire build.
    function modifiedType(element,suffix){
        if(element.endsWith('&'))fail('A by-reference type cannot be a type element','System.TypeLoadException');
        const key=element+suffix;
        if(descriptor(key))return key;
        const source=descriptor(element);
        const pointer=suffix==='*',full=source.full==null?null:source.full+suffix;
        const origin=source.IsPointer?descriptor(source.element):source;
        const flags=source[suffix]??origin?.[suffix];
        const entry={...flags,name:(source.name??element.split(/[.+]/).pop())+suffix,full,element,ns:source.ns,
            base:null,assembly:source.assembly,code:1,IsPointer:pointer,IsByRef:!pointer,HasElementType:true};
        if(source.qualified&&full)entry.qualified=full+source.qualified.slice(source.full.length);
        if(!pointer)entry.interfaces=source.interfaces;
        facts[key]=entry;
        return key;
    }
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
            case 'get_DeclaringMethod':
                if(f.position==null)fail('Expected a generic parameter');
                if(!f.declaringMethod)return null;
                return S.retainedAccessor(...f.declaringMethod)??fail('Method definition was not retained','System.MissingMethodException');
            case 'MakePointerType':return modifiedType(x,'*');
            case 'MakeByRefType':return modifiedType(x,'&');
            case 'MakeArrayType':return S.rectArrays.makeType(x,a??1,a==null);
            case 'GetArrayRank':
                if(!f.rank)fail('Expected an array','System.ArgumentException');
                return f.rank;
            case 'GetElementType':return f.element??null;
            case 'GetEnumUnderlyingType':
                if(!f.number)fail('Expected an enum','System.ArgumentException');
                return f.number;
            case 'GetNestedTypes':
                return list((f.nested||[]).filter(row=>row.flags&(a??16)).map(row=>row.type));
            case 'GetNestedType':{
                if(a==null)fail('Missing nested type name','System.ArgumentNullException');
                const flags=b??16;
                // Mono applies IgnoreCase to the simple name only.
                const dot=a.lastIndexOf('.'),key=a.slice(dot+1);
                const found=(f.nested||[]).filter(row=>{
                    if(!(row.flags&flags))return false;
                    const candidate=descriptor(row.type);
                    if(dot>=0&&candidate.ns!==a.slice(0,dot))return false;
                    return flags&1?candidate.name.toUpperCase()===key.toUpperCase():candidate.name===key;
                });
                if(found.length>1)fail('Ambiguous nested type name','System.Reflection.AmbiguousMatchException');
                return found[0]?.type??null;
            }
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
                if(x===other)return 1;
                if(name==='IsAssignableFrom'&&S.doc.types.$modifiers){
                    const suffix=x.slice(-1);
                    if((suffix==='*'||suffix==='&')&&other.endsWith(suffix)){
                        const source=other.slice(0,-1),to=x.slice(0,-1);
                        const s=descriptor(source),t=descriptor(to);
                        const targets=S.doc.types.$modifiers[suffix][s?.number??source];
                        if(targets)return +targets.includes(t?.number??to);
                        return +(suffix==='&'&&!s?.valueElement&&!t?.valueElement&&!!s?.assign?.includes(to));
                    }
                }
                return +!!descriptor(other)?.assign?.includes(x);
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
            case 'GetValues':
                if(descriptor(type).open)fail('Array type can not be an open generic type','System.NotSupportedException');
                return S.boxes.tag(values.map(number),type+'[]');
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
    // AssemblyName describes the identity of a linked player module. It
    // cannot open a file, load assembly bytes or change resolution policy.
    function assemblyName(text,provided=true){
        const item={$type:'System.Reflection.AssemblyName',name:null,version:null,
            culture:null,token:null,architecture:0,flags:0};
        if(!provided)return item;
        if(text==null)fail('Missing assembly name','System.ArgumentNullException');
        if(!text.length)fail('Empty assembly name','System.ArgumentException');
        const invalid=()=>fail('Invalid assembly display name','System.IO.FileLoadException');
        const fields=text.split(',').map(s=>s.trim());
        item.name=fields.shift().replace(/^"([^"]*)"$/,'$1');
        if(!item.name||/[/:\\\0]/.test(item.name))invalid();
        for(const field of fields){
            const j=field.indexOf('='),value=field.slice(j+1).trim();
            if(j<1||!value)invalid();
            switch(field.slice(0,j).trim().toLowerCase()){
                case 'version':{
                    if(!/^\d+(?:\.\d+){1,3}$/.test(value))invalid();
                    const vs=value.split('.').map(s=>Number(s)&65535);
                    while(vs.length<4)vs.push(0);
                    item.version=vs.join('.');
                    break;
                }
                case 'culture':
                    item.culture=value==='neutral'?'':value;
                    if(S.civil)item.culture=S.civil.call('System.Globalization.CultureInfo',
                        'GetCultureInfo',null,[item.culture]).culture.name;
                    break;
                case 'publickeytoken':{
                    if(value!=='null'&&!/^[0-9a-fA-F]{16}$/.test(value))invalid();
                    item.token=S.boxes.tag(value==='null'?[]:value.match(/../g).map(v=>parseInt(v,16)),'System.Byte[]');
                    break;
                }
                case 'processorarchitecture':{
                    const n=['none','msil','x86','ia64','amd64','arm'].indexOf(value.toLowerCase());
                    if(n<=0)invalid();
                    item.architecture=n;break;
                }
                case 'retargetable':
                    if(!/^(?:yes|no)$/i.test(value))invalid();
                    if(value.toLowerCase()==='yes')item.flags|=256;
                    break;
                default:invalid();
            }
        }
        if(item.flags&256&&(item.token==null||item.version==null||item.culture==null))invalid();
        return item;
    }
    function displayName(x){
        if(!x.name)return '';
        let text=x.name;
        if(x.version!=null)text+=', Version='+x.version;
        if(x.culture!=null)text+=', Culture='+(x.culture||'neutral');
        if(x.token!=null)text+=', PublicKeyToken='+(Array.from(x.token,n=>n.toString(16).padStart(2,'0')).join('')||'null');
        if(x.flags&256)text+=', Retargetable=Yes';
        return text;
    }
    function moduleOf(assembly){
        if(!assembly)fail('Assembly was not retained','System.TypeLoadException');
        return assembly.module??={$type:'System.Reflection.Module',assembly,
            name:S.doc.types.$assemblyAttributes?.[assembly.name]?.module?.name??assembly.name+'.dll'};
    }
    // A runtime handle is a value scoped to this linked player. It can
    // identify a retained member, never a native address. Intern the full
    // closed identity, including owner and type arguments, for IntPtr.Value.
    const handleIds=new Map();
    function valueOfHandle(value,kind){
        if(value?.$box)value=value.value;
        if(!value||value.$type!==kind)return null;
        if(!value.owner)return 0;
        const key=JSON.stringify([kind,value.owner,value.token??null,value.generic??null]);
        let id=handleIds.get(key);
        if(id===undefined){
            id=0x40000000+8*handleIds.size;
            if(id>=0x7ffffff8)fail('Too many runtime handles','System.OutOfMemoryException');
            handleIds.set(key,id);
        }
        return id;
    }
    const runtimeType='System.RuntimeTypeHandle',moduleType='System.ModuleHandle';
    const ownerKey=h=>h?.$type===runtimeType?h.owner??null:S.boxes.typeKey(h);
    const handle=($type,owner)=>({$type,$struct:true,owner});
    let resolveToken;
    const moduleCall=(assembly,name,args,handles)=>
        (resolveToken??=polyModuleTokens(S,methods,ownerKey))(assembly,name,args,handles);
    function handles(type,name,x,args){
        if(type===moduleType&&(name==='get_MDStreamVersion'||name.startsWith('Resolve')||name.startsWith('GetRuntime')))
            return moduleCall(x?.owner,name,args,true);
        const [a,b]=args;
        switch(name){
            case 'get_Value':case 'GetHashCode':return valueOfHandle(x,type);
            case 'Equals':{
                const left=valueOfHandle(x,type);
                return +(left!=null&&left===valueOfHandle(a,type));
            }
            case 'op_Equality':case 'op_Inequality':{
                const left=valueOfHandle(a,type),right=valueOfHandle(b,type);
                return +((left!=null&&left===right)===(name==='op_Equality'));
            }
            case 'GetModuleHandle':{
                const owner=ownerKey(x);
                const assembly=own(owner)?.assembly||descriptor(owner)?.assembly;
                if(!assembly)fail('The type has no retained module','System.TypeLoadException');
                return handle(moduleType,assembly);
            }
        }
        fail('Unknown runtime handle operation '+name,'System.NotSupportedException');
    }
    const domain={$type:'System.AppDomain'},domainData=new Map();
    return function(type,name,x,args,generic){
        if(type===runtimeType||type===moduleType||type==='System.RuntimeFieldHandle'||type==='System.RuntimeMethodHandle')
            return handles(type,name,x,args);
        if(name==='GetMethodFromHandle'){
            const [a,b]=args;
            if(!a||a.$type!=='System.RuntimeMethodHandle'||!a.owner||
                (args.length>1?ownerKey(b)!==a.owner:a.owner.includes('`')&&a.owner.includes('<')))
                fail('Invalid method handle or declaring type','System.ArgumentException');
            const row=a.ctor?S.call('System.Type','GetConstructors',a.owner,[52]):methods.get(a.owner);
            const token=row?.find(m=>m.token===a.token)??S.frames?.resolve(a.owner,a.token);
            if(!token)fail('Unknown method handle','System.ArgumentException');
            return a.generic?specialize(token,a.generic):token;
        }
        if(name==='get_MethodHandle'){
            if(!x?.owner||!Number.isInteger(x.token))fail('Method was not retained','System.NotSupportedException');
            return {$type:'System.RuntimeMethodHandle',$struct:true,owner:x.owner,token:x.token,
                ctor:x.$type==='System.Reflection.ConstructorInfo',generic:x.definitions?null:x.generic??null};
        }
        if(name==='CreateDelegate')return bind(generic,x,args);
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
            // The Mono player exposes a single application domain without
            // partial-trust assemblies. This grants no host access.
            if(name==='get_IsFullyTrusted'||name==='get_IsHomogenous')return 1;
            if(name==='GetData'||name==='SetData'){
                if(x==null)S.nullCall();
                if(a==null)fail('Missing data name','System.ArgumentNullException');
                if(name==='GetData')return domainData.get(a)??null;
                domainData.set(a,b);return;
            }
            if(name==='GetAssemblies')return S.boxes.tag(Array.from(assemblies.values()),'System.Reflection.Assembly[]');
        }
        if(type==='System.Xml.Serialization.XmlSerializer'){
            const api=S.doc.types.$xmlCodecs;
            if(name==='CreateSerializer'){
                if(a==null)fail('Missing XML type','System.ArgumentNullException');
                const key=S.boxes.typeKey(a);
                const record=Object.prototype.hasOwnProperty.call(api.records,key)&&api.records[key];
                if(!record)fail('The XML mapping was not retained for '+key,'System.NotSupportedException');
                if(b&&(b.elementName&&b.elementName!==record.element||b.ns&&b.ns!==record.ns))
                    fail('The XML root override differs from the compiled mapping','System.NotSupportedException');
                return {$type:type,record,events:S.zero('System.Xml.Serialization.XmlDeserializationEvents')};
            }
            if(!x)S.nullCall();
            if(name==='CanDeserialize')return S.run(x.record.probe,[x,a]);
            const write=name==='Serialize',codec=x.record[write?'write':'read'];
            if(!codec)fail('The requested XML operation was not retained','System.NotSupportedException');
            const engine=S.make(codec.type,codec.ctor,[],-1);
            try{
                if(write){
                    let ns=c;
                    if(!ns||S.run(api.count,[ns])===0){
                        ns=S.make('System.Xml.Serialization.XmlSerializerNamespaces',api.defaults,[],-1);
                        S.run(api.add,[ns,'xsi','http://www.w3.org/2001/XMLSchema-instance']);
                        S.run(api.add,[ns,'xsd','http://www.w3.org/2001/XMLSchema']);
                    }
                    S.run(codec.init,[engine,a,ns,args[3],args[4],null]);
                    S.run(codec.invoke,[engine,b]);
                    S.run(S.method(api.flush,a),[a]);
                    return;
                }
                if(name==='Deserialize'){
                    S.run(codec.init,[engine,a,c??x.events,b,null]);
                    return S.run(codec.invoke,[engine]);
                }
                fail('Unsupported XML operation','System.NotSupportedException');
            }catch(e){
                if(!S.catchable(e))throw e;
                throw S.exception(write?'There was an error generating the XML document.':'There is an error in the XML document.','System.InvalidOperationException',e);
            }
        }
        if(type==='System.Reflection.AssemblyName'){
            if(name==='.ctor')return assemblyName(a,args.length!==0);
            if(x==null&&name!=='ReferenceMatchesDefinition')S.nullCall();
            switch(name){
                case 'get_Name':return x.name;
                case 'set_Name':x.name=a;return;
                case 'get_FullName':case 'ToString':return displayName(x);
                case 'get_CultureName':return x.culture;
                case 'get_CultureInfo':
                    if(x.culture==null)return null;
                    return x.cultureInfo??=S.civil.call('System.Globalization.CultureInfo','.ctor',null,[x.culture]);
                case 'set_CultureName':
                    x.cultureInfo=a==null?null:S.civil.call('System.Globalization.CultureInfo','.ctor',null,[a]);
                    x.culture=x.cultureInfo?.culture.name??null;return;
                case 'set_CultureInfo':
                    x.cultureInfo=a;x.culture=a?.culture.name??null;return;
                case 'get_ProcessorArchitecture':return x.architecture;
                case 'set_ProcessorArchitecture':x.architecture=a;return;
                case 'get_Flags':return x.flags;
                case 'set_Flags':x.flags=a;return;
                case 'get_Version':
                    if(x.version==null)return null;
                    return x.versionObject??=S.make('System.Version',generic,x.version.split('.').map(Number),-1);
                case 'set_Version':
                    x.versionObject=a;
                    x.version=a==null?null:S.run(generic,[a]);return;
                case 'GetPublicKeyToken':return x.token;
                case 'SetPublicKeyToken':x.token=a;return;
                case 'Clone':return {...x,token:x.token&&S.boxes.tag(x.token.slice(),'System.Byte[]')};
                case 'ReferenceMatchesDefinition':
                    if(a==null||b==null)fail('Missing assembly identity','System.ArgumentNullException');
                    return +(a.name?.toUpperCase()===b.name?.toUpperCase());
            }
        }
        if(type==='System.Reflection.Module'){
            if(name.startsWith('Resolve')||['get_MDStreamVersion','get_ModuleVersionId','get_MetadataToken','get_ScopeName'].includes(name))
                return moduleCall(x.assembly.name,name,args,false);
            if(name==='get_Name')return x.name;
            if(name==='get_ModuleHandle')return handle(moduleType,x.assembly.name);
            if(name==='get_Assembly')return x.assembly;
        }
        if(type==='System.Reflection.Assembly'){
            if(name==='get_ManifestModule')return moduleOf(x);
            if(name==='LoadWithPartialName'){
                if(a==null)fail('Expected an assembly name','System.ArgumentNullException');
                const short=a.split(',')[0].trim().toLowerCase();
                if(!short)fail('Empty assembly name','System.ArgumentException');
                for(const [key,assembly] of assemblies)if(key.toLowerCase()===short)return assembly;
                return null;
            }
            if(name==='GetName')return assemblyName(table(x.name)?.full??x.name);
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
                case 'uninitialized':{
                    if(a==null)fail('Missing target type','System.ArgumentNullException');
                    const fact=descriptor(a);
                    switch(fact?.allocate){
                        case -1:fail('Cannot construct an interface or abstract type','System.ArgumentException');break;
                        case 1:return '';
                        case 2:return S.boxes.tag([],a);
                        case 3:{
                            const value=S.boxes.fromObject(null,fact.shape);
                            return S.boxes.toObject(value,fact.shape);
                        }
                        case 4:
                            return S.boxes.tag(Object.assign(S.allocate(fact.storage),{$type:fact.storage}),a);
                        default:fail('No managed storage for '+a,'System.NotSupportedException');
                    }
                    break;
                }
                case 'GetTypeFromHandle':return ownerKey(a);
                case 'get_TypeHandle':return handle(runtimeType,x);
                case 'GetTypeHandle':
                    if(a==null)fail('An object is required','System.ArgumentNullException');
                    return handle(runtimeType,S.boxes.name(a));
                case 'GetType':return lookup(a,b,c);
                case 'Equals':case 'IsEquivalentTo':return +(x===a);
                case 'get_DefaultBinder':return binder.instance;
                case 'get_Assembly':case 'get_Module':{
                    const id=info?.assembly;
                    if(id&&!assemblies.has(id))assemblies.set(id,{$type:'System.Reflection.Assembly',name:id});
                    const assembly=assemblies.get(id)??null;
                    return name==='get_Module'?moduleOf(assembly):assembly;
                }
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
        if(name==='get_DeclaringType')return typeof x==='string'?own(x)?.owner??descriptor(x)?.owner??null:x.owner;
        if(name==='get_IsStatic')return +!!(x.flags&8);
        if(name==='get_IsPublic')return +!!(x.flags&16);
        if(name==='get_ReturnType')return x.returns;
        if(name==='get_Module'){
            const owner=typeof x==='string'?x:x.owner;
            const id=own(owner)?.assembly||descriptor(owner)?.assembly;
            if(id&&!assemblies.has(id))assemblies.set(id,{$type:'System.Reflection.Assembly',name:id});
            return moduleOf(assemblies.get(id));
        }
        if(name==='get_ContainsGenericParameters')return +!!(x.definitions||x.open||descriptor(x.owner)?.open);
        if(name==='get_IsGenericMethodDefinition')return +!!x.definitions;
        if(name==='get_IsGenericMethod')return +!!x.generic;
        if(name==='GetGenericArguments')return S.boxes.tag((x.generic??[]).slice(),'System.Type[]');
        if(name==='MakeGenericMethod')return specialize(x,a);
        if(name==='GetGenericMethodDefinition'){
            if(!x.generic)fail('Expected a generic method');
            return definitions.get(x)??x;
        }
        if(name==='GetBaseDefinition'){
            if(!x.dispatch)return x;
            const index=x.dispatch.lastIndexOf('#');
            const root=S.retainedAccessor(x.dispatch.slice(0,index),+x.dispatch.slice(index+1));
            if(!root)fail('Base method was not retained','System.MissingMethodException');
            // The Mono player preserves closed arguments on the declaring
            // method. An override refers to the original open declaration.
            return root===(definitions.get(x)??x)?x:root;
        }
        if(name==='Invoke'){
            if(!callable.has(x)&&!x.definitions)fail('Invocation requires a retained MethodInfo');
            if(args.length===5)binder.requireDefault(c);
            const values=(args.length===5?args[3]:b)??[];
            if(values.length!==x.args.length)fail('Incorrect number of arguments','System.Reflection.TargetParameterCountException');
            const instance=!(x.flags&8);
            if(instance&&(!a||!S.matches(a,x.owner)))fail('Incompatible method target','System.Reflection.TargetException');
            if(x.definitions){
                if(x.args.some((t,i)=>t.includes('!!')&&values[i]!=null))
                    fail('Value cannot be assigned to an open parameter','System.ArgumentException');
                fail('Invocation requires a closed generic method');
            }
            if(x.id==null&&!x.delegate&&!x.dispatch)fail('Method body was not retained: '+x.owner+'.'+x.name,'System.NotSupportedException');
            const inputs=values.slice();
            if(x.params)for(let i=0;i<x.params.length;i++){
                const shape=x.params[i];
                try{inputs[i]=binder.argument(shape[2]===2?null:values[i],shape)}
                catch(error){
                    if(error.$type!=='System.InvalidCastException')throw error;
                    fail('Incompatible argument '+i,'System.ArgumentException');
                }
                if(shape[2])inputs[i]=S.ref([inputs[i]],0);
            }
            try{
                // Reflected accessors use the most derived override, including
                // when the PropertyInfo came from a base class declaration.
                const method=instance?resolveSlot(x,a):x;
                const receiver=a?.$box?S.ref(a,'value'):S.receiver(a);
                const result=method.delegate?S.broadcast(receiver,inputs):S.run(method.id,instance?[receiver,...inputs]:inputs);
                if(!x.params)return result;
                for(let i=0;i<x.params.length;i++){
                    const shape=x.params[i];
                    if(shape[2])values[i]=S.boxes.toObject(S.get(inputs[i]),shape);
                }
                return x.result?S.boxes.toObject(result,x.result):null;
            }
            catch(error){
                if(!S.catchable(error)||args.length===5&&(b&33554432))throw error;
                throw S.exception('The target method threw an exception','System.Reflection.TargetInvocationException',error);
            }
        }
        fail('Unavailable reflection member '+type+'.'+name);
    };
}
