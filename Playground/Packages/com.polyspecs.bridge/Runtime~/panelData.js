// Runtime UI Toolkit data binding. Property paths resolve through the
// compiler's per-type member tables and the supported control properties.
function polyPanelData(M,S){
    const api='UIElements.',properties='Unity.Properties.';
    const sources=S.doc.types?.$sources||Object.create(null);
    const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
    const fail=message=>{throw S.exception('UI Toolkit data binding: '+message)};
    const stylePaths=S.doc.types?.$stylePaths;
    const bindings=new Set(),groups=new Map(),globalConverters=new Map();
    const missing=Symbol('missing'),unset=Symbol('unset');
    const prop=properties+'PropertyPath',bind=api+'BindingId';
    const uiTypes=new Set(['BindingId','Binding','CustomBinding','DataBinding','DataSourceContext','BindingInfo','BindingResult',
        'ConverterGroup','ConverterGroups','BindablePropertyChangedEventArgs','INotifyBindablePropertyChanged','IDataSourceViewHashProvider']);
    // Each attached component occupies its own stable managed slot. An
    // outstanding ref cannot alias a replacement of the same type. Source-
    // generated factories, validation, requirements, listener registration
    // and lifecycle dispatchers execute as normal player methods.
    const partsByType=S.doc.types?.$panelComponents;
    const pending=new Set();
    const invalid=msg=>{throw S.exception(msg,'System.InvalidOperationException')};
    function invokePart(slot,role,...args){
        const id=slot.hooks[role];
        if(id!=null)return S.run(id,[slot.ref,...args]);
    }
    function mark(slot){
        if(!slot||slot.dirty)return;
        slot.dirty=true;
        if(slot.owner.panel)pending.add(slot);
    }
    function updateParts(){
        if(!pending.size)return;
        // Snapshot so that a callback can detach its neighbour, replace
        // itself or mark itself dirty again without losing the next update.
        for(const slot of Array.from(pending)){
            const e=slot.owner,doc=e.panel?.document;
            if(!doc?.$enabled||!S.active(doc.$node)||!pending.delete(slot))continue;
            slot.dirty=false;
            const callback=invokePart(slot,'change');
            if(callback)S.broadcast(callback,[e]);
        }
    }
    function mutable(e){
        if(e.released||e.releasingParts)invalid('Cannot modify components on a released visual element');
    }
    function partSlot(e,type){
        if(!partsByType||!own(partsByType,type))invalid('Unregistered visual element component '+type);
        const slot={owner:e,type,hooks:partsByType[type],value:S.zero(type),dirty:false};
        slot.ref=S.ref(slot,'value');
        return slot;
    }
    function attachPart(slot){
        const {owner:e,type}=slot;
        mutable(e);
        invokePart(slot,'validate',e);
        if(!e.parts)e.parts=new Map();
        if(e.parts.has(type)||e.resolving?.has(type))invalid('Component already attached or required recursively: '+type);
        if(!e.resolving)e.resolving=new Set();
        e.resolving.add(type);
        try{invokePart(slot,'requires',e)}finally{e.resolving.delete(type)}
        mutable(e);
        e.parts.set(type,slot);
        invokePart(slot,'register',e);
        invokePart(slot,'added',e);
    }
    function initializePart(slot){
        const factory=invokePart(slot,'create');
        if(factory)slot.value=S.broadcast(factory,[]);
    }
    function restoreParts(e,raw){
        if(!raw.components)return;
        for(const component of raw.components){
            const slot=partSlot(e,component.type);
            initializePart(slot);
            attachPart(slot);
            for(const [id,saved] of component.set){
                const v=S.decode(saved);
                if(typeof id==='number')S.run(id,[slot.ref,v]);
                else S.set(slot.value,id,v);
            }
            if(component.set.length)mark(slot);
        }
    }
    function releaseParts(e){
        if(!e.parts?.size)return;
        e.releasingParts=true;
        try{
            for(const slot of e.parts.values()){
                pending.delete(slot);
                const release=invokePart(slot,'release');
                if(release)S.broadcast(release,[slot.ref]);
            }
        }finally{e.parts.clear();e.releasingParts=false}
    }
    function partCall(name,e,args,type){
        let slot=e.parts?.get(type);
        if(name==='HasComponent')return +!!slot;
        if(name==='GetComponentRefOrNullRef')return slot?.ref||null;
        if(name==='MarkComponentDirty')return mark(slot);
        if(name==='GetComponent'&&slot)return slot.ref;
        mutable(e);
        if(name==='AddComponent'){
            const fresh=partSlot(e,type);
            fresh.value=M.copy(S.get(args[0]));
            return attachPart(fresh);
        }
        if(name==='GetOrAddComponent'){
            if(slot)return slot.ref;
            const fresh=partSlot(e,type);
            initializePart(fresh);
            attachPart(fresh);
            return partCall('GetComponent',e,args,type);
        }
        if(!slot){
            if(name==='TryRemoveComponent')return 0;
            invalid('Component is not attached: '+type);
        }
        if(name!=='RemoveComponent'&&name!=='TryRemoveComponent')invalid('Unknown component operation '+name);
        if(slot.removing)invalid('Recursive removal of '+type);
        slot.removing=true;
        try{
            invokePart(slot,'removed',e);
            invokePart(slot,'unregister',e);
        }finally{slot.removing=false}
        pending.delete(slot);
        e.parts.delete(type);
        if(name==='TryRemoveComponent')return 1;
    }
    function partProperty(e,name){
        if(e.parts)for(const slot of e.parts.values())if(slot.hooks.name===name){
            return {type:slot.type,get:()=>slot.value,set:v=>{slot.value=M.copy(v);mark(slot)}};
        }
        return null;
    }
    function handles(type,name){
        if(type.startsWith(properties))return true;
        if(!type.startsWith(api))return false;
        if(type==='UIElements.VisualElement')return name.includes('Component')||name.includes('Binding')||name.endsWith('_dataSource')||name.endsWith('_dataSourcePath')||name.includes('DataSource');
        if(type==='UIElements.CallbackEventHandler')return name==='NotifyPropertyChanged';
        return uiTypes.has(type.slice(api.length));
    }
    const part=(kind,value)=>({$type:properties+'PropertyPathPart',kind,value});
    // Keys preserve their managed type. The integer 5 and the string
    // "5" print the same way, but only one can look up an int key.
    const partName=p=>{
        if(!p.kind)return p.value;
        if(p.kind===1)return '['+p.value+']';
        const raw=p.value==null?'':typeof p.value==='string'?p.value:S.call('System.Object','ToString',p.value,[]);
        return '["'+raw+'"]';
    };
    function partsPath(parts){
        let s='';
        for(const p of parts)s+=(!p.kind&&s?'.':'')+(partName(p)??'');
        return s;
    }
    const unboxPath=v=>v?.$box?v.value:v;
    function equalPart(p,q){
        if(!q||p.kind!==q.kind||p.empty!==q.empty)return false;
        return p.value===q.value||p.kind===2&&!!S.boxes?.equal(p.value,q.value);
    }
    function equalPath(a,b){
        return !!a?.parts&&!!b?.parts&&a.parts.length===b.parts.length&&a.parts.every((p,i)=>equalPart(p,b.parts[i]));
    }
    function hashPart(p){
        const code=p.kind===1?p.value:p.value==null?0:S.boxes.hash(p.value);
        return (p.kind*397)^code;
    }
    function path(value='',type=prop){
        if(value?.parts)return {$type:type,path:value.path,parts:value.parts};
        const parts=[];
        if(Array.isArray(value))return {$type:type,path:partsPath(value),parts:value};
        const text=value==null?'':String(value);
        const bad=(kind='ArgumentException')=>{throw S.exception('bad path '+text,'System.'+kind)};
        if(text.trim()!=='')for(let i=0;i<text.length;){
            // Unity ignores leading spaces on each name, but trailing
            // spaces belong to the name. A key uses literal quotes.
            while(text[i]===' ')i++;
            if(i===text.length)break;
            if(text[i]==='.'||text[i]==='"')bad();
            if(text[i]!=='['){
                const start=i;
                while(i<text.length&&text[i]!=='.'&&text[i]!=='[')i++;
                parts.push(part(0,text.slice(start,i)));
            }else if(text[++i]==='"'){
                const end=text.indexOf('"',++i);
                if(end<0)bad('IndexOutOfRangeException');
                if(text[end+1]!==']')bad();
                parts.push(part(2,text.slice(i,end)));
                i=end+2;
            }else{
                const end=text.indexOf(']',i);
                if(end<0)bad('IndexOutOfRangeException');
                const raw=text.slice(i,end);
                if(!/^[\t-\r ]*[+-]?[0-9]+[\t-\r ]*$/.test(raw))bad();
                const index=Number(raw);
                if(index<0||index>2147483647)bad();
                parts.push(part(1,index|0));
                i=end+1;
            }
            if(text[i]==='.')i++;
            else if(i<text.length&&text[i]!=='[')bad();
        }
        return {$type:type,path:partsPath(parts),parts};
    }
    const key=id=>typeof id==='string'?id:S.get(id)?.path||'';
    function pathCall(type,name,x,args,generic,param,set){
        const [a,b,c]=args.map(S.get),k=name.slice(4);
        x=unboxPath(x);
        if(type===properties+'PropertyPathPart'){
            if(name==='.ctor')return set(part(param==='System.String'?0:param==='System.Int32'?1:2,a));
            if(name==='ToString')return partName(x);
            if(name==='Equals')return +(a?.$type===type&&equalPart(x,unboxPath(a)));
            if(name==='GetHashCode')return hashPart(x);
            if(k==='Kind')return x.kind;
            if(k.startsWith('Is'))return +(x.kind===['IsName','IsIndex','IsKey'].indexOf(k));
            if(x.kind!==['Name','Index','Key'].indexOf(k))throw S.exception('Wrong property path segment kind','System.InvalidOperationException');
            return x.value;
        }
        if(name==='.ctor')return set(path(a,type));
        if(name==='op_Implicit')return generic==='System.String'?key(a):path(a,generic||type);
        if(name==='ToString')return key(x);
        if(name==='Equals')return +(a?.$type===x.$type&&equalPath(x,unboxPath(a)));
        if(name==='GetHashCode')return x.parts.reduce((n,p)=>(Math.imul(n,31)+hashPart(p))|0,19);
        if(name.startsWith('op_'))return +(equalPath(a,b)===(name==='op_Equality'));
        if(k==='Length')return x.parts.length;
        if(k==='IsEmpty')return +!x.parts.length;
        if(k==='Item')return S.at(x.parts,a);
        if(name==='Pop'){
            if(!a.parts.length)throw S.exception('length','System.ArgumentOutOfRangeException');
            return path(a.parts.slice(0,-1));
        }
        if(name==='SubPath'){
            if(b<0||b>a.parts.length)throw S.exception('startIndex','System.ArgumentOutOfRangeException');
            if(c<0||b+c>a.parts.length)throw S.exception('length','System.ArgumentOutOfRangeException');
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
    // Custom and generated Unity.Properties bags register per player.
    // An explicit bag replaces discovery for that container, so computed
    // properties and deliberately hidden fields have their normal meaning.
    const bags=new Map(),entries=S.doc.types?.$bagEntries||Object.create(null);
    const bagName=properties+'ContainerPropertyBag`1',bagItem=properties+'Property`2';
    const items=properties+'PropertyCollection`1',cursor=items+'+Enumerator';
    const reflectedName=properties+'ReflectedMemberProperty`2';
    function reflectedProperty(x,info,name,spec){
        if(!info)throw S.exception('info','System.ArgumentNullException');
        const field=info.$type==='System.Reflection.FieldInfo';
        if(!field&&info.$type!=='System.Reflection.PropertyInfo')invalid('Expected a retained field or property');
        const item=x||{$type:reflectedName};
        item.$member={...spec,name,info,readOnly:!!(info.propertyReadOnly||(field?(info.attributes&96):!info.set))};
        item.attributes=propertyAttributes(info);
        return item;
    }
    function propertyAttributes(info){
        const custom=info.custom?.filter(entry=>Number.isInteger(entry.ctor));
        // Construct each retained attribute once per property, in metadata
        // order. Access through the reflection implementation also preserves
        // named constructor arguments and attribute object identity.
        if(!custom?.length)return [];
        return Array.from(S.call('System.Reflection.MemberInfo','GetCustomAttributes',
            {...info,custom},[0]));
    }
    function reflectedValue(spec,target,write,value){
        const info=spec.info,element=S.get(target);
        if(write&&spec.readOnly)throw S.exception('Property is ReadOnly.','System.InvalidOperationException');
        const instance=S.boxes.toObject(element,spec.owner);
        if(!write){
            const result=S.call(info.$type,'GetValue',info,[instance]);
            return S.boxes.fromObject(result,spec.shape);
        }
        S.call(info.$type,'SetValue',info,[instance,S.boxes.toObject(value,spec.shape)]);
        if(spec.owner[1])S.write(target,S.boxes.fromObject(instance,spec.owner));
    }
    // A registered collection is identified by its closed runtime type.
    // Index and key entries address the caller's current container, so
    // retaining a property never holds on to a stale copy of the value.
    function registerCollection(spec){
        const {container,kind,key,data}=spec;
        if(!container||!kind)invalid('Missing closed collection type');
        const name=kind==='array'?'ArrayPropertyBag`1':kind==='list'?'ListPropertyBag`1':
            kind==='set'?'HashSetPropertyBag`1':'DictionaryPropertyBag`2';
        if(kind!=='pair')bags.set(container,{$type:properties+name,container,collection:spec,map:new Map()});
        if(kind!=='dictionary'&&kind!=='pair'||bags.has(spec.value))return;
        const pair={$type:properties+'KeyValuePairPropertyBag`2',map:new Map(),container:spec.value};
        for(const [name,shape] of [['Key',key],['Value',data]]){
            pair.map.set(name,{$type:bagItem,attributes:[],$member:{name,container:pair.container,
                readOnly:true,member:{type:shape[0],field:true,readOnly:true},value:shape[0],shape}});
        }
        bags.set(spec.value,pair);
    }
    function collectionItem(spec,key,readOnly=false){
        const name=key==null?'':spec.kind==='set'||spec.kind==='dictionary'?
            S.call('System.Object','ToString',S.boxes.toObject(key,spec.key||spec.shape),[]):String(key);
        return {$type:bagItem,attributes:[],$member:{...spec,name,readOnly:readOnly||spec.kind==='set',slot:M.copy(key)}};
    }
    // Registered IList<T> bags use the typed interface even when a
    // different implementation is exposed to UI through IList.
    const setName='System.Collections.Generic.HashSet`1',mapName='System.Collections.Generic.Dictionary`2';
    function keyedAccess(spec,o,op,args){
        const id=spec.keyed?.[op];
        if(Number.isInteger(id)&&S.overridden(id,o))
            return S.run(S.method(id,o),[S.receiver(o),...args]);
        if(spec.kind==='set')return S.collections.call(setName,'Contains',o,args);
        const name=op==='get'?'get_Item':op==='set'?'set_Item':op==='keys'?'get_Keys':'ContainsKey';
        return S.collections.call(mapName,name,o,args);
    }
    function lookupItem(spec,owner,arg){
        if(spec.kind==='array'||spec.kind==='list')
            return Number.isInteger(arg)&&arg>=0&&arg<indexCount(spec,owner)?collectionItem(spec,arg):null;
        const shape=spec.key||spec.shape;
        const key=shape[1]?S.boxes.read(shape[0],arg,shape[1]===2):S.boxes.test(arg,shape[0],true);
        return keyedAccess(spec,owner,'contains',[key])?collectionItem(spec,key):null;
    }
    function indexCount(spec,owner){
        const id=spec.index?.count;
        const n=Number.isInteger(id)&&S.overridden(id,owner)?
            S.run(S.method(id,owner),[S.receiver(owner)]):
            S.collections?.indexed(owner)?.length??(Array.isArray(owner)?owner.length:S.collections.items(owner).length);
        if(!Number.isInteger(n)||n<0||n>1000000)invalid('Invalid indexed property count');
        return n;
    }
    function collectionAccess(spec,o,write,value){
        const {kind,slot,readOnly}=spec;
        if(write&&readOnly)throw S.exception('Property is ReadOnly.','System.InvalidOperationException');
        if(kind==='set')return M.copy(slot);
        if(kind==='dictionary'){
            if(write)return keyedAccess(spec,o,'set',[M.copy(value.Key),M.copy(value.Value)]);
            const data=keyedAccess(spec,o,'get',[M.copy(slot)]);
            const pair={$type:'System.Collections.Generic.KeyValuePair`2',$struct:true,Key:M.copy(slot),Value:M.copy(data)};
            return S.boxes.tag(pair,spec.value);
        }
        const id=write?spec.index?.set:spec.index?.get;
        if(Number.isInteger(id)&&S.overridden(id,o)){
            const args=[S.receiver(o),slot];
            if(write)args.push(M.copy(value));
            return M.copy(S.run(S.method(id,o),args));
        }
        const rows=S.collections?.indexed(o);
        if(rows)return write?rows.set(slot,value):rows.get(slot,spec.shape?.[1]===0);
        if(Array.isArray(o)){
            if(slot<0||slot>=o.length)throw S.exception('index','System.ArgumentOutOfRangeException');
            if(write)S.put(o,slot,M.copy(value));
            else return M.copy(o[slot]);
            return;
        }
        return S.collections.call('System.Collections.Generic.List`1',write?'set_Item':'get_Item',o,
            write?[slot,value]:[slot]);
    }
    function collectionKeys(bag,owner){
        const {kind}=bag.collection;
        if(owner==null)return [];
        if(kind==='list'||kind==='array'){
            const n=indexCount(bag.collection,owner);
            return Array.from({length:n},(_,i)=>i);
        }
        const access=bag.collection.keyed;
        if(access){
            const keys=kind==='set'?owner:keyedAccess(bag.collection,owner,'keys',[]);
            return S.collections.items(S.collections.sequence(keys,access.open,access.move,access.current));
        }
        return S.collections.items(owner).map(entry=>kind==='set'?entry:entry.Key);
    }
    // Collection implementations share JS operations, but casts distinguish
    // both the closed container and element types. IKeyedProperties exposes
    // an object key and unboxes it at lookup, even for value-type keys.
    function collectionMatches(x,type){
        if(!type.startsWith(properties))return false;
        const id=type.slice(properties.length);
        const accepts=(name,...args)=>id===name||id===name+'<'+args.join(',')+'>';
        const bag=x.collection,item=x.$member;
        if(bag){
            const {kind,container,value,key,data}=bag;
            if(id==='IPropertyBag'||accepts('IPropertyBag`1',container)||accepts('PropertyBag`1',container))return true;
            if(kind==='list'||kind==='array'){
                return accepts('IIndexedProperties`1',container)||accepts('IListPropertyBag`2',container,value);
            }
            if(accepts('IKeyedProperties`2',container,'System.Object'))return true;
            return kind==='set'?accepts('ISetPropertyBag`2',container,value):
                accepts('IDictionaryPropertyBag`3',container,key[0],data[0]);
        }
        if(!item)return false;
        if(id==='IProperty'||accepts('IProperty`1',item.container)||
            accepts('Property`2',item.container,item.value))return true;
        if(item.info&&accepts('ReflectedMemberProperty`2',item.container,item.value))return true;
        if(id==='IListElementProperty')return item.kind==='list'||item.kind==='array';
        return item.kind==='set'&&(id==='ISetElementProperty'||accepts('ISetElementProperty`1',item.value))||
            item.kind==='dictionary'&&(id==='IDictionaryElementProperty'||accepts('IDictionaryElementProperty`1',item.key[0]));
    }
    function itemSpec(entry){
        const spec=entry.$member||entries[entry.$type];
        if(!spec)invalid('Property metadata unavailable for '+entry.$type);
        return spec;
    }
    function itemMethod(entry,name,...args){
        const spec=itemSpec(entry);
        if(!spec.member&&!spec.segment&&!spec.info&&!spec.kind)return S.run(spec[name],[entry,...args]);
        if(name==='get_Name')return spec.name;
        if(name==='get_IsReadOnly')return +!!spec.readOnly;
        const o=S.get(args[0]);
        if(spec.info)return reflectedValue(spec,args[0],name==='SetValue',args[1]);
        if(spec.kind)return collectionAccess(spec,o,name==='SetValue',args[1]);
        const slot=spec.segment?leaf(o,spec.segment,args[0]):memberSlot(o,spec.name,spec.member);
        if(name==='GetValue')return slot.get();
        if(!slot.set)invalid('Read-only property '+spec.name);
        slot.set(args[1]);
    }
    function itemSlot(o,entry,location){
        const spec=itemSpec(entry);
        const slot={type:spec.value,shape:spec.shape,entry};
        const ref=location?.$ref?location:S.ref([o],0);
        slot.get=()=>itemMethod(entry,'GetValue',ref);
        if(!itemMethod(entry,'get_IsReadOnly'))slot.set=v=>itemMethod(entry,'SetValue',ref,v);
        return slot;
    }
    function reflectedBag(type){
        if(bags.has(type))return bags.get(type);
        const collection=S.doc.types?.$collections?.[type];
        if(collection){
            registerCollection(collection);
            return bags.get(type);
        }
        const record=sources[type];
        if(!record)return null;
        const bag={$type:bagName,map:new Map(),container:type};
        for(const name of Object.keys(record.members)){
            const member=record.members[name];
            const readOnly=member.field?!!member.readOnly:member.set==null;
            const spec={container:type,name,member,readOnly,value:member.type,shape:member.shape};
            bag.map.set(name,{$type:bagItem,$member:spec,attributes:propertyAttributes(member)});
        }
        bags.set(type,bag);
        return bag;
    }
    // IProperty<T>.SetValue invokes TypeConversion.Convert<object,TValue>.
    // A boxed number must have exactly the destination type unless a
    // converter exists. ReflectedMemberProperty<T,V> takes a typed V.
    function objectValue(value,shape){
        const key=signature('System.Object',shape[0]),converter=propertyConverters.get(key);
        if(converter)return S.broadcast(converter,[S.ref([value],0)]);
        if(value!=null&&shape[0]===str&&typeof value!=='string')return S.call('System.Object','ToString',value,[]);
        if(value!=null&&S.boxes.test(value,shape[0])==null)invalid('Cannot convert System.Object to '+shape[0]);
        return S.boxes.fromObject(value,shape);
    }
    function bagCall(type,name,x,args,generic,set){
        const [a,b,c]=args;
        if(type===reflectedName&&name==='.ctor')return reflectedProperty(x,a,b,generic);
        if(type===properties+'PropertyBag'){
            if(name.startsWith('Register')&&name!=='Register')return registerCollection(generic);
            if(name==='Register'){
                if(!a)throw S.exception('propertyBag','System.ArgumentNullException');
                if(!a.map)invalid('Expected a container property bag');
                a.container=generic;
                bags.set(generic,a);
                return;
            }
            if(name==='Exists')return +bags.has(generic||a);
            if(name==='TryGetPropertyBagForValue'){
                const v=S.get(a),bag=v==null?null:reflectedBag(S.boxes?.name(v)||v.$type||generic)||bags.get(generic);
                S.write(b,bag);
                return +!!bag;
            }
            if(name==='GetPropertyBag')return reflectedBag(generic||a);
        }
        if(name==='.ctor'&&(type===bagName||type===properties+'PropertyBag`1')){
            x.map=new Map();return;
        }
        if(name==='AddProperty'){
            const id=itemMethod(a,'get_Name');
            if(x.map.has(id))throw S.exception('Duplicate property '+id,'System.ArgumentException');
            x.map.set(id,a);
            return;
        }
        if(x?.collection&&(name==='GetProperties'||name==='TryGetProperty')){
            const owner=S.get(a),spec=x.collection;
            // The property has a setter. A read-only IList implementation
            // can still reject the assignment at the point of mutation.
            const make=key=>collectionItem(spec,key);
            if(name==='GetProperties')return {$type:items,$struct:true,list:collectionKeys(x,owner).map(make)};
            const entry=lookupItem(spec,owner,b);
            S.write(c,entry);
            return +!!entry;
        }
        if(name==='get_Index'||name==='get_Key')return itemSpec(x).slot;
        if(name==='get_ObjectKey'){
            const spec=itemSpec(x);
            return S.boxes.toObject(spec.slot,spec.key||spec.shape);
        }
        if(name==='GetProperties')return {$type:items,$struct:true,list:Array.from(x.map.values())};
        if(name==='TryGetProperty'){
            const found=x.map.get(b);
            S.write(c,found||null);return +!!found;
        }
        if(type===items){
            if(name==='get_Empty')return {$type:type,$struct:true,list:[]};
            if(name==='.ctor')return set({$type:type,$struct:true,list:a});
            if(name==='GetEnumerator')return {$type:cursor,$struct:true,list:x.list,i:-1};
        }
        if(type===cursor){
            if(name==='Dispose')return;
            if(name==='MoveNext')return +(++x.i<x.list.length);
            if(name==='Reset'){x.i=-1;return}
            if(name==='get_Current')return x.list[x.i]??null;
        }
        if(name==='.ctor'&&type===bagItem){x.attributes=[];return}
        if(name==='AddAttribute'){x.attributes.push(a);return}
        if(name==='AddAttributes'){
            if(a)for(const attr of a)x.attributes.push(attr);
            return;
        }
        if(name==='GetAttribute'||name==='HasAttribute'||name==='GetAttributes'){
            const attrs=generic?x.attributes.filter(attr=>S.matches(attr,generic)):x.attributes.slice();
            if(name==='HasAttribute'){
                const info=x.$member?.info||x.$member?.member;
                return +(!!attrs.length||!!info?.custom?.some(a=>a.parents.includes(generic)));
            }
            return name==='GetAttribute'?attrs[0]??null:attrs;
        }
        if(name==='DeclaredValueType')return itemSpec(x).shape[0];
        if(name==='get_Name'||name==='get_IsReadOnly')return itemMethod(x,name);
        if(name==='GetValue'){
            const value=itemMethod(x,name,a);
            return type===bagItem||type===reflectedName?value:S.boxes.toObject(value,itemSpec(x).shape);
        }
        if(name==='SetValue'){
            itemMethod(x,name,a,type===bagItem||type===reflectedName?b:objectValue(b,itemSpec(x).shape));
            return;
        }
        invalid('Unsupported property operation '+type+'.'+name);
    }
    function memberSlot(o,k,m){
        const slot={type:m.type};
        if(m.field){
            slot.get=()=>own(o,k)?o[k]:zero(m.type);
            if(!m.readOnly)slot.set=v=>S.set(o,k,v);
        }else{
            const target=o.$struct?S.ref([o],0):o;
            if(m.get!=null)slot.get=()=>S.run(m.get,[target]);
            if(m.set!=null)slot.set=v=>S.run(m.set,[target,v]);
        }
        return slot;
    }
    function leaf(o,p,location,declared){
        if(o==null||o.$dead)return null;
        const k=p.value,type=S.boxes?.name(o)||o.$type;
        const bag=bags.get(type)||(S.doc.types?.$collections?.[type]&&reflectedBag(type))||
            declared&&reflectedBag(declared)||bags.get(o.$type);
        if(p.kind&&bag?.collection){
            const spec=bag.collection,indexed=spec.kind==='list'||spec.kind==='array';
            if((p.kind===1)!==indexed)return null;
            const entry=lookupItem(spec,o,k);
            return entry?itemSlot(o,entry,location):null;
        }
        if(p.kind===1){
            const rows=S.collections?.indexed(o);
            if(rows){
                // An erased IList can drive a ListView without being an
                // indexed Unity.Properties bag. Only IList<T> supplies a
                // default element property.
                if(!rows.element||k<0||k>=rows.length)return null;
                const cell={type:rows.element||valueType(rows.get(k)),get:()=>rows.get(k)};
                if(!rows.readOnly)cell.set=v=>rows.set(k,v);
                return cell;
            }
            if(!Array.isArray(o)||k<0||k>=o.length)return null;
            return {type:valueType(o[k]),get:()=>o[k],set:v=>S.put(o,k,v)};
        }
        if(p.kind===2){
            if(!(o.map instanceof Map)||o.isSet||!S.collections)return null;
            // Legacy payloads can lack a closed collection descriptor.
            if(!S.collections.call(mapName,'ContainsKey',o,[k]))return null;
            const get=()=>S.collections.call(mapName,'get_Item',o,[k]);
            return {type:valueType(get()),get,set:v=>S.collections.call(mapName,'set_Item',o,[k,v])};
        }
        if(bag){
            const entry=bag.map.get(k);
            if(entry)return itemSlot(o,entry,location);
        }else{
            const members=table(o)?.members;
            if(members&&own(members,k))return memberSlot(o,k,members[k]);
        }
        if(o.children&&o.style?.$owner===o){
            if(k.startsWith('${component:')&&k.endsWith('}'))return partProperty(o,k.slice(12,-1));
            if(k==='style')return {type:api+'IStyle',get:()=>o.style};
            if(o.kind==='Image'&&(k==='image'||k==='sprite'||k==='vectorImage')){
                const type=k==='image'?'Texture':k==='sprite'?'Sprite':api+'VectorImage';
                return {type,get:()=>S.toolkit.call(api+'Image','get_'+k,o,[]),
                    set:v=>S.toolkit.call(api+'Image','set_'+k,o,[v])};
            }
            const type=k==='value'?({Toggle:bool,RadioButton:bool,RadioButtonGroup:int,Foldout:bool,SliderInt:int,Slider:float,MinMaxSlider:'Vector2',DropdownField:str,TextField:str,
                IntegerField:int,FloatField:float,LongField:'System.Int64',DoubleField:'System.Double',UnsignedIntegerField:'System.UInt32',UnsignedLongField:'System.UInt64',ProgressBar:float})[o.kind]:own(fieldTypes,k)?fieldTypes[k]:null;
            if(!type)return null;
            return {type,get:()=>S.toolkit.call(api+o.kind,'get_'+k,o,[]),set:v=>S.toolkit.call(api+o.kind,'set_'+k,o,[v])};
        }
        if(o.$owner?.style===o&&stylePaths&&own(stylePaths,k)){
            return {type:stylePaths[k],get:()=>S.toolkit.call(api+'IStyle','get_'+k,o,[]),
                set:v=>S.toolkit.call(api+'IStyle','set_'+k,o,[v])};
        }
        if(o.$owner?.style===o&&own(fieldTypes,k)){
            return {type:fieldTypes[k],get:()=>S.toolkit.call(api+'IResolvedStyle','get_'+k,o,[]),
                set:v=>S.toolkit.call(api+'IStyle','set_'+k,o,[v])};
        }
        if(bag?.collection||S.doc.types?.$listAccess?.[o.$type])return null;
        if((Array.isArray(o)||typeof o==='string')&&(k==='Count'||k==='Length'))return {type:int,get:()=>o.length};
        if(k==='Count'){
            const rows=S.collections?.indexed(o);
            if(rows)return {type:int,get:()=>rows.length};
        }
        if((o.x!==undefined||o.r!==undefined)&&own(o,k)&&['x','y','z','w','r','g','b','a','width','height'].includes(k))
            return {type:float,get:()=>o[k],set:v=>o[k]=v};
        return null;
    }
    function resolve(root,route,location,declared){
        if(!route.parts.length)return {type:valueType(root),get:()=>root};
        // Write changed nested value types back through property setters.
        const parents=[];
        let o=root;
        for(let i=0;i<route.parts.length;i++){
            const slot=leaf(o,route.parts[i],i===0?location:null,declared);
            if(!slot)return null;
            declared=slot.type;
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
            if(o?.$box){
                // Editing a struct stored through object replaces its box.
                // Other references to the original box retain the old value.
                const shape=[S.boxes.name(o),1];
                declared=shape[0];
                o=M.copy(o.value);
                parents.push([{set:slot.set&&((v)=>slot.set(S.boxes.toObject(v,shape)))},o]);
            }else if(o?.$struct||['Vector2','Vector3','Vector4','Color','Rect'].includes(slot.type)){
                o=M.copy(o);parents.push([slot,o]);
            }else parents.length=0;
        }
        return null;
    }
    const newGroup=(id='',displayName=null,description=null)=>({$type:api+'ConverterGroup',id,displayName,description,map:new Map()});
    const signature=(a,b)=>a+'|'+b;
    function styleValue(value,source,dest){
        const name=dest.slice(api.length);
        let raw=value;
        if(name==='StyleFloat'||name==='StyleInt'){
            if(typeof value!=='number')return missing;
            raw=name==='StyleInt'?Math.trunc(value):Math.fround(value);
        }else if(name==='StyleLength'){
            if(typeof value==='number')raw={$type:api+'Length',$struct:true,value,unit:0};
            else if(source!==api+'Length')return missing;
        }else if(name.startsWith('StyleEnum`1<')){
            if(name.slice(12,-1)!==source)return missing;
        }else if(name==='StyleColor'){
            if(source!=='Color')return missing;
        }else if(source!==api+name.slice(5))return missing;
        return {$style:true,$struct:true,$type:dest.split('<')[0],keyword:0,value:M.copy(raw)};
    }
    function convert(value,source,dest,group,registry=globalConverters,shape){
        const sig=signature(source,dest);
        const converter=group?.map.get(sig)||registry.get(sig);
        if(converter)return S.broadcast(converter,[S.ref([M.copy(value)],0)]);
        if(registry===propertyConverters&&shape&&S.boxes){
            if(dest===objType)return S.boxes.toObject(value,shape);
            if(source===objType)return convertedProperty(value,[objType,0],shape);
        }
        if(registry===propertyConverters&&S.numbers&&primitive(source)&&primitive(dest))return primitiveValue(value,source,dest);
        if(dest===source||dest==='System.Object'||dest==='System.Collections.IList'&&Array.isArray(value))return M.copy(value);
        if(dest==='Texture'&&(source==='Texture2D'||source==='RenderTexture'||source==='Cubemap'||source==='Texture2DArray'||source==='Texture3D'))
            return value;
        if(value==null)return refType(dest)?null:missing;
        if(registry===globalConverters&&dest.startsWith(api+'Style'))return styleValue(value,source,dest);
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
    // Unity.Properties resolves a property bag against the actual runtime
    // container. Retain closed Visit methods at export, never evaluate paths.
    function visit(name,args,generic,property){
        const [visitor,container,where]=args;
        if(!visitor)throw S.exception('visitor','System.ArgumentNullException');
        const obj=S.get(container),boxed=obj?.$box,root=boxed?obj.value:obj;
        let ref=boxed?S.ref(obj,'value'):container?.$ref?container:S.ref([M.copy(root)],0);
        const code=name==='TryAccept'&&args.length>=(property?5:4)?args[args.length-2]:null;
        const ignore=args[args.length-1]?.ignore||0;
        function result(status){
            if(code)S.write(code,status);
            if(name==='TryAccept')return +!status;
            if(!status||ignore)return;
            throw S.exception('Cannot visit property, status '+status,status===4?properties+'InvalidPathException':
                status===3?properties+'MissingPropertyBagException':'System.ArgumentException');
        }
        if(root==null)return result(1);
        const route=property?path(S.get(where)).parts:null,parents=[];
        if(route&&!route.length)return result(4);
        for(let i=0;route&&i<route.length-1;i++){
            const slot=leaf(S.get(ref),route[i],ref);
            if(!slot?.get)return result(4);
            const value=slot.get();
            if(value==null)return result(4);
            if(value.$struct&&!slot.set)return result(6);
            ref=S.ref([value],0);
            if(value.$struct)parents.push([slot,ref]);
        }
        const o=S.get(ref),type=o.$type||generic;
        if(!o.$type&&typeof o!=='object')return result(2);
        const bag=reflectedBag(type);
        if(!bag)return result(3);
        const item=property?bag.map.get(route[route.length-1].value):bag;
        if(!item)return result(4);
        const key=property?type+'|'+itemSpec(item).value:type;
        const slot=S.doc.types?.$visitors?.[visitor.$type]?.[key];
        if(!Number.isInteger(slot))invalid('Missing compiled visitor for '+visitor.$type+' ('+key+')');
        S.run(slot,[S.receiver(visitor),item,ref]);
        for(let j=parents.length-1;j>=0;j--)parents[j][0].set(S.get(parents[j][1]));
        return result(0);
    }
    // Unity.Properties and UI Toolkit have separate global registries.
    // Calling TryConvert on a ConverterGroup is a lookup in that group
    // alone. Applying the group to a binding also allows the UI defaults.
    const propertyConverters=new Map();
    // Unity.Properties performs unchecked primitive casts. Its string
    // conversion first tries the destination's invariant parser, then
    // tries invariant Double. Failed primitive parses write default(T)
    // and still count as a supported conversion.
    const system='System.',objType=system+'Object',ch=system+'Char';
    const primitive=t=>t===str||t===bool||t===ch||/^System\.(Single|Double|S?Byte|U?Int(16|32|64))$/.test(t);
    const wide=t=>t===system+'Int64'||t===system+'UInt64';
    const real=t=>t===float||t===system+'Double';
    let invariant;
    function parseNumber(type,input,style){
        if(!S.numbers)invalid('Missing numeric conversion module');
        if(!invariant)invariant=S.numbers.info('.ctor',null,[]);
        const dest=S.ref([0],0);
        return S.numbers.call(type,'TryParse',null,[input,style,invariant,dest])?S.get(dest):missing;
    }
    function primitiveValue(value,source,dest){
        if(source===dest)return value;
        if(dest===str){
            if(source===bool)return value?'true':'false';
            if(source===ch)return String.fromCharCode(value);
            if(!invariant)invariant=S.numbers.info('.ctor',null,[]);
            return S.numbers.format(source,value,null,invariant);
        }
        if(source===str){
            if(dest===ch)return value?.length?value.charCodeAt(0):0;
            if(dest===bool){
                if(/^\s*(true|false)\s*$/i.test(value))return +(value.trim().toLowerCase()==='true');
            }else{
                const parsed=parseNumber(dest,value,real(dest)?167:7);
                if(parsed!==missing)return parsed;
            }
            value=parseNumber(system+'Double',value,167);
            if(value===missing)return 0;
            source=system+'Double';
        }
        if(dest===bool)return +(value!==0);
        if(source===system+'UInt32')value>>>=0;
        if(real(dest)){
            const x=wide(source)?S.i64.value(value,source===system+'UInt64'):value;
            return dest===float?Math.fround(x):x;
        }
        if(wide(dest)){
            if(wide(source))return value;
            return real(source)?S.i64.fromFloat(value,dest===system+'UInt64'):S.i64.from(value);
        }
        // Small unsigned targets clamp in a machine-wide word before
        // narrowing. Signed integer inputs wrap rather than saturate.
        const smallUnsigned=dest===ch||dest===system+'Byte'||dest===system+'UInt16';
        const x=!real(source)?value:smallUnsigned?S.i64.fromFloat(value,true):
            M.fromFloat(value,dest===system+'UInt32');
        switch(dest.slice(7)){
            case 'SByte':return x<<24>>24;
            case 'Byte':return x&255;
            case 'Int16':return x<<16>>16;
            case 'Char':case 'UInt16':return x&65535;
            case 'Int32':return x|0;
            case 'UInt32':return x>>>0;
        }
        return missing;
    }
    function convertedProperty(value,from,to){
        const src=from[0],dst=to[0],sourceKey=from[2]||src,targetKey=to[2]||dst;
        if(sourceKey===targetKey)return M.copy(value);
        if(to[1]===2){
            if(value==null)return null;
            if(src===dst)return M.copy(value);
        }
        if(from[1]===2&&value==null)return dst===objType||dst===str?null:missing;
        if(src===dst)return M.copy(value);
        if(from[1]!==2&&to[1]!==2&&primitive(src)&&primitive(dst))return primitiveValue(value,src,dst);
        const scalar=S.doc.types?.$enumStorage?.[dst];
        if(scalar&&value!=null){
            if(src===str){
                const result=S.ref([0],0);
                return S.call('System.Enum','TryParse',null,[value,result],dst)?S.get(result):missing;
            }
            if(primitive(src)&&src!==bool&&src!==ch)return primitiveValue(value,src,scalar);
        }
        if(dst===objType)return S.boxes.toObject(value,from);
        if(value==null)return S.boxes.fromObject(null,to);
        const obj=S.boxes.toObject(value,from);
        if(S.boxes.test(obj,dst)!=null)return S.boxes.fromObject(obj,to);
        if(dst===str)return S.call('System.Object','ToString',obj,[]);
        return missing;
    }
    function typeConversion(name,args,pair){
        const [from,to]=pair,[source,result]=args;
        const key=signature(from[2]||from[0],to[2]||to[0]);
        if(name==='Register'){propertyConverters.set(key,source);return}
        const custom=propertyConverters.get(key);
        const value=custom?S.broadcast(custom,[source]):convertedProperty(S.get(source),from,to);
        if(name==='Convert'){
            if(value===missing)invalid('Cannot convert '+from[0]+' to '+to[0]);
            return value;
        }
        S.write(result,value===missing?S.boxes.fromObject(null,to):value);
        return +(value!==missing);
    }
    function direct(source,dest,x,from,to,propertiesOnly=false){
        const key=signature(source,dest);
        const registry=propertiesOnly?propertyConverters:x?x.map:globalConverters;
        const custom=registry.get(key);
        // Direct calls pass a ref to the caller's variable. A property
        // visitor instead passes a scratch copy of the source value.
        const v=custom?S.broadcast(custom,[from]):x?missing:
            convert(S.get(from),source,dest,null,registry);
        S.write(to,v===missing?zero(dest):v);
        return +(v!==missing);
    }
    // A PathVisitor enters every property, including the final getter
    // of a write. Unwind in reverse order. A readonly parent suppresses
    // only its own writeback. Reference children can still change.
    let availableInspectors=0;
    function inspectPath(root,owner,route,declared,write,inspect,finish){
        const parents=[];
        let o=owner,ref=root;
        for(let i=0;i<route.parts.length;i++){
            if(o==null||o.$dead)break;
            if(o.$box){
                declared=S.boxes.name(o);
                const shape=[declared,1],storage=ref;
                const copy=M.copy(o.value);
                o=copy;
                if(storage?.$ref)parents.push(()=>S.write(storage,S.boxes.toObject(copy,shape)));
                ref=null;
            }
            const p=route.parts[i],slot=leaf(o,p,ref,declared);
            if(!slot)break;
            const data=slot.get?.();
            if(i===route.parts.length-1){
                if(inspect){
                    const value=slot.type;
                    const entry=slot.entry||{$type:bagItem,attributes:[],$member:{container:valueType(o),
                        name:partName(p),value,readOnly:!slot.set,shape:slot.shape||[value],segment:p}};
                    finish(slot,data,entry);
                }else finish(slot,data);
                break;
            }
            if(data==null)break;
            declared=slot.type;
            ref=null;
            if(data.$box){
                declared=S.boxes.name(data);
                const shape=[declared,1],copy=M.copy(data.value);
                o=copy;
                if(write&&slot.set)parents.push(()=>slot.set(S.boxes.toObject(copy,shape)));
            }else{
                const copy=M.copy(data);
                o=copy;
                if(write&&slot.set)parents.push(()=>slot.set(copy));
            }
        }
        for(let i=parents.length-1;i>=0;i--)parents[i]();
    }
    function property(name,args,generic,group,registry=propertyConverters){
        const [root,route,value,code]=args,owner=S.get(root),parts=path(S.get(route));
        const pair=Array.isArray(generic)?generic:null;
        const [declared,type]=pair?[pair[0][2],pair[1][2]]:generic.split('|');
        const read=name.includes('Get'),optional=name.startsWith('Try');
        const inspect=name==='TryGetProperty'||name==='GetProperty';
        let error=owner==null?1:4,result;
        function apply(slot,data,entry){
            if(inspect){result=entry;error=0;return}
            if(read?!slot.get:!slot.set){error=6;return}
            const src=read?slot.type:type,dst=read?type:slot.type,raw=read?data:value;
            const converted=pair&&slot.shape&&!registry.has(signature(src,dst))?
                read?convertedProperty(raw,slot.shape,pair[1]):convertedProperty(raw,pair[1],slot.shape):
                convert(raw,src,dst,group,registry,slot.shape);
            if(converted===missing){error=5;return}
            if(read)result=converted;
            else slot.set(converted);
            error=0;
        }
        if(owner!=null&&parts.parts.length){
            if(registry===propertyConverters){
                // Unity resets GetPropertyVisitor to readonly on pool
                // release. A newly allocated inspector starts writable.
                const fresh=inspect&&availableInspectors===0;
                if(inspect&&!fresh)availableInspectors--;
                try{inspectPath(root,owner,parts,declared,!read||fresh,inspect,apply)}
                finally{if(inspect)availableInspectors++}
            }else{
                const slot=resolve(owner,parts,root,declared);
                if(slot)apply(slot,read&&slot.get?slot.get():null);
            }
        }
        if(code)S.write(code,error);
        if(error&&!optional)fail('cannot access '+key(route));
        if(read){
            if(!optional)return result;
            S.write(value,error?inspect?null:zero(type):result);
        }
        return optional?+!error:undefined;
    }
    function converters(type,name,x,args,generic){
        const [a,b,c]=args,map=x?x.map:globalConverters;
        if(name==='.ctor')return newGroup(a,b,c);
        if(name==='RegisterConverterGroup'){groups.set(a.id,a);return}
        if(name==='TryGetConverterGroup'){S.write(b,groups.get(a)||null);return +groups.has(a)}
        if(name==='RegisterGlobalConverter'||name==='AddConverter'){map.set(generic,a);return}
        if(name==='TrySetValue'||name==='TrySetValueGlobal')return property(name,args,generic,x,globalConverters);
        if(name==='TryConvert'){
            const [source,dest]=generic.split('|');
            return direct(source,dest,x,a,b);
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
        if(r.unsubscribe){
            const off=r.unsubscribe;
            r.unsubscribe=null;r.localizedValue=unset;
            off();
        }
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
        if(e.panel&&e.parts)for(const slot of e.parts.values())if(slot.dirty)pending.add(slot);
        if(e.panel&&e.bindings)for(const r of e.bindings.values())bindings.add(r);
    }
    function detach(e){
        if(e.parts)for(const slot of e.parts.values())pending.delete(slot);
        if(e.bindings)for(const r of e.bindings.values()){
            bindings.delete(r);
            stop(r);
            // A binding survives removal from a visual tree. The last
            // update result belongs to the panel that performed it.
            r.toUI=r.toSource=null;
        }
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
        const localized=S.localization?.bindingType(b);
        if(!id||b.$type!==api+'DataBinding'&&!localized)fail('expected a target and supported binding');
        const rec={target:e,binding:b,id,field:path(id),owner:unset,epoch:-1,hash:unset};
        if(localized){rec.localizedValue=unset;rec.localizedType=localized}
        if(!e.bindings)e.bindings=new Map();
        e.bindings.set(id,rec);
        if(e.panel)bindings.add(rec);
    }
    function restore(e,raw){
        if(raw.sourcePath)e.dataSourcePath=path(raw.sourcePath);
        if(raw.source)e.dataSource=raw.source.$asset===true?raw.source:S.decode(raw.source);
        for(const cfg of raw.bindings||[]){
            if(cfg.localized){assign(e,cfg.id,S.decode(cfg.localized));continue}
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
        if(!bindings.size)return updateParts();
        const active=[];
        // Resolve inherited sources first. Two-way writes must reach the
        // model before sibling labels and charts read it in this panel tick.
        for(const r of bindings){
            const e=r.target,doc=e.panel?.document;
            if(!doc?.$enabled||!S.active(doc.$node))continue;
            if(r.localizedValue!==undefined){
                if(!r.unsubscribe)r.unsubscribe=S.localization.subscribe(r.binding,value=>{
                    r.localizedValue=value;r.notified=true;
                });
                if(r.notified&&r.localizedValue!==unset){
                    r.notified=false;
                    r.toUI=transfer(r,{type:r.localizedType,get:()=>r.localizedValue},resolve(e,r.field));
                }
                continue;
            }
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
        updateParts();
    }
    function changeVersion(b){b.isDirty=true;b.epoch++}
    function call(type,name,target,args,generic,param){
        const x=S.get(target),[a,b,c]=args,k=name.slice(4);
        const set=value=>{if(target?.$ref)S.write(target,value);return value};
        const kind=type.slice(api.length);
        if(type===prop||type===prop+'Part'||type===bind)return pathCall(type,name,x,args,generic,param,set);
        if(type===properties+'VisitParameters'){
            if(name==='get_IgnoreExceptions')return x.ignore||0;
            set({...x,ignore:a});return;
        }
        if(type===properties+'PropertyContainer'){
            if(name==='Accept'||name==='TryAccept')return visit(name,args,generic,param===properties+'IPropertyVisitor');
            return property(name,args,generic);
        }
        if(type===properties+'TypeConversion'){
            if(Array.isArray(generic))return typeConversion(name,args,generic);
            if(name==='Register'){propertyConverters.set(generic,a);return}
            const [source,dest]=generic.split('|');
            return direct(source,dest,null,a,b,true);
        }
        if(type===properties+'TypeConverter`2')return name==='.ctor'?{id:b,receiver:a,args:1}:S.broadcast(x,args);
        if(type.startsWith(properties))return bagCall(type,name,x,args,generic,set);
        if(kind==='ConverterGroup'||kind==='ConverterGroups')return converters(type,name,x,args,generic);
        if(kind==='CustomBinding'&&name==='.ctor'){
            x.updateTrigger=1;x.epoch=1;x.isDirty=true;return;
        }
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
        if(name==='NotifyComponentChanged')name='NotifyPropertyChanged';
        if(kind==='VisualElement'&&name.includes('Component'))return partCall(name,x,args,generic);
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
    return {call,handles,restore,restoreParts,releaseParts,changed,attach,detach,update,path,collectionMatches};
}
