// Load the selected project's offline resource tables once per scene VM.
// Unity's LocalizedString, Smart Formatter, plural rules and fallback walker
// execute from the same managed assemblies as the player.
function polyLocalization(S){
    const cfg=S.doc.localization,ns='Unity.Localization.';
    const obj=(type,fields)=>Object.assign({$type:ns+type},fields);
    const asset=(type,name,fields)=>Object.assign(obj(type,fields),{$asset:true,name});
    const structure=(name,fields)=>Object.assign(obj(name,fields),{$struct:true});
    const id=bits=>S.i64.make(bits[0],bits[1]);
    const number=value=>S.i64.string(value||0);
    const identifier=code=>structure('LocaleIdentifier',{m_Code:code||''});
    const locales=(cfg.locales||[]).map(([m_Code,m_LocaleName,m_FallbackCode,enabled])=>
        obj('Locale',{m_Code,m_LocaleName,m_FallbackCode,m_Enabled:+enabled}));
    const locale=code=>code?locales.find(o=>o.m_Code.toLowerCase()===code.toLowerCase())||null:null;
    const database=obj('ResourceDatabase',{m_ContentVersion:0});
    const settings=cfg.locales?asset('LocalizationSettings','LocalizationSettings',{
        m_AvailableLocales:locales,m_ProjectLocaleCode:cfg.project,m_ResourceDatabase:database,
        m_PreferredLoading:cfg.loading,m_SelectedLocaleCode:cfg.project
    }):null;
    const selected=()=>locale(settings?.m_SelectedLocaleCode)||locale(settings?.m_ProjectLocaleCode);
    let changed,initialized=!cfg.defer,initialization;
    const waiting=new Map();
    // Each ResourceTable and SharedTableData is a serialization host.
    // Allocate all rows before resolving references to selectors or assets.
    const pendingMetadata=[],pendingAssets=[];
    function register(host,data){
        const owners=[host,...host.m_Entries];
        for(const row of owners)row.m_Metadata=obj('MetadataCollection',{m_Items:[]});
        if(data){
            if(!Array.isArray(data.slots)||data.slots.length!==owners.length||
                data.slots.some(row=>!Array.isArray(row)))throw Error('Localization metadata row count mismatch');
            pendingMetadata.push({owners,data});
        }
        return host;
    }
    function hydrate(assign,after,decode){
        // Resolve through the scene's asset registry so a direct reference
        // and any number of localized entries share the same Unity object.
        for(const entry of pendingAssets){
            entry.m_Default=decode(entry.m_Default);
            for(const variant of entry.m_Variants||[])variant.m_Value=decode(variant.m_Value);
        }
        pendingAssets.length=0;
        const holders=[];
        for(const {owners,data} of pendingMetadata){
            const holder={};
            assign(holder,data);
            for(let i=0;i<owners.length;i++)owners[i].m_Metadata.m_Items=holder.slots[i];
            holders.push(holder);
        }
        pendingMetadata.length=0;
        for(const host of holders)after(host);
    }
    const groups=(cfg.shared||[]).map(g=>{
        const ids=new Map(),entries=[];
        for(const [bits,key,flags] of g.keys){
            const n=id(bits);
            const entry=obj('SharedTableData+SharedTableEntry',{m_Id:n,m_Key:key,m_Flags:flags});
            ids.set(number(n),entry);entries.push(entry);
        }
        return register(asset('SharedTableData',g.name,{m_Entries:entries,m_TableCollectionName:g.title,
            m_TableCollectionNameGuid:S.guids.unity(g.guid),ids}),g.metadata);
    });
    const addresses=new Map();
    for(const g of cfg.tables||[]){
        const shared=groups[g.shared],entries=[];
        const table=asset('ResourceTable',g.name,{m_Entries:entries,m_LocaleCode:g.locale,m_SharedData:shared});
        for(const [bits,value,variants,kind] of g.entries){
            const type=kind||(variants?'VariantStringEntry':'StringEntry');
            const n=id(bits),key=number(n),entry=obj(type,{
                m_KeyId:n,m_Table:table,m_SharedEntry:shared.ids.get(key)??null
            });
            if(!kind)entry.m_Value=value;
            else{
                entry.m_Default=value;
                if(kind!=='ResourceAssetEntry')pendingAssets.push(entry);
            }
            if(variants)entry.m_Variants=variants.map(([m_Key,m_Value])=>structure(
                kind?'Variant`1<UnityEngine.Object>':'Variant`1<System.String>',{m_Key,m_Value}));
            entries.push(entry);
        }
        register(table,g.metadata);
        for(const key of g.addresses)addresses.set(key,table);
    }
    // The managed tables build their own live indices on first access.
    for(const group of groups)delete group.ids;
    function localized(rows,decode){
        const instances=rows.map(data=>data.type?S.make(data.type,data.ctor,[]):reference(data));
        rows.forEach((data,i)=>{
            const instance=instances[i];
            if(data.type)S.run(data.set,[instance,decode(data.value)]);
            for(const [name,index] of data.members||[])
                S.run(cfg.add,[instance.m_LocalVariables,instances[index],name]);
        });
        return instances[0];
    }
    function reference(data){
        const text=data.list!=null?S.make(ns+'LocalizedStringList',data.list,[]):
            S.make(data.type??ns+'LocalizedString',data.ctor??cfg.string,[]);
        if(data.list!=null)text.m_Separator=data.separator;
        text.m_TableReference=structure('TableReference',{m_TableCollectionName:data.table,
            m_TableCollectionNameGuid:S.guids.unity(data.guid)});
        text.m_TableEntryReference=structure('TableEntryReference',{m_KeyId:id(data.id),m_Key:data.key});
        text.m_LocaleOverride=identifier(data.locale);
        text.m_EnableFallback=+data.fallback;
        return text;
    }
    function table(ref,language){
        const x=S.get(ref),l=language||selected();
        if(!l||!x)return null;
        let name=x.m_TableCollectionName;
        if(x.m_TableCollectionNameGuid){
            const guid=S.guids.unityText(x.m_TableCollectionNameGuid);
            if(!/^0+$/.test(guid))name=guid;
        }
        return name?addresses.get(name+'_'+l.m_Code)??null:null;
    }
    function ready(){
        if(!settings||initialized)return;
        initialized=true;
        try{if(initialization)S.broadcast(initialization,[])}
        catch(e){S.reportCallback(e,'LocalizationSettings.InitializationCompleted')}
        finally{S.awaits.release(waiting)}
    }
    function request(){
        if(!initialized&&settings)throw S.exception('Await LocalizationSettings.InitializeAsync before resolving a deferred table.','System.InvalidOperationException');
    }
    function resolved(fn,token,typed=true,start=false){
        // Synchronous access cannot block. Asynchronous readers wait
        // for explicit startup and resolve the selected language at use.
        if(!start&&settings&&!initialized)return S.awaits.wait(waiting,typed,token,fn);
        const a=S.awaits.make(typed);
        let error,value;
        try{
            if(token?.owner?.canceled){
                const e=S.exception('The operation was canceled.','System.OperationCanceledException');
                e.token=token;throw e;
            }
            value=fn();
        }catch(e){error=e}
        S.awaits.finish(a,value,error);
        return a;
    }
    function configuration(name,x,[a,b]){
        switch(name){
            case 'get_Instance':return settings;
            case 'get_HasSettings':return +!!settings;
            case 'get_AvailableLocales':return x.m_AvailableLocales;
            case 'get_ProjectLocale':return locale(x.m_ProjectLocaleCode);
            case 'set_ProjectLocale':x.m_ProjectLocaleCode=a?.m_Code;return;
            case 'get_Database':return x.m_ResourceDatabase;
            case 'get_ResourceDatabase':return settings?.m_ResourceDatabase??null;
            case 'get_SelectedLocale':return selected();
            case 'set_SelectedLocale':{
                if(!settings)return;
                const previous=settings.m_SelectedLocaleCode,next=a?.m_Code??null;
                if(previous?.toLowerCase()===next?.toLowerCase())return;
                settings.m_SelectedLocaleCode=next;
                if(previous&&cfg.localeChanged!=null)S.run(cfg.localeChanged,[database,identifier(previous)]);
                if(changed)S.broadcast(changed,[a]);
                return;
            }
            case 'get_IsInitialized':return +initialized;
            case 'get_DeferInitialization':return +!!cfg.defer;
            case 'get_PreferredLoading':return settings?.m_PreferredLoading??0;
            case 'set_PreferredLoading':if(settings)settings.m_PreferredLoading=a;return;
            case 'get_PreferSyncResolve':return +(settings?.m_PreferredLoading===1&&initialized);
            case 'InitializationSettledFor':return +(!settings||initialized);
            case 'EnsureInitializedForUse':return resolved(request,a,false);
            case 'InitializeAsync':return resolved(ready,null,false,true);
            case 'RequestInitialization':return request();
            case 'TryGetDatabaseForResolve':S.write(b,!a&&settings?database:null);return +(!a&&!!settings);
            case 'add_SelectedLocaleChanged':case 'remove_SelectedLocaleChanged':
                changed=S.combine(changed,a,name[0]==='r');return;
            case 'add_InitializationCompleted':case 'remove_InitializationCompleted':
                initialization=S.combine(initialization,a,name[0]==='r');return;
            case 'GetSmartFormatter':return S.run(cfg.default,[]);
        }
        throw Error('Unhandled LocalizationSettings.'+name);
    }
    function call(type,name,target,args,generic){
        const x=S.get(target),[a,b,c,d,e,f,g]=args;
        switch(type.slice(ns.length)){
            case 'LocalizationSettings':return configuration(name,x,args);
            case 'ResourceDatabase':switch(name){
                case 'GetTable':request();return table(a,b);
                case 'GetTableAsync':return resolved(()=>{request();return table(a,b)},c);
                case 'GetEntryAsync':return resolved(()=>{request();return S.run(cfg.entry,[x,a,b,c,e])},d);
                case 'GetLocalizedStringAsync':return resolved(()=>S.run(cfg.format,[x,a,b,c,d,f,g]),e);
            }break;
        }
        throw Error('Unhandled '+type+'.'+name);
    }
    function bindingType(source){
        if(source.$type===ns+'LocalizedString'||source.$type===ns+'LocalizedStringList')return 'System.String';
        return cfg.assetBindings?.[source.$type]?.type;
    }
    function subscribe(source,callback){
        const binding=cfg.assetBindings?.[source.$type]??cfg;
        const handler={$type:binding.handler??ns+'LocalizedString+ChangeHandler',$nativeDelegate:callback};
        S.run(binding.start,[source,handler]);
        return ()=>S.run(binding.stop,[source,handler]);
    }
    return {call,localized,reference,bindingType,subscribe,hydrate};
}
