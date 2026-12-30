// The index belongs to a single linked player. A token is only unique
// inside its owning module. No general assembly loader or host paths.
function polyModuleTokens(S,methods,ownerKey){
    const types=S.doc.types,facts=types.$typeFacts||{},rows=types.$members||{};
    const indices=new Map();
    function index(assembly){
        if(indices.has(assembly))return indices.get(assembly);
        const entries=new Map();
        for(const [key,fact] of Object.entries(facts)){
            if(fact.assembly!==assembly||!fact.token)continue;
            // Each construction shares the TypeDef, FieldDef and MethodDef
            // of its definition. Retain all available TypeDef contexts.
            const owner=fact.definition||key;
            let record=entries.get(fact.token);
            if(!record)entries.set(fact.token,record={owner,closed:[]});
            if(owner!==key)record.closed.push(key);
            const row=rows[key];
            for(const f of row?.fields||[])if(f.owner===key)entries.set(f.token,{owner});
            for(const c of row?.ctors||[])if(c.token)entries.set(c.token,{owner,ctor:true});
            for(const m of methods.get(key)||[])if(m.token)entries.set(m.token,{owner});
        }
        indices.set(assembly,entries);
        return entries;
    }
    const fail=(kind,message)=>{throw S.exception(message,'System.'+kind)};
    const unavailable=name=>fail('NotSupportedException','No retained metadata for '+name);
    function typeContext(values,handles){
        if(values==null)return [];
        return values.map(v=>{
            const t=ownerKey(v);
            if(t==null)fail(handles?'ArgumentException':'ArgumentNullException','Missing generic argument');
            return t;
        });
    }
    return function(assembly,name,args,handles){
        if(!assembly)fail('ArgumentNullException','Invalid module handle');
        const info=Object.prototype.hasOwnProperty.call(types.$modules,assembly)?types.$modules[assembly]:null;
        if(!info)unavailable(assembly);
        switch(name){
            case 'get_ScopeName':return info.scope;
            case 'get_MDStreamVersion':return info.stream??unavailable(name);
            case 'get_ModuleVersionId':return S.guids.call('Parse',null,[info.version]);
            case 'get_MetadataToken':return info.token;
        }
        const token=args[0]|0,table=token>>>24;
        const want=name.includes('Type')?2:name.includes('Method')?6:name.includes('Field')?4:0;
        const hit=index(assembly).get(token);
        if(!hit||want&&want!==table){
            if(handles)fail(want===2?'TypeLoadException':'Exception','Could not resolve runtime handle');
            fail((want?want===table:[2,4,6].includes(table))?'ArgumentOutOfRangeException':'ArgumentException',
                'Token does not identify a retained member of this module');
        }
        const context=typeContext(args[1],handles);
        typeContext(args[2],handles);
        if(table===2){
            let owner=hit.owner;
            const form=facts[owner];
            if(context.length&&form?.open){
                const found=hit.closed.find(k=>facts[k].arguments.every((v,i)=>context[i]===v));
                if(!found)unavailable('constructed '+owner);
                owner=found;
            }
            if(handles)return {$type:'System.RuntimeTypeHandle',$struct:true,owner};
            return name==='ResolveMember'?S.boxes.typeObject(owner):owner;
        }
        // Unity Mono returns definition members even in a closed context.
        const owner=hit.owner;
        if(table===4){
            const field=S.call('System.Type','GetFields',owner,[62]).find(f=>f.token===token&&f.owner===owner);
            if(!field)unavailable('field '+token);
            return handles?S.call('System.Reflection.FieldInfo','get_FieldHandle',field,[]):field;
        }
        const candidates=hit.ctor?S.call('System.Type','GetConstructors',owner,[52]):methods.get(owner);
        const method=candidates?.find(m=>m.token===token);
        if(!method)unavailable('method '+token);
        return handles?S.call('System.Reflection.MethodBase','get_MethodHandle',method,[]):method;
    };
}
