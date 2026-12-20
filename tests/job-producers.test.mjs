import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.',list=ns+'NativeList`1',multi=ns+'NativeParallelMultiHashMap`2';
const raw=ns+'LowLevel.Unsafe.UnsafeList`1';
const header=[24,raw,[['Ptr',0,'Allocation'],['m_length',8,'Int32'],['m_capacity',12,'Int32'],['Allocator',16,'Int32']]];
const create=(methods=[])=>polyScene({v:1,nodes:[],types:{},buffers:true,pointers:true,memoryViews:true,
    nativeSort:true,collectionOps:true,bucketViews:true,tables:true,jobs:true,jobProducers:true,unsafeContainers:true,i64:true},methods);

test('A custom producer drains each range exactly once and cannot keep using a borrowed cursor',()=>{
    const runs=[],parts=[];
    let saved;
    const s=create([(s,[data,extra,patch,ranges,index])=>{
        const args=[ranges,index,s.ref(parts,0),s.ref(parts,1)];
        assert.equal(s.executingJob,true);
        assert.equal(s.get(ranges).TotalIterationCount,37);
        saved=args;
        s.get(data).counter++;
        while(s.jobProducers.call('GetWorkStealingRange',null,args))
            runs.push(parts.slice());
    }]);
    const op=(name,...args)=>s.jobProducers.call(name,null,args);
    const register=()=>s.jobProducers.call('CreateJobReflectionData',null,['Frame','Tick',{id:0,args:5}],2);
    const ref=register();
    assert.equal(ref,register());
    s.jobProducers.call('CheckReflectionDataCorrect',null,[ref],'Tick');
    assert.throws(()=>s.jobProducers.call('CheckReflectionDataCorrect',null,[ref],'Wrong'));
    const source={job:{$type:'Frame',$struct:true,counter:0}};
    const data=s.pointers.opaque(s.ref(source,'job'),'Frame');
    const params=op('.ctor',data,ref,s.jobs.done(0),1);
    const result=op('ScheduleParallelFor',params,37,8);
    assert.deepEqual(runs,[[0,8],[8,16],[16,24],[24,32],[32,37]]);
    assert.equal(source.job.counter,0);
    assert.equal(s.jobs.handle('get_IsCompleted',result,[]),1);
    assert.throws(()=>op('GetWorkStealingRange',...saved),/active/);
    assert.throws(()=>op('ScheduleParallelFor',params,37,0),/range/);
    assert.throws(()=>op('.ctor',data,ref+1,s.jobs.done(0),1),/registered/);
    assert.throws(()=>s.pointers.bytes(data,1),/outside/);
    assert.throws(()=>op('Schedule',{...params,JobDataPtr:s.pointers.opaque(s.ref(source,'job'),'Other')}),/match/);
    assert(!s.executingJob);
});

test('A throwing job restores the outer execution scope and invalidates its range',()=>{
    let view;
    const s=create([(s,args)=>{view=s.get(args[3]);throw Error('producer failed')}]);
    const op=(name,...args)=>s.jobProducers.call(name,null,args);
    const id=s.jobProducers.call('CreateJobReflectionData',null,['Item',{id:0,args:5}],1);
    const ptr=s.pointers.opaque(s.ref({x:{$struct:true}},'x'),'Item');
    const task=op('.ctor',ptr,id,s.jobs.done(0),0);
    assert.throws(()=>op('Schedule',task),/producer failed/);
    assert(!s.executingJob);
    assert.equal(view.active,false);
    assert.equal(op('get_JobWorkerCount'),0);
    assert.equal(op('get_ThreadIndexCount'),1);
    assert.throws(()=>op('set_JobWorkerCount',1));
});

