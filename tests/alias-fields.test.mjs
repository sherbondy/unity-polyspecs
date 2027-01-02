import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const scene=()=>polyScene({v:1,nodes:[],pointers:{},i64:true,buffers:true},[]);
const wide=[16,'Word',[],true], half=[8,'Pair',[],true];
const blank=()=>({$type:'Word',$struct:true});
const kind=name=>e=>e?.managed===true&&e.$type==='System.'+name+'Exception';

test('overlapping fields address the same bytes across typed views and nested aggregate copies',()=>{
    const s=scene(),m=s.pointers,value=blank();
    m.store(m.alias(value,wide,8),'Single',-2.5);
    assert.equal(m.load(m.alias(value,wide,8),'UInt32'),0xc0200000);
    const copy=s.val(value);
    const channel=m.load(m.alias(value,wide,8),half);
    m.store(m.alias(channel,half,0),'UInt16',0xaabb);
    assert.equal(m.load(m.alias(value,wide,8),'UInt32'),0xc0200000);
    m.store(m.alias(value,wide,8),half,channel);
    assert.equal(m.load(m.alias(value,wide,8),'UInt32'),0xc020aabb);
    assert.equal(m.load(m.alias(copy,wide,8),'UInt32'),0xc0200000);
    assert.equal(m.load(m.alias(value,wide,0),'UInt32'),0);
});

test('a retained field reference survives replacement of its local and writes through to a nested field',()=>{
    const s=scene(),m=s.pointers,locals=[blank()],owner=s.ref(locals,0);
    const lo=m.alias(owner,wide,0);
    const field=m.reference(m.alias(owner,wide,8),half);
    const inner=m.alias(field,half,4);
    assert.equal(m.compare('-',inner,lo),12);
    m.store(inner,'Single',4.25);
    assert.equal(m.load(m.alias(locals[0],wide,12),'Single'),4.25);
    s.write(owner,blank());
    assert.equal(m.load(inner,'Single'),0);
    m.store(inner,'Int32',-13);
    assert.equal(m.load(m.alias(locals[0],wide,12),'Int32'),-13);
});

test('array and stack field addresses preserve offsets, bounds and write permissions',()=>{
    const s=scene(),m=s.pointers,values=[blank(),blank()];
    const second=m.mark(s.ref(values,1),wide,true);
    const at=m.alias(second,wide,6);
    assert.equal(m.compare('-',at,m.array(values,wide)),22);
    m.store(at,'UInt16',0xbeef);
    assert.equal(m.load(m.alias(values[1],wide,6),'UInt16'),0xbeef);
    assert.equal(m.load(m.alias(values[0],wide,6),'UInt16'),0);
    const stack=m.stack(16),view=m.window(stack,16,true);
    assert.throws(()=>m.store(m.alias(view,wide,4),'Int32',2),kind('InvalidOperation'));
    assert.throws(()=>m.load(m.alias(stack,wide,15),'UInt32'));
    assert.throws(()=>m.alias(null,wide,0),kind('NullReference'));
    assert.throws(()=>m.alias(0,wide,2),kind('NullReference'));
    assert.throws(()=>m.alias(stack,wide,16));
    assert.throws(()=>m.alias(stack,wide,-1));
});

test('managed offset, identity and copy operations work on managed array references',()=>{
    const s=scene(),m=s.pointers,words=[2,4,8,16];
    const head=m.mark(s.ref(words,0),'Int32',true),at=(name,...args)=>m.managed(name,args,'Int32');
    const third=at('Add',head,2),last=at('AddByteOffset',head,12);
    assert.equal(at('AreSame',third,at('Subtract',last,1)),1);
    assert.equal(at('ByteOffset',last,head),-12);
    assert.equal(at('IsAddressLessThan',head,third),1);
    assert.equal(at('IsAddressGreaterThan',last,third),1);
    const ptr=at('AsPointer',third);
    at('Write',ptr,113);
    at('Copy',at('AsPointer',last),third);
    assert.equal(at('Read',ptr),113);
    assert.equal(words[3],113);
    const firstByte=m.managed('As',[third],'Int32','Byte');
    s.write(m.managed('Add',[firstByte,1],'Byte'),0x72);
    assert.deepEqual(words,[2,4,0x7271,113]);
    assert.throws(()=>s.get(at('Add',head,4)));
});

test('unaligned operations preserve their neighbors and check destination ranges',()=>{
    const m=scene().pointers,p=m.stack(19);
    const at=i=>m.add(p,i);
    m.managed('InitBlock',[p,0xab,19]);
    m.managed('WriteUnaligned',[at(1),-13],'Int32');
    m.managed('CopyBlockUnaligned',[at(14),at(1),4]);
    assert.equal(m.managed('ReadUnaligned',[at(14)],'Int32'),-13);
    assert.equal(m.load(p,'Byte'),0xab);
    assert.equal(m.load(at(18),'Byte'),0xab);
    assert.throws(()=>m.managed('WriteUnaligned',[at(16),14],'Int32'));
    assert.throws(()=>m.managed('CopyBlock',[m.window(p,4,true),at(6),4]));
    assert.throws(()=>m.managed('InitBlockUnaligned',[p,1,-1]));
    assert.throws(()=>m.managed('CopyBlockUnaligned',[at(18),p,2]));
});

test('a null byref can travel through arguments and returns but never be dereferenced',()=>{
    const s=scene(),m=s.pointers,none=m.managed('NullRef',[]);
    const returned=m.retype(m.argument(none,'Single'),'Single');
    assert.equal(m.managed('IsNullRef',[returned]),1);
    assert.equal(m.managed('IsNullRef',[m.managed('AsRef',[0],'Byte')]),1);
    assert.equal(m.managed('IsNullRef',[s.ref([0],0)]),0);
    assert.equal(m.managed('AreSame',[none,returned],'Single'),1);
    assert.equal(m.managed('AsPointer',[none],'Single'),0);
    assert.throws(()=>s.get(returned),kind('NullReference'));
    assert.throws(()=>s.write(returned,0),kind('NullReference'));
    assert.throws(()=>m.managed('Add',[none,1],'Int32'),kind('NullReference'));
});

test('managed object offsets remain whole array slots and never expose byte storage',()=>{
    const s=scene(),m=s.pointers,a=[{},{}],b=[{}];
    const at=(name,...args)=>m.managed(name,args,null,null,false,8);
    const first=s.ref(a,0,undefined,true),second=at('AddByteOffset',first,8);
    assert.equal(at('ByteOffset',second,first),-8);
    assert.equal(at('AreSame',second,s.ref(a,1,undefined,true)),1);
    assert.equal(at('IsAddressGreaterThan',second,first),1);
    s.write(second,b[0]);
    assert.equal(a[1],b[0]);
    assert.throws(()=>at('AddByteOffset',first,3),kind('NotSupported'));
    assert.throws(()=>at('Add',first,2),kind('IndexOutOfRange'));
    assert.throws(()=>at('ByteOffset',first,s.ref(b,0,undefined,true)),kind('NotSupported'));
});
