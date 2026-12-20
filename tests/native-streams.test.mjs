import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ns='Unity.Collections.',raw=ns+'LowLevel.Unsafe.';
const vector=[12,'Vector3',[['x',0,'Single'],['y',4,'Single'],['z',8,'Single']]];
const create=()=>polyScene({v:1,nodes:[],types:{},buffers:true,tables:true,pointers:true,memoryViews:true,
    nativeStreams:true,jobs:true,i64:true},[]);
function setup(type,n=4){
    const s=create(),p=s.pointers,b=s.buffers;
    const op=(x,name,args=[],shape,zero)=>s.nativeStreams.call(x?.$type??type,name,x,args,shape,zero);
    const stream=op(null,'.ctor',[n,4]),reader=op(stream,'AsReader'),writer=op(stream,'AsWriter');
    const begin=(x,i)=>op(x,'BeginForEachIndex',[i]),end=x=>op(x,'EndForEachIndex');
    return {s,p,b,op,stream,reader,writer,begin,end};
}
for(const type of [ns+'NativeStream',raw+'UnsafeStream']){
    test(type+' retains references through mixed-size records and independent reader copies',()=>{
        const {s,p,op,stream,reader,writer,begin,end}=setup(type);
        assert.equal(op(stream,'IsEmpty'),1);
        assert.throws(()=>begin(writer,-1));
        assert.throws(()=>begin(reader,4));
        assert.throws(()=>op(writer,'Write',[0],'Int32'));
        begin(writer,3);
        const pos=op(writer,'Allocate',[],vector);
        s.write(pos,{x:3.5,y:0,z:-1});
        assert.throws(()=>begin(reader,3));
        op(writer,'Write',[0x12345678],'UInt32');
        const ptr=op(writer,'Allocate',[4077]);
        assert.throws(()=>p.store(p.add(ptr,4076),'UInt16',42));
        p.store(p.add(ptr,4076),'Byte',255);
        end(writer);
        const previous=s.get(pos);
        previous.y=9;
        assert.throws(()=>begin(writer,3));
        assert.equal(begin(reader,2),0);
        assert.equal(op(reader,'get_RemainingItemCount'),0);
        end(reader);
        assert.equal(begin(reader,3),3);
        const copy=s.val(reader);
        assert.equal(op(reader,'Count'),3);
        assert.equal(s.get(op(reader,'Peek',[],vector)).y,9);
        assert.equal(op(reader,'get_RemainingItemCount'),3);
        const ref=op(reader,'Read',[],vector);
        assert.equal(s.get(ref).x,3.5);
        s.get(ref).x=4.5;
        assert.equal(s.get(pos).x,4.5);
        assert.equal(s.get(op(copy,'Read',[],vector)).x,4.5);
        const bare=type===ns+'NativeStream'?op(reader,'GetUnsafeReader'):s.val(reader);
        const cursor=op(bare,'get_State');
        assert.equal(s.get(op(bare,'Read',[],'UInt32')),0x12345678);
        op(bare,'set_State',[cursor]);
        assert.equal(op(bare,'get_RemainingItemCount'),2);
        assert.equal(s.get(op(bare,'Read',[],'UInt32')),0x12345678);
        assert.throws(()=>end(reader));
        assert.throws(()=>op(reader,'Read',[],'Byte'));
        assert.equal(s.get(op(reader,'Read',[],'UInt32')),0x12345678);
        assert.equal(p.load(p.add(op(reader,'ReadUnsafePtr',[4077]),4076),'Byte'),255);
        assert.throws(()=>op(reader,'Read',[],'Byte'));
        end(reader);
        assert.throws(()=>op(stream,'ToNativeArray',[4],'Int32',0));
        op(stream,'Dispose');
        assert.equal(op(stream,'get_IsCreated'),0);
        assert.throws(()=>begin(reader,0));
        assert.throws(()=>p.load(ptr,'Byte'));
        assert.throws(()=>s.get(pos).x);
        assert.throws(()=>previous.z);
    });

    test(type+' schedules by count and flattens in index order independent of producer order',()=>{
        const {s,p,b,op,stream,begin,end}=setup(type);
        op(stream,'Dispose');
        const owner={item:stream};
        const out=s.ref(owner,'item');
        for(const [id,length] of [['NativeList',4],['NativeArray',1],['NativeReference',1]]){
            const src=b.make(ns+id+'`1',length,4,0,4);
            if(id==='NativeList')b.call(src.$type,'Resize',src,[4]);else b.put(src,0,4);
            const job=op(null,'ScheduleConstruct',[out,src,s.jobs.done(0),4]);
            s.jobs.handle('Complete',job,[]);
            b.dispose(src);
            const tape=owner.item,other=s.val(tape);
            assert.equal(op(tape,'get_ForEachCount'),4);
            const headers=op(null,'GetUnsafeForEachCountPtr',[out]);
            assert.equal(p.load(headers,'Int32'),4);
            assert.throws(()=>p.store(headers,'Int32',77));
            let writers=[];
            for(const i of [3,1,0,2]){
                const w=op(tape,'AsWriter');
                writers.push(w);
                if(type===ns+'NativeStream'){
                    op(w,'PatchMinMaxRange',[i]);
                    assert.throws(()=>begin(w,(i+1)%4));
                }
                begin(w,i);
            }
            for(let i=0;i<1100;i++){
                for(const w of writers)op(w,'Write',[w.index*1100+i],'Int32');
            }
            writers.forEach(end);
            const arr=op(other,'ToNativeArray',[4],'Int32',0);
            assert.equal(op(other,'Count'),4400);
            op(tape,'Dispose',[s.jobs.done(0)]);
            assert.throws(()=>op(other,'Count'));
            assert.throws(()=>p.load(headers,'Int32'));
            assert.deepEqual(Array.from(b.toArray(arr)),Array.from({length:4400},(_,i)=>i));
            b.dispose(arr);
        }
    });
}