test('Parallel hash buckets keep collisions separate from repeated-key links after slot reuse',()=>{
    const s=create(),p=s.pointers,table=s.tables;
    const x=table.call(multi,'.ctor',null,[5,4],0,4,'System.Int32',0,4);
    const call=(name,...args)=>table.call(multi,name,x,args);
    const get=()=>s.bucketViews(x,'Int32','Int32','Int32');
    const read=(ptr,i)=>p.load(p.add(ptr,i*4),'Int32');
    call('Add',1,15);call('Add',17,20);call('Add',1,18);
    let b=get();
    assert.equal(b.bucketCapacityMask,15);
    assert.equal(read(b.buckets,1),2);
    assert.equal(read(b.next,2),1);
    assert.equal(read(b.next,1),0);
    assert.equal(read(b.next,0),-1);
    assert.throws(()=>p.store(b.keys,'Int32',3),/read-only/);
    const out=[],args=[s.ref(out,0),s.ref(out,1)];
    assert.equal(call('TryGetFirstValue',1,...args),1);
    assert.deepEqual([out[0],out[1].slot],[18,2]);
    assert.equal(call('TryGetNextValue',...args),1);
    assert.deepEqual([out[0],out[1].slot],[15,0]);
    p.store(b.values,'Int32',60);
    assert.equal(call('TryGetFirstValue',1,...args),1);
    assert.equal(call('TryGetNextValue',...args),1);
    assert.equal(out[0],60);
    call('Remove',17);call('Add',33,10);
    assert.throws(()=>read(b.buckets,1),/stale/);
    b=get();
    assert.equal(read(b.buckets,1),1);
    assert.equal(read(b.next,1),2);
    assert.equal(read(b.keys,1),33);
    table.dispose(x);
    assert.throws(()=>read(b.buckets,1),/disposed/);
});

test('A shared list header follows reallocation, old data pointers expire, and ref arguments write through',()=>{
    const s=create(),p=s.pointers,b=s.buffers,api=s.unsafeContainers;
    const x=b.make(list,1,4,0,4);
    const alias=api.native('GetUnsafeList',x,[],'Int32');
    const unsafe=(name,...args)=>api.call(raw,name,alias,args,'Int32',0,header);
    const writer=api.native('AsParallelWriter',x,[],'Int32');
    assert.equal(writer.ListData,alias);
    api.native('AddNoResize',writer,[123],'Int32');
    const old=p.receiver(alias,header).Ptr;
    const reference=p.argument(old,'Int32');
    s.write(reference,17);
    assert.equal(b.get(x,0),17);
    for(let i=1;i<36;i++)unsafe('Add',i);
    assert.throws(()=>p.load(old,'Int32'),/stale/);
    assert.equal(p.load(p.add(alias,8),'Int32'),36);
    const other=p.argument(alias,header);
    assert.equal(s.collectionOps('ArraysEqual',[x,other],'Int32'),1);
    s.write(unsafe('ElementAt',1),55);
    assert.equal(b.get(x,1),55);
    b.dispose(x);
    assert.throws(()=>unsafe('get_Length'),/disposed/);
    assert.throws(()=>s.collectionOps('ArraysEqual',[x,other],'Int32'),/disposed/);
});

test('Eager and deferred sort jobs capture the comparer by value and resolve the right length',()=>{
    const s=create([(s,[c,a,b])=>c.sign*(a-b)]),b=s.buffers;
    const x=b.make(list,1,4,0,4);
    for(const n of [3,1,6])b.call(list,'Add',x,[n]);
    const cmp={$type:'Order',$struct:true,sign:-1};
    const f=(op,target,...args)=>s.nativeSort(op,target,args,'System.Int32',0,'Int32',true);
    const eager=f('SortJob',null,x,cmp),later=f('SortJobDefer',null,x,cmp);
    cmp.sign=1;
    b.call(list,'Add',x,[4]);
    assert.throws(()=>f('Schedule',eager),/stale/);
    f('Schedule',later);
    assert.deepEqual(Array.from(b.toArray(x)),[6,4,3,1]);
    assert.equal(f('BinarySearch',null,x,4,later.Comp),1);
    b.dispose(x);
});
