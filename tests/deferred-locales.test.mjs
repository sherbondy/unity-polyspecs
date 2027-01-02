import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
const ns='Unity.Localization.',cts='System.Threading.CancellationTokenSource';
function pending(){
    const s=polyScene({v:1,nodes:[],i64:true,guids:true,scheduling:true,awaitables:true,localization:{
        defer:true,project:'en',locales:[['en','English','',true],['fr','French','en',true]],
        shared:[{name:'Cards',title:'Cards',guid:'c000010000001222abcd2134ca000000',keys:[]}],
        tables:['en','fr'].map(locale=>({name:locale,locale,shared:0,entries:[],addresses:['Cards_'+locale]}))
    }},[]);
    const settings=(name,...args)=>s.call(ns+'LocalizationSettings',name,settingsObject,args);
    const settingsObject=s.call(ns+'LocalizationSettings','get_Instance',null,[]);
    const data=settings('get_ResourceDatabase'),ref={m_TableCollectionName:'Cards'};
    const table=token=>s.call(ns+'ResourceDatabase','GetTableAsync',data,[ref,null,token]);
    const get=(t,key)=>s.awaits.call(t.$type,key,t,[]);
    const read=t=>get(get(t,'GetAwaiter'),'GetResult');
    const subscribe=(t,fn)=>{
        const a=get(t,'GetAwaiter');
        s.awaits.call(a.$type,'OnCompleted',a,[{$nativeDelegate:fn}]);
    };
    const source=()=>s.call(cts,'.ctor',null,[]);
    return {s,settings,data,ref,table,read,subscribe,source};
}
test('Deferred readers resolve after the startup event in registration order with the current locale',()=>{
    const {settings,table,read,subscribe,s,data,ref}=pending();
    const a=table(),b=table(),events=[];
    assert.throws(()=>s.call(ns+'ResourceDatabase','GetTable',data,[ref,null]),/InitializeAsync/);
    assert(!settings('get_IsInitialized')&&!a.done&&!b.done);
    settings('add_InitializationCompleted',{$nativeDelegate:()=>{
        assert(settings('get_IsInitialized'));
        assert(!a.done&&!b.done);
        settings('set_SelectedLocale',settings('get_AvailableLocales')[1]);
        events.push('init');
    }});
    subscribe(a,()=>events.push('first '+read(a).name));
    subscribe(b,()=>events.push('second '+read(b).name));
    read(settings('InitializeAsync'));read(settings('InitializeAsync'));
    assert.deepEqual(events,['init','first fr','second fr']);
    assert.equal(read(table()).name,'fr');
    assert.throws(()=>read(a),/consumed/);
});
test('Canceling one reader does not release other waiters or retain token registrations',()=>{
    const {s,source,settings,table,read,subscribe}=pending();
    const a=source(),b=source();
    const token=s.call(cts,'get_Token',a,[]),other=s.call(cts,'get_Token',b,[]);
    const waiting=table(token),continued=table(other);
    let visits=0;
    subscribe(waiting,()=>visits++);
    s.call(cts,'Cancel',a,[]);
    const canceled=table(token);
    assert.equal(visits,1);
    assert.equal(waiting.done,true);assert.equal(continued.done,false);
    assert.throws(()=>read(waiting),/cancel/i);assert.throws(()=>read(canceled),/cancel/i);
    assert.equal(a.callbacks.size,0);
    read(settings('InitializeAsync'));
    assert.equal(read(continued).name,'en');assert.equal(visits,1);assert.equal(b.callbacks.size,0);
});
test('Stopping a scene severs suspended table callbacks',()=>{
    const {s,source,settings,table,read,subscribe}=pending();
    const a=source(),t=table(s.call(cts,'get_Token',a,[]));
    let fired=false;
    subscribe(t,()=>{fired=true});
    assert.equal(a.callbacks.size,1);
    s.awaits.close();assert.equal(a.callbacks.size,0);
    read(settings('InitializeAsync'));assert.equal(fired,false);
});

const baseGroup={name:'Item',title:'Item',guid:'c000010000001222abcd2134ca000000',
    keys:[[[61,2048],'Go',0,false],[[62,2048],'Stop',0,false]]};
const local=(index)=>({$local:index});
function dataGraph(hint){
    return {slots:[[local(0),local(1)],[local(2),local(1)],[]],$references:[
        {$type:ns+'VariantSelectorMetadata',m_Selector:local(3),m_Keys:['long','brief']},
        {$type:'Footnote',text:hint},
        {$type:ns+'VariantSelectorMetadata',m_Selector:local(3),m_Keys:['auto']},
        {$type:'Preference',owner:local(2),text:'long'}
    ]};
}
function localizedDatabase(shared=baseGroup,entries){
    const localization={project:'en',locales:[['en','English','',true]],shared:[shared],
        tables:[{name:'Home',locale:'en',shared:0,addresses:['Item_en'],metadata:entries,entries:[
            [[61,2048],'Go to the next stop',[['brief','Go']]],[[62,2048],'Stop']
        ]}]};
    const s=polyScene({v:1,nodes:[],i64:true,guids:true,scheduling:true,awaitables:true,localization},[]);
    const call=(value,op,...args)=>s.call(value.$type,op,value,args);
    const settings=s.call(ns+'LocalizationSettings','get_Instance',null,[]);
    const data=call(settings,'get_ResourceDatabase');
    const table=call(data,'GetTable',{m_TableCollectionName:'Item'},null);
    const group=table.m_SharedData;
    return {s,table,group,metadata:o=>o.m_Metadata};
}
test('table and row metadata keep selector aliases, cycles and separate managed hosts',()=>{
    const {s,table,group,metadata}=localizedDatabase({...baseGroup,metadata:dataGraph('collection')},dataGraph('locale'));
    const [first,second]=group.m_Entries;
    const go=table.m_Entries[0];
    assert.equal(go.m_SharedEntry,first);
    const a=metadata(group).m_Items,b=metadata(first).m_Items,c=metadata(table).m_Items;
    assert.equal(a[0].m_Selector,b[0].m_Selector);
    assert.equal(a[0].m_Selector.owner,b[0]);
    assert.deepEqual(Array.from(b[0].m_Keys),['auto']);
    assert.equal(a[1],b[1]);assert.equal(a[1].text,'collection');
    assert.equal(c[1],go.m_Metadata.m_Items[1]);assert.equal(c[1].text,'locale');
    assert.notEqual(c[0].m_Selector,a[0].m_Selector);
    a[0].m_Selector.text='brief';
    assert.equal(b[0].m_Selector.text,'brief');
    assert.equal(c[0].m_Selector.text,'long');
    assert.deepEqual(Array.from(metadata(second).m_Items),[]);
    assert.equal(go.m_Variants[0].m_Key,'brief');
});
test('unannotated tables start with independent writable metadata',()=>{
    const {table,group,metadata}=localizedDatabase();
    const [first,second]=group.m_Entries;
    metadata(first).m_Items.push({note:'first'});
    assert.deepEqual(Array.from(metadata(second).m_Items),[]);
    assert.deepEqual(Array.from(metadata(group).m_Items),[]);
    assert.deepEqual(Array.from(metadata(table).m_Items),[]);
    assert.equal(metadata(first).m_Items.length,1);
});
test('metadata cannot attach to a different translation after filtering or a broken reference',()=>{
    const data=dataGraph('broken');
    data.slots.pop();
    assert.throws(()=>localizedDatabase({...baseGroup,metadata:data}),/metadata/i);
    assert.throws(()=>localizedDatabase(baseGroup,{slots:[[],[local(7)],[]],$references:[]}),/managed reference/i);
});
