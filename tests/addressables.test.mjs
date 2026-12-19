import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const api='AddressableAssets.Addressables',ref='AddressableAssets.AssetReference';
const basic='ResourceManagement.AsyncOperations.AsyncOperationHandle',typed=basic+'`1';
const guid='c3d67b1f42f64cdebfa82df52efaf299';

function setup(version='2.7.6',program=[]){
    const doc={v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],addressablesVersion:version,
        nodes:[{id:1,name:'Shelf'},{id:2,name:'Parcel',prefab:true}],
        addresses:[{keys:['parcel',guid,'blue','__proto__'],dependencies:[0,1],types:['Object','GameObject'],
            asset:{$id:2,kind:'GameObject'}}]};
    const s=polyScene(doc,program);
    const frame=()=>s.tick(1/60);
    const load=(key='parcel',type='GameObject')=>s.call(api,'LoadAssetAsync',null,[key],type);
    const run=(h,name,...args)=>s.call(h.$type,name,h,args);
    const valid=h=>!!run(h,'IsValid');
    const release=h=>s.call(api,'Release',null,[h]);
    const drop=h=>s.call(api,'ReleaseInstance',null,[h]);
    const spawn=(track=true)=>s.call(api,'InstantiateAsync',null,['blue',s.component(s.map[1],'Transform'),false,track]);
    const result=h=>run(h,'get_Result');
    return {s,load,run,frame,release,drop,spawn,result,valid,empty:()=>assert.equal(s.addresses.count(),0)};
}

test('Addressables keys share a prefab, keep instances independent and retire handle generations',()=>{
    const {s,load,run,spawn,frame,result,valid,drop,release,empty}=setup();
    const a=load(),b=load('blue');
    assert.equal(run(a,'get_IsDone'),0);
    assert.equal(run(a,'get_PercentComplete'),0);
    assert.equal(run(a,'get_Status'),0);
    frame();
    assert.equal(run(a,'get_Status'),1);
    assert.equal(run(b,'get_PercentComplete'),1);
    assert.equal(result(a),result(b));
    release(a);
    assert.equal(valid(a),false);
    assert.ok(valid(b));
    const c=load(guid),d=load('__proto__'),e=s.val(c);
    assert.equal(run(c,'Equals',d),1);
    assert.equal(run(c,'get_IsDone'),1);
    assert.equal(result(d),result(b));
    run(c,'Release');
    assert.ok(!valid(c)&&valid(e));
    const t=spawn(),u=spawn(false);frame();
    const obj=result(t),second=result(u);
    assert.notEqual(obj,second);assert.notEqual(obj,result(e));
    assert.equal(obj.$node.parent,1);
    assert.equal(drop(second),0);
    assert.equal(drop(u),1);
    release(b);release(d);frame();
    assert.ok(!obj.$node.dead&&second.$node.dead);
    assert.equal(drop(obj),1);
    frame();
    assert.ok(!valid(t)&&!valid(u)&&!valid(e));
    assert.equal(drop(obj),0);
    empty();
    const fresh=load();frame();
    assert.ok(!valid(e)&&valid(fresh));
    release(result(fresh));empty();
});

test('Unavailable entries and mismatched types produce releasable failed operations',()=>{
    const {s,load,run,frame,result,valid,release,empty}=setup();
    for(const h of [load('missing'),load('parcel','Texture2D'),load('constructor'),
        s.call(api,'InstantiateAsync',null,['unknown',null,false,true])]){
        assert.ok(valid(h));frame();
        assert.equal(run(h,'get_Status'),2);
        assert.equal(result(h),null);
        assert.match(run(h,'get_OperationException').message,/local entry/);
        assert.equal(run(h,'get_PercentComplete'),1);
        release(h);
        assert.equal(run(h,'get_IsDone'),1);
        assert.equal(run(h,'WaitForCompletion'),null);
        assert.throws(()=>result(h),/invalid operation/);
    }
    const zero=s.zero(typed);
    assert.equal(valid(zero),false);
    assert.equal(run(zero,'get_IsDone'),1);
    empty();
});