test('unsafe list and reference pointers share their owner and respect reallocation and read-only bounds',()=>{
    const s=create(),b=s.buffers,p=s.pointers;
    const list=ns+'NativeList`1',ref=ns+'NativeReference`1';
    const l=b.make(list,4,4,0,4);
    b.call(list,'Add',l,[73]);
    const ptr=p.utility('GetUnsafePtr',[l],'Int32');
    const ro=p.utility('GetUnsafeReadOnlyPtr',[l],'Int32');
    b.call(list,'Add',l,[44]);
    p.store(ptr,'Int32',92);
    assert.equal(b.get(l,0),92);
    assert.equal(p.load(ro,'Int32'),92);
    assert.throws(()=>p.store(ro,'Int32',133));
    b.call(list,'Resize',l,[250]);
    assert.throws(()=>p.load(ptr,'Int32'));
    assert.throws(()=>p.load(ro,'Int32'));
    const unit=b.make(ref,1,4,0,4);
    const dest=p.utility('GetUnsafePtrWithoutChecks',[unit],'Int32');
    p.store(dest,'Int32',18);
    assert.equal(b.call(ref,'get_Value',unit,[]),18);
    b.dispose(unit);
    assert.throws(()=>p.load(dest,'Int32'));
    b.dispose(l);
});

test('UnsafeQueue has shared writes, independent array results and no values after release',()=>{
    const s=create(),type=ns+'UnsafeQueue`1',b=s.buffers;
    const call=(x,k,...args)=>s.tables.call(x?.$type??type,k,x,args,0,4,'System.Int32');
    const q=call(null,'.ctor',4),w=call(q,'AsParallelWriter'),v=call(q,'AsReadOnly');
    const box={value:0};
    for(let i=0;i<257;i++)call(w,'Enqueue',i);
    assert.equal(call(v,'get_Count'),257);
    assert.equal(call(q,'TryDequeue',s.ref(box,'value')),1);
    assert.equal(box.value,0);
    const snapshot=call(q,'ToArray',4);
    for(let i=1;i<257;i++)assert.equal(call(q,'Dequeue'),i);
    assert.equal(call(q,'TryDequeue',s.ref(box,'value')),0);
    call(q,'Dispose');
    assert.equal(b.count(snapshot),256);
    assert.equal(b.get(snapshot,0),1);
    assert.throws(()=>call(w,'Enqueue',0));
    b.dispose(snapshot);
});

test('fixed strings and lists stay editable through refs, copies, nested records and raw bytes',()=>{
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,pointers:true,nativeStreams:true,i64:true,fixedValues:true},[]);
    const type=ns+'NativeStream',text=ns+'FixedString32Bytes',list=ns+'FixedList32Bytes`1',p=s.pointers;
    const textLayout=[32,text,[],false,[2,29,'Byte']],listLayout=[32,list,[],false,[4,7,'Int32']];
    const shape=[68,'Packet',[['id',0,'Int32'],['name',4,textLayout],['data',36,listLayout]]];
    const zero=s.fixedValues.zero;
    const x={id:128,name:zero(text,29,0,1),data:zero(list,7,0,4)};
    x.name.values.push(0xc2,0xa3);
    x.data.values.push(202,203);
    const m=p.stack(68);
    p.store(m,shape,x);
    const data=p.bytes(m,68);
    assert.deepEqual([...data.slice(4,9)],[2,0,194,163,0]);
    assert.deepEqual([...data.slice(36,48)],[2,0,0,0,202,0,0,0,203,0,0,0]);
    const copy=p.load(m,shape);
    assert.deepEqual([...copy.name.values],[194,163]);
    const addr=p.add(m,36);
    const ref=p.reference(addr,listLayout);
    s.fixedValues.call(list,'Add',ref,[123],'Int32');
    const slot=s.fixedValues.call(list,'ElementAt',ref,[2],'Int32');
    s.write(slot,88);
    assert.deepEqual([...p.load(m,shape).data.values],[202,203,88]);
    assert.deepEqual([...copy.data.values],[202,203]);
    const fp=p.reference(p.add(m,4),textLayout);
    s.fixedValues.call(ns+'FixedStringMethods','AppendRawByte',null,[fp,65],'FixedString32Bytes,Byte');
    assert.equal(s.fixedValues.call(text,'ToString',fp,[],''),'£A');
    p.store(addr,'UInt16',124);
    assert.throws(()=>s.get(ref));
    const tape=s.nativeStreams.call(type,'.ctor',null,[2,4]);
    const w=s.nativeStreams.call(type,'AsWriter',tape,[]);
    s.nativeStreams.call(w.$type,'BeginForEachIndex',w,[0]);
    const out=s.nativeStreams.call(w.$type,'Allocate',w,[],textLayout);
    s.write(out,x.name);
    s.fixedValues.call(text,'set_Item',out,[0,195],'Int32,Byte');
    s.nativeStreams.call(w.$type,'EndForEachIndex',w,[]);
    const result=s.nativeStreams.call(type,'ToNativeArray',tape,[4],textLayout,zero(text,29,0,1));
    assert.equal(s.fixedValues.call(text,'ToString',s.buffers.get(result,0),[],''),'ã');
    assert.equal(x.name.values[0],194);
});
