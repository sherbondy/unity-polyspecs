import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const p='Unity.Properties.',g='System.Collections.Generic.',int='System.Int32',str='System.String';
const list=g+'List`1<'+int+'>',array=int+'[]',set=g+'HashSet`1<'+int+'>';
const dictionary=g+'Dictionary`2<'+str+','+int+'>',pair=g+'KeyValuePair`2<'+str+','+int+'>';
const property=p+'IProperty`1',bags=p+'PropertyBag',props=p+'IPropertyBag`1',attr='App.Badge';
const shape=[int,1];
function scene(types={},program=[]){
    const s=polyScene({v:1,ui:true,valueContracts:true,collections:true,comparisons:true,
        panelData:true,toolkit:{graphic:{mesh:'unit'}},types,nodes:[]},program);
    const ref=v=>s.ref([v],0);
    const call=(t,name,obj,...args)=>s.call(t,name,obj,args);
    function collection(name,kind,container,extra){
        s.call(bags,'Register'+name,null,[],{kind,container,value:int,shape,...extra});
        return s.call(bags,'GetPropertyBag',null,[],container);
    }
    const at=(bag,owner,key,slot,indexed=false)=>call(p+(indexed?'IIndexedProperties`1':'IKeyedProperties`2'),
        'TryGetProperty',bag,owner,key,slot);
    return {s,ref,call,collection,at};
}