test('Serialized references own one load and spawn independently tracked instances',()=>{
    const {s,run,frame,result,valid,empty}=setup();
    const item=s.decode({$address:guid,kind:ref});
    const x=name=>run(item,name);
    assert.equal(x('RuntimeKeyIsValid'),1);
    assert.equal(x('get_RuntimeKey'),guid);
    const load=()=>s.call(ref,'LoadAssetAsync',item,[],'GameObject');
    const h=load();assert.ok(valid(h)&&!valid(load()));
    const prefab=run(h,'WaitForCompletion');
    assert.equal(x('get_Asset'),prefab);
    const spawn=run(item,'InstantiateAsync',null,false);frame();
    x('ReleaseAsset');
    assert.equal(x('IsValid'),0);
    const child=result(spawn);
    assert.ok(child&&!child.$node.dead);
    run(item,'ReleaseInstance',child);frame();
    assert.ok(child.$node.dead);
    empty();
});

test('Typed, untyped and delayed callbacks preserve registration order and a release from a callback',()=>{
    const records=[];
    const {s,load,run,release,valid,frame,empty}=setup('2.7.6',[
        (_,args)=>records.push(args[0].$type),
        (_,args)=>{records.push('late');release(args[0])},
        (_,args)=>{assert.ok(valid(args[0]));records.push('destroyed')}
    ]);
    const h=load();
    const event={id:0};
    run(h,'add_Completed',event);
    run(h,'add_CompletedTypeless',event);
    run(h,'remove_CompletedTypeless',event);
    run(h,'add_Completed',event);
    run(h,'add_Completed',{id:1});
    run(h,'remove_Completed',{id:1});
    run(h,'add_Destroyed',{id:2});
    frame();
    assert.deepEqual(records,[typed,basic,typed]);
    const untyped=s.call(typed,'op_Implicit',null,[h]);
    assert.equal(untyped.$type,basic);
    assert.throws(()=>s.call(basic,'Convert',untyped,[],'Texture2D'),/Mismatched/);
    run(untyped,'add_Completed',{id:1});
    assert.equal(records.length,3);frame();
    assert.deepEqual(records,[typed,basic,typed,'late','destroyed']);
    assert.ok(!valid(h));empty();
});

test('Early release, synchronous completion and repeated spawn cycles retain no leases',()=>{
    const {s,load,release,spawn,run,frame,drop,empty}=setup();
    for(let i=0;i<100;i++){
        const h=load(),j=spawn();
        if(i%3===0)run(j,'WaitForCompletion');
        if(i%2)frame();
        release(h);
        assert.equal(drop(j),1);
        frame();frame();
        empty();
        assert.equal(s.nodes.filter(n=>!n.dead).length,2);
    }
});

