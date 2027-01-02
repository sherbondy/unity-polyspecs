import assert from 'node:assert/strict';
import test from 'node:test';
import {polyScene} from '../tools/runtime.mjs';
import {checkShared} from '../tools/shared-storage.mjs';

test('Unity Burst shared storage agrees across dynamic contexts, aliases and signed and unsigned handles',()=>{
    assert.deepEqual(checkShared('Validation/Fixtures/shared-storage'),{frames:128,compared:513});
});

const make=()=>polyScene({v:1,nodes:[],pointers:{},i64:true,types:{$shared:{
    A:[12345,2147483647,123],B:[12346,2147483647,456],C:[12345,-2147483648,-502]
}}},[]);
const throws=name=>e=>e?.managed===true&&e.$type==='System.'+name+'Exception';

test('shared state preserves both 64-bit keys, across frame ends but never between players',()=>{
    const s=make(),store=s.shared;
    const [a,b,c]=['A','B','C'].map(type=>store.hash(type));
    assert.equal(store.hash('C',true),-502);
    // A and B are too close to distinguish after JS Number conversion.
    assert.equal(+s.i64.string(a,false),+s.i64.string(b,false));
    const ids=[a,b,c,0,-1,1],seen=new Set(),values=[];
    for(const k of ids)for(const v of ids){
        const cell=store.acquire('Int32',0,k,v),field=store.data(cell,'Int32');
        assert.equal(s.get(field),0);
        seen.add(store.pointer(cell));
        const score=seen.size*127;
        s.write(field,score);
        values.push([k,v,score]);
    }
    assert.equal(seen.size,ids.length**2);
    s.pointers.endFrame();
    for(const [k,v,value] of values)assert.equal(s.get(store.data(store.acquire('Int32',16,k,v),'Int32')),value);
    const other=make();
    assert.equal(other.get(other.shared.data(other.shared.acquire('Int32',16,a,b),'Int32')),0);
});

test('shared fields, copied handles and raw memory access agree and stay within their own block',()=>{
    const s=make(),m=s.shared,p=s.pointers;
    const pair=[8,'Pair',[['x',0,'Int32'],['y',4,'Int32']]];
    const addr=m.acquire(pair,16,41,18),copy=s.val(addr),raw=m.pointer(copy);
    const ref=m.data(addr,pair);
    s.write(ref,{x:7,y:-3});
    assert.equal(p.load(p.add(raw,4),'Int32'),-3);
    const snapshot=s.val(s.get(ref));
    p.store(raw,'Int32',21);
    assert.equal(s.get(m.data(copy,pair)).x,21);
    assert.equal(snapshot.x,7);
    s.get(ref).y=15;
    assert.equal(p.load(p.add(raw,4),'UInt32'),15);
    const view=m.acquire('Int64',0,41,18);
    assert.equal(raw,m.pointer(view));
    assert.equal(s.get(m.data(view,'Int64')),15*4294967296+21);
    assert.throws(()=>p.store(p.add(raw,6),'Int32',12),throws('IndexOutOfRange'));
    assert.throws(()=>p.utility('Free',[raw,4]),throws('InvalidOperation'));
    assert.throws(()=>m.acquire('Int32',0,41,18),throws('InvalidOperation'));
    assert.throws(()=>m.acquire('Int32',3,41,19),throws('Argument'));
    assert.throws(()=>m.data({},'Int32'),throws('NullReference'));
    assert.throws(()=>m.hash(null),throws('NullReference'));
    assert.throws(()=>m.hash('toString'),throws('TypeLoad'));
    assert.equal(m.pointer({}),0);
    assert.equal(s.get(ref).x,21);
});

test('native integer references preserve handle values without granting managed pointer access',()=>{
    const s=make(),p=s.pointers,m=s.shared;
    const record=m.acquire('Handle',0,23,1),address=m.pointer(record);
    const first=m.data(record,'Handle'),alias=m.data(s.val(record),'Handle');
    for(const value of [0,1,-1,-2147483648,2147483647,2147483648,4294967295]){
        p.store(first,null,value);
        assert.equal(p.load(alias,null),value);
        assert.equal(p.load(address,'Handle'),value);
        if(value){
            assert.throws(()=>p.load(address,'ManagedAddress'),throws('InvalidOperation'));
            assert.throws(()=>p.store(address,'ManagedAddress',value),throws('NotSupported'));
        }else assert.equal(p.load(address,'ManagedAddress'),0);
        assert.equal(p.load(first,null),value);
    }
    assert.throws(()=>p.load(address,null),throws('InvalidOperation'));
    assert.throws(()=>p.store(address,null,7),throws('InvalidOperation'));
    assert.throws(()=>m.acquire('Int32',0,23,1),throws('InvalidOperation'));
    const slot=p.utility('Malloc',[4,4,2]);
    p.store(address,'ManagedAddress',slot);
    assert.ok(p.compare('===',p.load(address,'ManagedAddress'),slot));
    p.endFrame();
    assert.throws(()=>p.load(address,'ManagedAddress'),throws('ObjectDisposed'));
    p.store(alias,null,1);
    assert.equal(p.load(first,null),1);
    assert.throws(()=>p.load(address,'ManagedAddress'),throws('InvalidOperation'));
});

test('shared allocations consume the same bounded heap as temporary memory',()=>{
    const s=make();
    const c=s.shared.acquire('UInt32',4,1,1);
    const remaining=s.pointers.utility('Malloc',[16*1024*1024-4,16,2]);
    assert.equal(s.shared.pointer(c),s.shared.pointer(s.shared.acquire('UInt32',4,1,1)));
    assert.throws(()=>s.shared.acquire('Byte',4,1,2),throws('OutOfMemory'));
    s.pointers.endFrame();
    assert.throws(()=>s.pointers.load(remaining,'Byte'),throws('ObjectDisposed'));
    assert.equal(s.get(s.shared.data(s.shared.acquire('Byte',4,1,2),'Byte')),0);
});