test('registered indices follow the current container and keep closed cast identities',()=>{
    const {s,ref,call,collection,at}=scene();
    const bag=collection('List','list',list),a=ref([3,5]),b=ref([6,8]),slot=ref(null);
    const test=key=>s.boxes.test(bag,p+'IIndexedProperties`1<'+key+'>');
    assert.equal(test(list),bag);
    assert.equal(test(list.replace(int,str)),null);
    assert.equal(at(bag,a,1,slot,true),1);
    const item=s.get(slot);
    assert.equal(call(p+'IListElementProperty','get_Index',item),1);
    assert.equal(s.boxes.test(item,p+'Property`2<'+list+','+int+'>'),item);
    assert.equal(s.boxes.test(item,p+'Property`2<'+list+','+str+'>'),null);
    assert.equal(call(property,'GetValue',item,a).value,5);
    call(property,'SetValue',item,b,s.boxes.wrap(int,4));
    assert.equal(s.get(a)[1],5);
    assert.equal(s.get(b)[1],4);
    for(const n of [-1,2]){
        s.write(slot,item);
        assert.equal(at(bag,a,n,slot,true),0);
        assert.equal(s.get(slot),null);
    }
    const arr=collection('Array','array',array);
    assert.equal(s.call(bags,'GetPropertyBag',null,[],list),bag);
    assert.equal(s.call(bags,'GetPropertyBag',null,[],array),arr);
    assert.notEqual(bag,arr);
});
test('set lookup unboxes the declared key, rejects invalid casts and preserves read-only semantics',()=>{
    const {s,ref,call,collection,at}=scene();
    const bag=collection('HashSet','set',set),type=g+'HashSet`1';
    const values=call(type,'.ctor',null),owner=ref(values),slot=ref(null);
    call(type,'Add',values,5);
    assert.equal(at(bag,owner,s.boxes.wrap(int,5),slot),1);
    const chosen=s.get(slot);
    assert.equal(call(p+'ISetElementProperty`1','get_Key',chosen),5);
    assert.equal(call(p+'ISetElementProperty','get_ObjectKey',chosen).value,5);
    assert.equal(call(p+'IProperty','get_IsReadOnly',chosen),1);
    assert.throws(()=>call(property,'SetValue',chosen,owner,s.boxes.wrap(int,8)),/ReadOnly/);
    assert.equal(at(bag,owner,s.boxes.wrap(int,9),slot),0);
    assert.equal(s.get(slot),null);
    assert.throws(()=>at(bag,owner,'5',slot),e=>e.$type==='System.InvalidCastException');
    assert.equal(call(type,'Contains',values,5),1);
});
test('dictionary property bags expose keyed entries and use the owning map on write',()=>{
    const {s,ref,call,collection,at}=scene();
    const bag=collection('Dictionary','dictionary',dictionary,{value:pair,shape:[pair,1],key:[str,0],data:shape});
    const type=g+'Dictionary`2',map=call(type,'.ctor',null),owner=ref(map),slot=ref(null);
    call(type,'Add',map,'jam',31);
    assert.equal(at(bag,owner,'jam',slot),1);
    const item=s.get(slot);
    assert.equal(call(p+'IDictionaryElementProperty`1','get_Key',item),'jam');
    assert.equal(s.boxes.test(item,p+'IDictionaryElementProperty`1<'+int+'>'),null);
    const read=call(property,'GetValue',item,owner).value;
    assert.equal(read.Key,'jam');assert.equal(read.Value,31);
    call(property,'SetValue',item,owner,s.boxes.wrap(pair,{Key:'bread',Value:61}));
    assert.equal(call(type,'get_Item',map,'bread'),61);
    assert.equal(call(type,'get_Item',map,'jam'),31);
    assert.equal(at(bag,owner,'fruit',slot),0);
    assert.equal(s.get(slot),null);
});
test('automatic properties construct only retained attributes once and honor CreateProperty read-only',()=>{
    const spec={type:int,shape,field:true,readOnly:true,custom:[
        {type:attr,parents:[attr,'System.Attribute'],ctor:0,args:[{value:3}]},
        {type:'System.SerializableAttribute',parents:['System.SerializableAttribute','System.Attribute']}
    ]};
    let count=0;
    const {s,ref,call}=scene({$members:{},$sources:{Stock:{members:{units:spec}}}},[(r,[self])=>{self.label=++count}]);
    const bag=s.call(bags,'GetPropertyBag',null,[],'Stock'),owner=ref({$type:'Stock',units:3});
    assert.equal(s.call(bags,'GetPropertyBag',null,[],'Stock'),bag);
    const item=call(props,'GetProperties',bag,owner).list[0];
    const query=(name,k=attr)=>s.call(p+'IProperty',name,item,[],k);
    assert.equal(query('HasAttribute'),1);
    const a=query('GetAttribute');
    assert.equal(a.label,1);
    assert.equal(query('GetAttribute'),a);
    assert.equal(query('GetAttributes')[0],a);
    assert.equal(query('HasAttribute','System.SerializableAttribute'),1);
    assert.equal(count,1);
    assert.equal(call(property,'GetValue',item,owner).value,3);
    assert.throws(()=>call(property,'SetValue',item,owner,s.boxes.wrap(int,9)),/Read/);
    assert.equal(s.get(owner).units,3);
});

test('closed collections are discovered lazily, then reused through object references',()=>{
    const meta={kind:'array',container:array,value:int,shape};
    const {s,ref,call,at}=scene({$collections:{[array]:meta}});
    const has=()=>s.call(bags,'Exists',null,[],array);
    assert.equal(has(),0);
    const registered=s.call(bags,'GetPropertyBag',null,[],array);
    assert.equal(has(),1);
    const items=ref(s.boxes.tag([4,7],array)),out=ref(null);
    assert.equal(s.call(bags,'TryGetPropertyBagForValue',null,[items,out],'System.Object'),1);
    assert.equal(s.get(out),registered);
    assert.equal(at(registered,items,0,out,true),1);
    const slot=s.get(out);
    assert.throws(()=>call(property,'SetValue',slot,items,'3'),e=>e.$type==='System.InvalidOperationException');
    assert.equal(s.get(items)[0],4);
    call(property,'SetValue',slot,items,null);
    assert.equal(s.get(items)[0],0);
    call(property,'SetValue',slot,items,s.boxes.wrap(int,12));
    assert.deepEqual(s.get(items),[12,7]);
});