const seq='System.Collections.IEnumerable',locs='System.Collections.Generic.IList`1';
const location='ResourceManagement.ResourceLocations.IResourceLocation';
const cb=f=>({$nativeDelegate:f});
function shelf(){
    const names=['Apple','Berry','Cedar'];
    const doc={v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],addressablesVersion:'4.2.0',
        scheduling:true,collections:true,tasks:true,awaitables:true,i64:true,valueContracts:true,
        nodes:[{id:1,name:'Root'},...names.map((name,i)=>({id:i+2,name,prefab:true}))],
        addresses:[['red','a','a-key'],['red','b','blue'],['blue','c']].map((keys,i)=>({
            keys,dependencies:[0,i+1],types:['GameObject','Object'],order:i,primary:names[i],
            asset:{$id:i+2,kind:'GameObject'}})).reverse()};
    const s=polyScene(doc,[]);
    const call=(name,args,kind='GameObject',p='',q='')=>s.call(api,name,null,args,kind,p,q);
    const run=(h,name,...args)=>h.$type.startsWith('Awaitable')?
        s.awaits.call(h.$type,name,h,args):s.call(h.$type,name,h,args);
    const locations=(keys,mode=1,type='GameObject')=>Array.isArray(keys)?
        call('LoadResourceLocationsAsync',[keys,mode,type],'',seq):call('LoadResourceLocationsAsync',[keys,type]);
    const batch=(keys,mode=1,f=null)=>call('LoadAssetsAsync',[keys,f,mode],'GameObject',seq);
    const release=h=>call('Release',[h]);
    const result=h=>run(h,'get_Result');
    const valid=h=>!!run(h,'IsValid');
    const frame=()=>s.tick(1/60);
    return {s,call,run,locations,batch,frame,result,valid,release,empty:()=>assert.equal(s.addresses.count(),0)};
}
const toNames=values=>Array.from(values,x=>x?.$node?.name??null);
test('Label queries preserve catalog order, deduplicate union and intersect aliases by asset identity',()=>{
    const {run,locations,frame,result,release,empty}=shelf();
    for(const [keys,mode,expected] of [
        [['unknown','blue','red'],0,['Berry','Cedar']],
        [['red','unknown','a','red','blue'],1,['Apple','Berry','Cedar']],
        [['blue','red'],1,['Berry','Cedar','Apple']],
        [['red','blue'],2,['Berry']],
        [['red','a-key'],2,['Apple']],
        [['red','unknown'],2,[]],[[],1,[]],['unknown',0,[]]
    ]){
        const h=locations(keys,mode);
        frame();
        assert.equal(run(h,'get_Status'),1);
        assert.deepEqual(Array.from(result(h),x=>run(x,'get_PrimaryKey')),expected);
        for(const row of result(h)){
            assert.equal(run(row,'get_ResourceType'),'GameObject');
            assert.equal(run(row,'get_HasDependencies'),0);
            assert.equal(run(row,'get_ProviderId'),'PolySpecs.Local');
            assert.match(run(row,'get_InternalId'),/^polyspecs:\/\/local\/\d+$/);
        }
        release(h);empty();
    }
    const wrong=locations('red',1,'TextAsset');
    frame();assert.equal(result(wrong).length,0);release(wrong);empty();
});
test('parallel batch operations preserve callbacks, optional parameters, tracking and location list order',()=>{
    const {s,call,run,locations,batch,frame,result,release,valid,empty}=shelf();
    const callbacks=[];
    const callback=cb(x=>callbacks.push(x.$node.name));
    const union=batch(['red','blue'],1,callback),intersection=batch(['blue','red'],2);
    const single=call('LoadAssetsAsync',['red',true,callback],'GameObject','System.String','System.Boolean');
    const all=locations(['red','blue']);
    run(union,'add_Completed',cb(h=>callbacks.push('Done '+result(h).length)));
    frame();
    assert.deepEqual(callbacks,['Apple','Berry','Cedar','Done 3','Apple','Berry']);
    assert.deepEqual(toNames(result(union)),['Apple','Berry','Cedar']);
    assert.deepEqual(toNames(result(intersection)),['Berry']);
    assert.equal(result(intersection)[0],result(single)[1]);
    const [a,b,c]=result(all);
    const request=call('LoadAssetsAsync',[[c,b,c],null,true],'GameObject',locs);
    release(all);
    const item=call('LoadAssetAsync',[a],'GameObject',location);
    const instance=call('InstantiateAsync',[b,s.component(s.map[1],'Transform'),false,true],'',location);
    frame();
    assert.deepEqual(toNames(result(request)),['Cedar','Berry','Cedar']);
    assert.equal(result(item),result(union)[0]);
    assert.equal(result(instance).$node.name,'Berry(Clone)');
    assert.equal(call('ReleaseInstance',[instance]),1);
    release(result(single));
    assert(!valid(single));
    for(const h of [union,request,intersection])release(h);
    assert(valid(item));
    release(item);frame();empty();
});
test('failed batches release dependencies or return null slots exactly where loading failed',()=>{
    const {call,run,locations,batch,frame,result,release,empty}=shelf();
    const find=locations('red');
    const [a,b]=run(find,'WaitForCompletion');
    const seen=[];
    const inputs=[a,null,b];
    for(const releaseOnFailure of [true,false]){
        const h=call('LoadAssetsAsync',[inputs,cb(v=>seen.push(v.$node.name)),releaseOnFailure],'GameObject',locs);
        const values=run(h,'WaitForCompletion');
        assert.equal(run(h,'get_Status'),2);
        assert(run(h,'get_OperationException'));
        if(releaseOnFailure)assert.equal(values,null);
        else assert.deepEqual(toNames(values),['Apple',null,'Berry']);
        release(h);
    }
    assert.deepEqual(seen,['Apple','Berry','Apple','Berry']);
    release(find);
    const missing=batch(['unknown'],0);
    frame();
    assert.equal(run(missing,'get_Status'),2);
    assert.equal(result(missing),null);
    release(missing);empty();
});
test('early releases, in-callback releases and reentrant batches keep the surviving child alive',()=>{
    const {call,run,batch,frame,result,release,valid,empty}=shelf();
    let follow;
    const early=batch(['red']);
    release(early);
    const live=batch(['red','blue'],1,cb(value=>{
        if(value.$node.name==='Berry')follow=call('LoadAssetAsync',['b']);
    }));
    run(live,'add_Completed',cb(h=>{
        assert.equal(result(h)[1],result(follow));
        release(h);
        assert(valid(h));
    }));
    frame();
    assert(!valid(early)&&!valid(live)&&valid(follow));
    assert.equal(result(follow).$node.name,'Berry');
    release(follow);frame();empty();
});
test('typed tasks, typeless tasks, awaiters, cancellation and automatic release can share a load',()=>{
    const {s,call,run,frame,valid,release,empty}=shelf();
    const h=call('LoadAssetAsync',['a']);
    const task=run(h,'get_Task');
    assert.equal(run(h,'get_Task'),task);
    const plain=s.call(typed,'op_Implicit',null,[h]);
    const second=run(plain,'get_Task');
    const waiter=run(h,'GetAwaiter');
    assert.equal(run(waiter,'get_IsCompleted'),0);
    const pending=s.tasks.call('System.Threading.Tasks.Task`1','get_IsCompleted',task,[],'',1);
    assert.equal(pending,0);
    frame();
    const asset=run(waiter,'GetResult');
    assert.equal(task.output,asset);
    assert.equal(second.output,asset);
    assert.equal(asset.$node.name,'Apple');
    assert.throws(()=>run(waiter,'GetResult'),/only be consumed once/);
    release(h);empty();
    const control=(action,owner)=>s.scheduling.call('System.Threading.CancellationTokenSource',action,owner,[]);
    for(const n of [0,1,2]){
        const source=control('.ctor',null),token=control('get_Token',source);
        const next=call('LoadAssetAsync',['blue']);
        const keep=call('LoadAssetAsync',['b']);
        if(n===0)control('Cancel',source);
        const wait=run(run(next,'ToAwaitable',token),'GetAwaiter');
        if(n===1)control('Cancel',source);
        frame();
        if(n===2){
            assert.equal(run(wait,'GetResult'),run(keep,'get_Result'));
            control('Cancel',source);
        }else assert.throws(()=>run(wait,'GetResult'),e=>e.$type==='System.OperationCanceledException');
        assert(valid(keep));
        release(keep);
        assert(!valid(next));
        control('Dispose',source);
        empty();
    }
    const auto=call('LoadAssetAsync',['c']);
    run(auto,'ReleaseHandleOnCompletion');
    const ready=run(auto,'GetAwaiter');
    frame();assert.equal(run(ready,'GetResult').$node.name,'Cedar');
    assert(!valid(auto));empty();
});
test('a failed await transfers ownership to the exception and an ordinary Task retains the failed result',()=>{
    const {call,run,frame,release,empty}=shelf();
    const h=call('LoadAssetAsync',['none']);
    const wait=run(h,'GetAwaiter'),task=run(h,'get_Task');
    frame();
    assert.equal(task.output,null);
    assert.throws(()=>run(wait,'GetResult'),error=>{
        assert.match(error.$type,/AsyncOperationHandleException/);
        const owned=run(error,'get_Handle');
        assert.equal(run(owned,'get_Status'),2);
        release(owned);
        return true;
    });
    empty();
});
test('the local locator answers type-filtered queries and reports no network bytes for embedded assets',()=>{
    const {s,call,run,frame,release,result,empty,valid}=shelf();
    const init=call('InitializeAsync',[false]);
    const catalog=run(init,'WaitForCompletion');
    const box={};
    const ptr={$ref:true,owner:box,key:'target'};
    assert.equal(run(catalog,'Locate','red','GameObject',ptr),1);
    assert.equal(box.target.length,2);
    assert.equal(run(catalog,'Locate','red','TextAsset',ptr),0);
    assert.equal(box.target,null);
    assert.equal(run(catalog,'get_AllLocations').length,3);
    assert.equal(call('get_ResourceLocators',[])[0],catalog);
    const size=call('GetDownloadSizeAsync',[['red','blue']],'',seq);
    const bad=call('GetDownloadSizeAsync',['unknown']);
    const down=call('DownloadDependenciesAsync',[['red','blue'],1,true],'',seq);
    assert.equal(run(run(size,'GetDownloadStatus'),'get_Percent'),0);
    frame();
    assert.equal(result(size),0);
    assert.equal(run(size,'get_Status'),1);
    assert.equal(run(bad,'get_Status'),2);
    assert.equal(run(run(size,'GetDownloadStatus'),'get_Percent'),1);
    assert(!valid(down));
    release(init);release(size);release(bad);empty();
});
