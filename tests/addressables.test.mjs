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