test('closed paths preserve dictionary entries, their read-only fields and the destination key',()=>{
    const declaration={container:dictionary,kind:'dictionary',value:pair,shape:[pair,1],key:[str,0],data:shape};
    const {s,ref,call}=scene({$collections:{[dictionary]:declaration}});
    const map=call(g+'Dictionary`2','.ctor',null),owner=ref(map);
    s.boxes.tag(map,dictionary);
    call(g+'Dictionary`2','Add',map,'jam',31);
    const route=s.panelData.path('["jam"]'),out=ref(null);
    const lookup=(op,key,argument,type)=>s.call(p+'PropertyContainer',op,null,[owner,key,argument],dictionary+'|'+type);
    assert.equal(lookup('TryGetValue',route,out,int),0);
    assert.equal(lookup('TryGetValue',route,out,'System.Object'),1);
    const boxed=s.get(out);
    assert.equal(s.boxes.name(boxed),pair);
    assert.equal(s.boxes.read(pair,boxed).Value,31);
    assert.equal(lookup('TryGetProperty',route,out,'System.Object'),1);
    assert.equal(call(p+'IProperty','get_Name',s.get(out)),'jam');
    const nested=s.panelData.path('["jam"].Value');
    assert.equal(lookup('TrySetValue',nested,10,int),0);
    assert.equal(lookup('TryGetValue',nested,out,int),1);
    assert.equal(s.get(out),31);
    assert.equal(lookup('TrySetValue',route,{Key:'bread',Value:7},pair),1);
    assert.equal(call(g+'Dictionary`2','get_Item',map,'jam'),31);
    assert.equal(call(g+'Dictionary`2','get_Item',map,'bread'),7);
});

test('paths compare typed keys and parts, even when their display strings match',()=>{
    const {s,call}=scene(),path=p+'PropertyPath',part=path+'Part';
    const make=key=>call(path,'FromKey',null,key);
    const key=make(s.boxes.wrap(int,5)),text=make('5');
    assert.equal(call(path,'ToString',key),'["5"]');
    assert.equal(call(path,'ToString',text),call(path,'ToString',key));
    assert.equal(call(path,'op_Equality',null,key,text),0);
    assert.equal(call(path,'Equals',key,make(s.boxes.wrap(int,5))),1);
    assert.equal(call(part,'GetHashCode',key.parts[0]),(2*397)^5);
    assert.equal(call(path,'GetHashCode',key),19*31+((2*397)^5));
    assert.equal(s.boxes.hash(s.boxes.wrap(path,text)),call(path,'GetHashCode',text));
    assert.equal(s.boxes.equal(s.boxes.wrap(path,key),s.boxes.wrap(path,text)),false);
    assert.throws(()=>call(part,'get_Name',key.parts[0]),/segment kind/i);
    assert.throws(()=>call(path,'Pop',null,s.panelData.path()),/length/);
});

test('path parsing handles spaces, literal keys, checked indices and invalid or incomplete segments',()=>{
    const {s}=scene(),parse=s.panelData.path;
    for(const [text,printed] of [['  ', ''],['  mail. rows.[ +04 ]. name ', 'mail.rows[4].name '],
        ['a["\\n"]','a["\\n"]'],['a["b.c"][""]','a["b.c"][""]'],['a[1].','a[1]'],
        ['[2147483647]','[2147483647]'],['[2][-0]','[2][0]']])assert.equal(parse(text).path,printed);
    for(const s of ['[-1]','..','[2]x','[2147483648]','[1.2]','["a" ]','[','["'])assert.throws(()=>parse(s),/bad path/);
});

test('a box stays the same reference when assigned to an object slot',()=>{
    const {s,ref}=scene(),slot=ref(null);
    for(const type of [pair,'System.Guid','Matrix4x4','Bounds','UI.Navigation']){
        const box=s.boxes.wrap(type,{$type:type,$struct:true});
        s.write(slot,box);
        assert.equal(s.get(slot),box);
        assert.equal(s.boxes.name(s.get(slot)),type);
    }
});

