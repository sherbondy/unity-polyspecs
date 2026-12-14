// Runtime UI Toolkit data binding. Property paths resolve through the
// compiler's per-type member tables and the supported control properties.
function polyPanelData(M,S){
    const api='UIElements.',properties='Unity.Properties.';
    const sources=S.doc.types?.$sources||Object.create(null);
    const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
    const fail=message=>{throw S.exception('UI Toolkit data binding: '+message)};
    const bindings=new Set(),groups=new Map(),globalConverters=new Map();
    const missing=Symbol('missing'),unset=Symbol('unset');
    const prop=properties+'PropertyPath',bind=api+'BindingId';
    const uiTypes=new Set(['BindingId','Binding','DataBinding','DataSourceContext','BindingInfo','BindingResult',
        'ConverterGroup','ConverterGroups','BindablePropertyChangedEventArgs','INotifyBindablePropertyChanged','IDataSourceViewHashProvider']);
    function handles(type,name){
        if(type.startsWith(properties))return true;
        if(!type.startsWith(api))return false;
        if(type==='UIElements.VisualElement')return name.includes('Binding')||name.includes('dataSource')||name.includes('DataSource');
        if(type==='UIElements.CallbackEventHandler')return name==='NotifyPropertyChanged';
        return uiTypes.has(type.slice(api.length));
    }
    const part=(kind,value)=>({$type:properties+'PropertyPathPart',kind,value});
    const partName=p=>!p.kind?p.value:'['+(p.kind===2?JSON.stringify(p.value):p.value)+']';
    const partsPath=parts=>parts.map((p,i)=>(!p.kind&&i?'.':'')+partName(p)).join('');
    function path(value='',type=prop){
        if(value?.parts)return {$type:type,path:value.path,parts:value.parts};
        const parts=[];
        if(Array.isArray(value))return {$type:type,path:partsPath(value),parts:value};
        const text=value==null?'':String(value);
        const pattern=/([^.[\]]+)|\[(?:(\d+)|"((?:[^"\\]|\\.)*)")\]/g;
        let m,last=0;
        while((m=pattern.exec(text))){
            if(m.index!==last&&!(m.index===last+1&&last>0&&text[last]==='.'&&m[1]))fail('bad path '+text);
            if(m[1])parts.push(part(0,m[1]));
            else if(m[2])parts.push(part(1,+m[2]));
            else parts.push(part(2,JSON.parse('"'+m[3]+'"')));
            last=pattern.lastIndex;
        }
        if(last!==text.length)fail('bad path '+text);
        return {$type:type,path:partsPath(parts),parts};
    }
    const key=id=>typeof id==='string'?id:S.get(id)?.path||'';
    function pathCall(type,name,x,args,generic,param,set){
        const [a,b,c]=args.map(S.get),k=name.slice(4);
        if(type===properties+'PropertyPathPart'){
            if(name==='.ctor')return set(part(param==='System.String'?0:param==='System.Int32'?1:2,a));
            if(name==='ToString')return partName(x);
            if(name==='Equals')return +(x.kind===a?.kind&&x.value===a.value);
            if(k==='Kind')return x.kind;
            if(k.startsWith('Is'))return +(x.kind===['IsName','IsIndex','IsKey'].indexOf(k));
            if(x.kind!==['Name','Index','Key'].indexOf(k))fail('wrong property path segment kind');
            return x.value;
        }
        if(name==='.ctor')return set(path(a,type));
        if(name==='op_Implicit')return generic==='System.String'?key(a):path(a,generic||type);
        if(name==='ToString')return key(x);
        if(name==='Equals')return +(a?.$type===x.$type&&key(a)===key(x));
        if(name.startsWith('op_'))return +((key(a)===key(b))===(name==='op_Equality'));
        if(k==='Length')return x.parts.length;
        if(k==='IsEmpty')return +!x.parts.length;
        if(k==='Item')return S.at(x.parts,a);
        if(name==='Pop')return path(a.parts.slice(0,-1));
        if(name==='SubPath'){
            if(b<0||b>a.parts.length||c<0||b+c>a.parts.length)fail('subpath outside bounds');
            return path(a.parts.slice(b,c===undefined?undefined:b+c));
        }
        if(name==='Combine')return path(a.parts.concat(path(b).parts));
        const append=name.startsWith('Append'),v=append?b:a;
        const mode=name.slice(append?6:4);
        return path((append?a.parts:[]).concat(mode==='Part'?v:part(['Name','Index','Key'].indexOf(mode),v)));
    }
    const str='System.String',bool='System.Boolean',int='System.Int32',float='System.Single';
    const valueType=v=>v?.$type||(typeof v==='string'?str:typeof v==='boolean'?bool:
        typeof v==='number'?Number.isInteger(v)?int:float:typeof v?.r==='number'?'Color':'System.Object');
    const fieldTypes={itemsSource:'System.Collections.IList',text:str,label:str,tooltip:str,title:str,name:str,visible:bool,enabledSelf:bool,
        index:int,highValue:float,lowValue:float,opacity:float,width:float,height:float,left:float,top:float,
        backgroundColor:'Color',color:'Color'};
    const refType=type=>type==='System.Collections.IList'||type===str||type==='System.Object'||type?.endsWith('[]');
    const table=o=>o?.$type&&own(sources,o.$type)?sources[o.$type]:null;
    function zero(type){
        if(type==='Color')return M.color(0,0,0,0);
        return type&&type.startsWith('System.')&&!refType(type)?0:null;
    }
    function leaf(o,p){
        if(o==null||o.$dead)return null;
        const k=p.value;
        if(p.kind===1){
            if(!Array.isArray(o)||k<0||k>=o.length)return null;
            return {type:valueType(o[k]),get:()=>o[k],set:v=>S.put(o,k,v)};
        }
        if(p.kind===2){
            if(!(o.map instanceof Map)||o.isSet||!S.collections)return null;
            const d='System.Collections.Generic.Dictionary`2',entry=o.map.get(S.collections.key(k));
            return !entry?null:{type:valueType(entry.Value),get:()=>entry.Value,set:v=>S.collections.call(d,'set_Item',o,[k,v])};
        }
        const members=table(o)?.members;
        if(members&&own(members,k)){
            const m=members[k],slot={type:m.type};
            if(m.field){
                slot.get=()=>own(o,k)?o[k]:zero(m.type);
                if(!m.readOnly)slot.set=v=>S.set(o,k,v);
            }else{
                if(m.get!=null)slot.get=()=>S.run(m.get,[o]);
                if(m.set!=null)slot.set=v=>S.run(m.set,[o,v]);
            }
            return slot;
        }
        if(o.children&&o.style?.$owner===o){
            if(k==='style')return {type:api+'IStyle',get:()=>o.style};
            const type=k==='value'?({Toggle:bool,SliderInt:int,Slider:float,DropdownField:str,TextField:str,
                IntegerField:int,FloatField:float,LongField:'System.Int64',DoubleField:'System.Double',UnsignedIntegerField:'System.UInt32',UnsignedLongField:'System.UInt64',ProgressBar:float})[o.kind]:own(fieldTypes,k)?fieldTypes[k]:null;
            if(!type)return null;
            return {type,get:()=>S.toolkit.call(api+o.kind,'get_'+k,o,[]),set:v=>S.toolkit.call(api+o.kind,'set_'+k,o,[v])};
        }
        if(o.$owner?.style===o&&own(fieldTypes,k)){
            return {type:fieldTypes[k],get:()=>S.toolkit.call(api+'IResolvedStyle','get_'+k,o,[]),
                set:v=>S.toolkit.call(api+'IStyle','set_'+k,o,[v])};
        }
        if((Array.isArray(o)||typeof o==='string')&&(k==='Count'||k==='Length'))return {type:int,get:()=>o.length};
        if((o.x!==undefined||o.r!==undefined)&&own(o,k)&&['x','y','z','w','r','g','b','a','width','height'].includes(k))
            return {type:float,get:()=>o[k],set:v=>o[k]=v};
        return null;
    }
    function resolve(root,route){
        if(!route.parts.length)return {type:valueType(root),get:()=>root};
        // Write changed nested value types back through property setters.
        const parents=[];
        let o=root;
        for(let i=0;i<route.parts.length;i++){
            const slot=leaf(o,route.parts[i]);
            if(!slot)return null;
            if(i===route.parts.length-1){
                if(parents.length&&slot.set){
                    const put=slot.set;
                    if(parents.some(p=>!p[0].set))slot.set=null;
                    else slot.set=v=>{put(v);for(let j=parents.length-1;j>=0;j--)parents[j][0].set(parents[j][1])};
                }
                return slot;
            }
            if(!slot.get)return null;
            o=slot.get();
            if(o?.$struct||['Vector2','Vector3','Vector4','Color','Rect'].includes(slot.type)){
                o=M.copy(o);parents.push([slot,o]);
            }else parents.length=0;
        }
        return null;
    }
    const newGroup=(id='',displayName=null,description=null)=>({$type:api+'ConverterGroup',id,displayName,description,map:new Map()});
    const signature=(a,b)=>a+'|'+b;
    function convert(value,source,dest,group){
        const sig=signature(source,dest);
        const converter=group?.map.get(sig)||globalConverters.get(sig);
        if(converter)return S.broadcast(converter,[S.ref([M.copy(value)],0)]);
        if(dest===source||dest==='System.Object'||dest==='System.Collections.IList'&&Array.isArray(value))return M.copy(value);
        if(value==null)return refType(dest)?null:missing;
        if(dest===str)return source===bool?value?'True':'False':
            source==='System.Int64'&&S.i64?S.i64.string(value):String(value);
        if(dest===bool){
            if(typeof value==='number')return +!!value;
            if(typeof value==='string'&&/^(true|false)$/i.test(value))return +(value.toLowerCase()==='true');
            return missing;
        }
        if(/^System\.(Single|Double|S?Byte|U?Int(16|32|64))$/.test(dest)){
            if(typeof value==='string'&&!value.trim())return missing;
            const n=Number(value);
            if(!Number.isFinite(n))return missing;
            if(dest===float)return Math.fround(n);
            if(dest==='System.Double')return n;
            if(typeof value==='string'&&!Number.isInteger(n))return missing;
            return Math.trunc(n);
        }
        return missing;
    }
    function property(name,args,generic){
        const [root,route,value,code]=args,slot=resolve(S.get(root),path(S.get(route)));
        const type=generic.split('|')[1],read=name.includes('Get'),optional=name.startsWith('Try');
        const src=read?slot?.type:type,dst=read?type:slot?.type;
        const raw=read?slot?.get?slot.get():missing:value;
        const converted=!slot||raw===missing?missing:convert(raw,src,dst);
        const error=S.get(root)==null?1:!slot?4:read&&!slot.get||!read&&!slot.set?6:converted===missing?5:0;
        if(code)S.write(code,error);
        if(error&&!optional)fail('cannot access '+key(route));
        if(read){
            if(!optional)return converted;
            S.write(value,error?zero(type):converted);
        }else if(!error)slot.set(converted);
        return optional?+!error:undefined;
    }
    function converters(type,name,x,args,generic){
        const [a,b,c]=args,map=x?x.map:globalConverters;
        if(name==='.ctor')return newGroup(a,b,c);
        if(name==='RegisterConverterGroup'){groups.set(a.id,a);return}
        if(name==='TryGetConverterGroup'){S.write(b,groups.get(a)||null);return +groups.has(a)}
        if(name==='RegisterGlobalConverter'||name==='AddConverter'){map.set(generic,a);return}
        if(name==='TryConvert'){
            const [source,dest]=generic.split('|');
            const v=convert(S.get(a),source,dest,x);
            S.write(b,v===missing?zero(dest):v);
            return +(v!==missing);
        }
        return x[name.slice(4)];
    }
    function make(){
        return {$type:api+'DataBinding',dataSource:null,dataSourcePath:path(),bindingMode:0,
            sourceToUiConverters:newGroup(),uiToSourceConverters:newGroup(),updateTrigger:1,
            isDirty:true,epoch:1};
    }
    function context(e,b){
        const pieces=b?[b.dataSourcePath.parts]:[];
        let source=b?.dataSource;
        for(let p=e;p&&source==null;p=p.parent){
            if(p.dataSourcePath)pieces.unshift(p.dataSourcePath.parts);
            source=p.dataSource;
        }
        return {$type:api+'DataSourceContext',dataSource:source??null,dataSourcePath:path([].concat(...pieces))};
    }
    function stop(r){
        const record=table(r.owner);
        if(r.notice&&record?.remove_propertyChanged!=null)S.run(record.remove_propertyChanged,[r.owner,r.notice]);
        r.notice=r.owner=null;
        r.epoch=-1;r.hash=unset;r.pending=false;
    }
    function listen(r,source,route){
        stop(r);
        r.owner=source;r.route=route;
        const record=table(source);
        if(record?.add_propertyChanged!=null){
            // Preserve the delegate identity for unsubscribe on source
            // replacement, ClearBinding and tree removal.
            const listener=r.notice={id:-1,receiver:r,$panelNotice:args=>{
                const name=key(args?.propertyName);
                if(!name||!route.parts.length||route.path===name||route.path.startsWith(name+'.')||
                    route.path.startsWith(name+'['))r.notified=true;
            }};
            S.run(record.add_propertyChanged,[source,listener]);
        }
    }
    function attach(e){
        if(e.panel&&e.bindings)for(const r of e.bindings.values())bindings.add(r);
    }
    function detach(e){
        if(e.bindings)for(const r of e.bindings.values()){bindings.delete(r);stop(r)}
    }
    function clear(e,id){
        const r=e.bindings?.get(id);
        if(!r)return;
        bindings.delete(r);e.bindings.delete(id);
        stop(r);
    }
    function assign(e,id,b){
        clear(e,id);
        if(!b)return;
        if(!id||b.$type!==api+'DataBinding')fail('expected a target and DataBinding');
        const rec={target:e,binding:b,id,field:path(id),owner:unset,epoch:-1,hash:unset};
        if(!e.bindings)e.bindings=new Map();
        e.bindings.set(id,rec);
        if(e.panel)bindings.add(rec);
    }
    function restore(e,raw){
        if(raw.sourcePath)e.dataSourcePath=path(raw.sourcePath);
        if(raw.source)e.dataSource=raw.source.$asset===true?raw.source:S.decode(raw.source);
        for(const cfg of raw.bindings||[]){
            const b=make();b.bindingMode=cfg.mode;b.updateTrigger=cfg.trigger;
            b.dataSourcePath=path(cfg.sourcePath);
            if(cfg.source)b.dataSource=cfg.source.$asset===true?cfg.source:S.decode(cfg.source);
            assign(e,cfg.id,b);
        }
    }
    function changed(e,id){
        const r=e.bindings?.get(id);
        if(r&&!r.updating&&r.binding.bindingMode<=1)r.pending=true;
    }
    function result(status,message=null){return {$type:api+'BindingResult',status,message}}
    function transfer(r,from,to,group){
        if(!from?.get||!to?.set)return result(1,'Missing or read-only property for '+r.id);
        const value=convert(from.get(),from.type,to.type,group);
        if(value===missing)return result(1,'Cannot convert '+from.type+' to '+to.type);
        r.updating=true;
        try{to.set(value)}finally{r.updating=false}
        return result(0);
    }
    function update(){
        if(!bindings.size)return;
        const active=[];
        // Resolve inherited sources first. Two-way writes must reach the
        // model before sibling labels and charts read it in this panel tick.
        for(const r of bindings){
            const e=r.target,doc=e.panel?.document;
            if(!doc?.$enabled||!S.active(doc.$node))continue;
            const b=r.binding,ctx=context(e,b),owner=ctx.dataSource;
            if(owner!==r.owner||r.route?.path!==ctx.dataSourcePath.path)listen(r,owner,ctx.dataSourcePath);
            if(owner==null||owner.$dead){r.toUI=result(2,'Awaiting a data source');continue}
            if(r.pending){
                r.pending=false;
                if(b.bindingMode<=1)r.toSource=transfer(r,resolve(e,r.field),resolve(owner,r.route),b.uiToSourceConverters);
            }
            active.push(r);
        }
        for(const r of active){
            if(!bindings.has(r))continue;
            const b=r.binding,source=table(r.owner),epoch=b.epoch;
            const versioned=source?.GetViewHashCode!=null;
            const hash=versioned?S.run(source.GetViewHashCode,[r.owner]):0;
            const newHash=!versioned||r.hash===unset||S.i64.compare(hash,r.hash)!==0;
            const changed=newHash&&(!r.notice||r.notified);
            const required=epoch!==r.epoch;
            if(b.bindingMode!==1&&(required||b.bindingMode!==3&&
               (b.updateTrigger===2||b.updateTrigger===1&&changed))){
                r.notified=false;
                r.toUI=transfer(r,resolve(r.owner,r.route),resolve(r.target,r.field),b.sourceToUiConverters);
            }
            r.hash=hash;r.epoch=epoch;b.isDirty=epoch!==b.epoch;
        }
    }
    function changeVersion(b){b.isDirty=true;b.epoch++}
    function call(type,name,target,args,generic,param){
        const x=S.get(target),[a,b,c]=args,k=name.slice(4);
        const set=value=>{if(target?.$ref)S.write(target,value);return value};
        const kind=type.slice(api.length);
        if(type===prop||type===prop+'Part'||type===bind)return pathCall(type,name,x,args,generic,param,set);
        if(type===properties+'PropertyContainer')return property(name,args,generic);
        if(type===properties+'TypeConverter`2')return name==='.ctor'?{id:b,receiver:a,args:1}:S.broadcast(x,args);
        if(kind==='ConverterGroup'||kind==='ConverterGroups')return converters(type,name,x,args,generic);
        if(kind==='DataBinding'||kind==='Binding'){
            if(name==='.ctor')return make();
            if(name==='MarkDirty')return changeVersion(x);
            if(name.startsWith('ApplyConverterGroup')){
                const dst=name==='ApplyConverterGroupToUI'?x.sourceToUiConverters:x.uiToSourceConverters;
                for(const [key,fn] of a.map)dst.map.set(key,fn);
            }else if(name.startsWith('get_'))return x[k];
            else x[k]=a;
            changeVersion(x);return;
        }
        if(kind==='BindablePropertyChangedEventArgs')return name==='.ctor'?
            set({$type:type,propertyName:path(S.get(a),bind)}):x.propertyName;
        if(kind==='DataSourceContext'||kind==='BindingInfo'||kind==='BindingResult')return x[k];
        if(kind==='IDataSourceViewHashProvider'||kind==='INotifyBindablePropertyChanged'){
            const id=table(x)?.[name];
            if(id!=null)return S.run(id,[x,...args]);
            if(name!=='GetViewHashCode'){x.changed=S.combine(x.changed,a,name.startsWith('remove'));return}
            fail('missing hash provider');
        }
        if(name==='NotifyPropertyChanged'){
            changed(x,key(a));
            if(x.changed)S.broadcast(x.changed,[x,{$type:api+'BindablePropertyChangedEventArgs',propertyName:S.get(a)}]);
            return;
        }
        const id=key(a),r=x.bindings?.get(id);
        switch(name){
            case 'get_dataSource':return x.dataSource??null;
            case 'get_dataSourcePath':return x.dataSourcePath||path();
            case 'set_dataSource':case 'set_dataSourcePath':x[k]=a;return;
            case 'GetHierarchicalDataSourceContext':return context(x);
            case 'GetDataSourceContext':return context(x,r?.binding);
            case 'TryGetDataSourceContext':S.write(b,context(x,r?.binding));return +!!r;
            case 'SetBinding':return assign(x,id,b);
            case 'GetBinding':return r?.binding||null;
            case 'HasBinding':return +!!r;
            case 'TryGetBinding':S.write(b,r?.binding||null);return +!!r;
            case 'ClearBinding':return clear(x,id);
            case 'ClearBindings':if(x.bindings)for(const key of Array.from(x.bindings.keys()))clear(x,key);return;
            case 'GetBindingInfos':{
                const list=a||[];
                if(x.bindings)for(const r of x.bindings.values())list.push({$type:api+'BindingInfo',
                    targetElement:x,bindingId:path(r.id,bind),binding:r.binding});
                if(!a)return list;
                return;
            }
            case 'TryGetLastBindingToUIResult':case 'TryGetLastBindingToSourceResult':{
                const item=name==='TryGetLastBindingToUIResult'?r?.toUI:r?.toSource;
                S.write(b,item||result(0));return +!!item;
            }
        }
        fail('unsupported '+kind+'.'+name);
    }
    return {call,handles,restore,changed,attach,detach,update,path};
}
