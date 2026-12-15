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
    const domain={$type:'System.AppDomain'};
    return function(type,name,x,args){
        const [a,b,c]=args;
        if(type==='System.AppDomain'){
            if(name==='get_CurrentDomain')return domain;
            if(name==='GetAssemblies')return Array.from(assemblies.values());
        }
        if(type==='System.Reflection.Assembly'){
            if(name==='GetName')return {$type:'System.Reflection.AssemblyName',name:x.name};
            if(name==='get_FullName')return x.name;
            if(name==='GetType')return lookup(a,b,c,x.name);
            if(name==='GetTypes')return Object.keys(meta).filter(k=>meta[k].assembly===x.name);
        }
        if(type==='System.Type'){
            const info=own(x);
            switch(name){
                case 'GetTypeFromHandle':return a;
                case 'GetType':return lookup(a,b,c);
                case 'GetMethod':return resolve(x,a,typeof b==='number'?b:28,Array.isArray(b)?b:c);
                case 'get_Assembly':return assemblies.get(info?.assembly)??null;
                case 'get_Namespace':return info?info.ns:x.slice(0,Math.max(0,x.lastIndexOf('.')))||null;
                case 'get_FullName':return info?.full||x;
                case 'get_Name':return info?.name||x.split(/[.+]/).pop();
                case 'op_Equality':return +(a===b);
                case 'op_Inequality':return +(a!==b);
            }
        }
        if(name==='op_Equality'||name==='op_Inequality')return +(name==='op_Equality'?a===b:a!==b);
        if(name==='get_Name')return typeof x==='string'?own(x)?.name||x.split(/[.+]/).pop():x.name;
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
                const result=S.run(x.id,instance?[S.receiver(a),...inputs]:inputs);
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