test('untyped list controllers do not imply indexed Unity.Properties access',()=>{
    let calls=0;
    const type='Game.Legacy',list={$type:type};
    const {s,ref}=scene({$sources:{[type]:{members:{}}},$listAccess:{[type]:{get_Count:0,get_Item:1}}},
        [()=>{calls++;return 1},()=>{calls++;return 29}]);
    for(const text of ['Count','[0]']){
        const out=ref(42);
        assert.equal(s.call(p+'PropertyContainer','TryGetValue',null,[ref(list),s.panelData.path(text),out],type+'|'+int),0);
        assert.equal(s.get(out),0);
    }
    assert.equal(calls,0);
    assert.equal(s.collections.indexed(list).get(0),29);
    assert.equal(calls,1);
});

test('a nested struct in object[] is reboxed on write without mutating other references',()=>{
    const object='System.Object',items=object+'[]',sku='Game.Stock';
    const types={$structs:{[sku]:true},$sources:{[sku]:{members:{units:{type:int,shape,field:true}}}},
        $collections:{[items]:{kind:'array',container:items,value:object,shape:[object,0]}}};
    const {s,ref}=scene(types),prev=s.boxes.toObject({$type:sku,$struct:true,units:9},[sku,1]);
    const a=[prev,prev],root=ref(a),out=ref(null);
    s.boxes.tag(a,items);
    const visit=(op,key,arg,dst)=>s.call(p+'PropertyContainer',op,null,[root,s.panelData.path(key),arg],[[items,0,items],dst]);
    assert.equal(visit('TrySetValue','[1].units',17,[int,1,int]),1);
    assert.equal(s.boxes.read(sku,a[1]).units,17);
    assert.equal(s.boxes.read(sku,a[0]).units,9);
    assert.equal(a[0],prev);
    assert.notEqual(a[1],prev);
    assert.equal(visit('TryGetValue','[1]',out,[object,0,object]),1);
    assert.equal(s.get(out),a[1]);
    assert.equal(visit('TrySetValue','[1]',7,['System.Int16',1,'System.Int16']),1);
    assert.equal(s.boxes.read('System.Int16',a[1]),7);
    assert.equal(visit('TryGetValue','[1]',out,[int,1,int]),0);
    assert.equal(visit('TrySetValue','[1]',null,[int,2,'System.Nullable`1<System.Int32>']),1);
    assert.equal(a[1],null);
});

test('property path visits run leaf getters, then write back enclosing properties from inside out',()=>{
    const parent='Game.Store',box='Game.Case';
    const calls=[],stock={$type:box,n:7},shop={$type:parent};
    const types={$sources:{[parent]:{members:{current:{get:0,set:1,type:box,shape:[box,0]},
        locked:{get:0,type:box,shape:[box,0]}}},[box]:{members:{
        mark:{get:2,set:3,type:int,shape},limit:{get:2,type:int,shape}}}}};
    const {s,ref}=scene(types,[()=>{calls.push('in');return stock},(r,[,v])=>{calls.push('out');assert.equal(v,stock)},
        (r,[o])=>{calls.push('read');return o.n},(r,[o,n])=>{calls.push('write');o.n=n}]);
    const run=(op,path,arg,expected,order)=>{
        calls.length=0;
        assert.equal(s.call(p+'PropertyContainer',op,null,[ref(shop),s.panelData.path(path),arg],parent+'|'+int),expected);
        assert.equal(calls.join('/'),order);
    };
    run('TryGetValue','current.mark',ref(0),1,'in/read');
    run('TrySetValue','current.mark',11,1,'in/read/write/out');
    assert.equal(stock.n,11);
    run('TrySetValue','current.limit',8,0,'in/read/out');
    run('TrySetValue','current.absent',2,0,'in/out');
    run('TrySetValue','locked.mark',13,1,'in/read/write');
    assert.equal(stock.n,13);
    run('TryGetProperty','current.mark',ref(null),1,'in/read/out');
    run('TryGetProperty','current.mark',ref(null),1,'in/read');
});
