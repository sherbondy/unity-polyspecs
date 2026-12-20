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
