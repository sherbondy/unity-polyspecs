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
    const database=obj('ResourceDatabase',{$version:0});
    const settings=cfg.locales?asset('LocalizationSettings','LocalizationSettings',{
        m_AvailableLocales:locales,m_ProjectLocaleCode:cfg.project,m_ResourceDatabase:database,
        m_PreferredLoading:cfg.loading,m_SelectedLocaleCode:cfg.project
    }):null;
    const selected=()=>locale(settings?.m_SelectedLocaleCode)||locale(settings?.m_ProjectLocaleCode);
    let changed,initialized=!cfg.defer,initialization;
    const waiting=new Map();
    const groups=(cfg.shared||[]).map(g=>{
        const names=new Map(),ids=new Map(),entries=[];
        for(const [bits,key,flags,smart] of g.keys){
            const n=id(bits);
            const entry=obj('SharedTableData+SharedTableEntry',{m_Id:n,m_Key:key,m_Flags:flags,smart:+smart});
            names.set(key,entry);ids.set(number(n),entry);entries.push(entry);
        }
        return asset('SharedTableData',g.name,{m_Entries:entries,m_TableCollectionName:g.title,
            m_TableCollectionNameGuid:S.guids.unity(g.guid),names,ids});
    });
    const addresses=new Map();
    for(const g of cfg.tables||[]){
        const shared=groups[g.shared],entries=[],ids=new Map();
        const table=asset('ResourceTable',g.name,{m_Entries:entries,m_LocaleCode:g.locale,m_SharedData:shared,ids});
        for(const [bits,value,variants] of g.entries){
            const n=id(bits),key=number(n),entry=obj(variants?'VariantStringEntry':'StringEntry',{
                m_KeyId:n,m_Value:value,m_Table:table,m_SharedEntry:shared.ids.get(key)??null
            });
            if(variants)entry.m_Variants=variants.map(([m_Key,m_Value])=>structure('Variant`1',{m_Key,m_Value}));
            entries.push(entry);ids.set(key,entry);
        }
        for(const key of g.addresses)addresses.set(key,table);
    }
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
        const text=S.make(ns+'LocalizedString',cfg.string,[]);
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
                if(previous)database.$version++;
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
                case 'get_ContentVersion':return x.$version;
                case 'GetTable':request();return table(a,b);
                case 'GetTableAsync':return resolved(()=>{request();return table(a,b)},c);
                case 'GetEntryAsync':return resolved(()=>{request();return S.run(cfg.entry,[x,a,b,c,e])},d);
                case 'GetLocalizedStringAsync':return resolved(()=>S.run(cfg.format,[x,a,b,c,d,f,g]),e);
                case 'ReleaseAssets':if(a)x.$version++;return;
                case 'ReleaseAllAssets':x.$version++;return;
            }break;
            case 'ResourceTable':switch(name){
                case 'get_Entries':return x.m_Entries;
                case 'get_SharedData':return x.m_SharedData;
                case 'get_TableCollectionName':return x.m_SharedData.m_TableCollectionName;
                case 'get_LocaleIdentifier':return identifier(x.m_LocaleCode);
                case 'get_CultureInfo':{
                    if(!x.m_CultureInfo){
                        const kind='System.Globalization.CultureInfo';
                        try{x.m_CultureInfo=S.civil.call(kind,'GetCultureInfo',null,[x.m_LocaleCode])}
                        catch(e){
                            if(e.$type!=='System.Globalization.CultureNotFoundException')throw e;
                            x.m_CultureInfo=S.civil.call(kind,'get_InvariantCulture',null,[]);
                        }
                    }
                    return x.m_CultureInfo;
                }
                case 'GetEntry':{
                    const key=typeof a==='string'?x.m_SharedData.names.get(a)?.m_Id:a;
                    const value=key?x.ids.get(number(key))??null:null;
                    return generic&&value?S.boxes.test(value,generic):value;
                }
            }break;
            case 'SharedTableData':switch(name){
                case 'get_Entries':return x.m_Entries;
                case 'get_TableCollectionName':return x.m_TableCollectionName;
                case 'get_TableCollectionNameGuid':return x.m_TableCollectionNameGuid;
                case 'GetVariantKey':return null;
                case 'GetId':return x.names.get(a)?.m_Id||0;
                case 'GetKey':return x.ids.get(number(a))?.m_Key??null;
                case 'GetEntry':return (typeof a==='string'?x.names.get(a):x.ids.get(number(a)))??null;
                case 'IsSmart':return x.ids.get(number(a))?.smart||0;
            }break;
            case 'SharedTableData+SharedTableEntry':switch(name){
                case 'get_Id':return x.m_Id;
                case 'get_Key':return x.m_Key;
                case 'get_Flags':return x.m_Flags;
                case 'get_IsSmart':return x.smart;
            }break;
        }
        throw Error('Unhandled '+type+'.'+name);
    }
    function subscribe(text,callback){
        const handler={$type:ns+'LocalizedString+ChangeHandler',$nativeDelegate:callback};
        S.run(cfg.start,[text,handler]);
        return ()=>S.run(cfg.stop,[text,handler]);
    }
    return {call,localized,subscribe};
}
