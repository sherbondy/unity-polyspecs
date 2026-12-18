import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const source=file=>readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/'+file+'.js',import.meta.url),'utf8');
const module=(file,name,...dependencies)=>Function([...dependencies,file].map(source).join('\n')+';return '+name)();
const M=module('math','polyMath')(),create=module('arValues','polyARValues');
const index=module('anchorIndex','polyAnchorIndex','persistent');
function setup(){
    const S={get:x=>x,adapter:{random:randomBytes},exception:(msg,name)=>Object.assign(Error(msg),{name}),
        array:(n,zero)=>Array.from({length:n},()=>M.copy(zero))};
    S.i64=module('int64','polyInt64')();
    S.guids=module('guids','polyGuids')(S);
    S.buffers=module('buffers','polyBuffers')(M,S);
    return {S,V:create(M,S)};
}
test('trackable IDs keep unsigned bits, .NET Guid order and the mixed-endian byte representation',()=>{
    const {S,V}=setup();
    const expected='76543210-ba98-fedc-fffe-fdfcfbfaf9f8';
    const raw=Buffer.from('1032547698badcfefffefdfcfbfaf9f8','hex');
    const uuid=V.fromGuid(S.guids.parse(expected));
    assert.equal(V.compose(uuid).id,expected);
    assert.equal(V.format(uuid),'FEDCBA9876543210-F8F9FAFBFCFDFEFF');
    const call=(type,op,x,...args)=>V.call(type,op,x,args);
    const converted=call(V.track,'op_Implicit',null,uuid);
    assert(V.equal(uuid,call(V.saved,'op_Implicit',null,converted)));
    assert(!V.equal(uuid,converted));
    const data=call(V.saved,'AsByteNativeArray',uuid,2);
    assert.deepEqual(Buffer.from(S.buffers.toArray(data)),raw);
    assert.equal(call(V.saved,'ToString',uuid,'D'),expected);
    for(const input of [null,'',' ab','0000000000000000:0000000000000000','0000000000000000-000000000000000Z'])
        assert.throws(()=>V.parseId(input));
    for(let i=0;i<192;i++){
        const id=i<4?['0000000000000000-0000000000000000','FFFFFFFFFFFFFFFF-FFFFFFFFFFFFFFFF',
            '8000000000000000-7fffffffffffffff','001fffffffffffff-0020000000000000'][i]:randomBytes(16).toString('hex').replace(/^(.{16})/,'$1-');
        const a=V.parseId(id),b=V.guid(a.subId1,a.subId2);
        assert.equal(V.format(a),id.toUpperCase());
        assert.equal(V.format(b),id.toUpperCase());
        assert(V.equal(V.fromGuid(V.compose(b)),b));
        const words=id.split('-').map(v=>BigInt('0x'+v));
        const hashes=words.map(v=>Number(BigInt.asIntN(32,v^(v>>32n))));
        assert.equal(V.hash(a),Math.imul(hashes[0],486187739)+hashes[1]|0);
        assert(V.equal(a,V.parseId(V.format(a))));
    }
});
test('a native error, a boolean failure and a provider status remain distinct',()=>{
    const {V}=setup();
    const make=(param,arg)=>V.call(V.statusType,'.ctor',null,[arg],'',param);
    const native=make('System.Int32',-5),failed=make('System.Boolean',0);
    const invalid=make('XR.ARSubsystems.XRResultStatus+StatusCode',-5);
    assert.equal(V.format(native),'(PlatformError, -5)');
    assert.equal(V.format(invalid),'(ValidationFailure)');
    assert.equal(V.format(failed),'(UnknownError)');
    assert(V.equal(failed,V.status(-2)));
    assert(V.equal(V.result(invalid,null),invalid));
    assert(!V.equal(V.result(0,null),V.status()));
    for(let i=-9;i<=1;i++){
        const status=V.status(i);
        for(const [method,expected] of [['IsSuccess',i>=0],['IsError',i<0],['IsUnqualifiedSuccess',i===0],['HasNativeStatusCode',Math.abs(i)===1]])
            assert.equal(V.call(V.statusType,method,status,[]),+expected);
    }
});
function database(){
    const {S,V}=setup(),data=new Map(),saved=new Set();
    const counts={save:0,resolve:0,release:0,erase:0};
    const store={has:key=>data.has(key),getAllKeys:()=>Array.from(data.keys()),getString:key=>data.get(key),
        remove:key=>data.delete(key),putString:(k,v)=>data.set(k,v)};
    const driver={
        async save(handle){saved.add(handle.id);counts.save++},
        async resolve(id){counts.resolve++;if(!saved.has(id))throw Error('Missing');return {id}},
        async erase(id){counts.erase++;assert(saved.delete(id))},
        release(){counts.release++}
    };
    S.adapter.store=store;
    return {S,V,driver,counts,store,data,saved,run:()=>index(S,V,driver)};
}
test('anchor metadata survives restart, deduplicates concurrent saves and leaves unrelated storage untouched',async()=>{
    const {V,counts,run,store,data,saved}=database(),a=run();
    const item={id:'native:room-one'},other={id:'space-other'};
    store.putString('level','12');
    const [first,second,third]=await Promise.all([a.save(item),a.save(item),a.save(other)]);
    assert(V.equal(first,second));assert(!V.equal(second,third));
    assert.equal(counts.save,2);
    assert.equal((await a.list()).length,2);
    a.close();
    const b=run();
    await assert.rejects(a.list(),e=>e.code===-4);
    assert.deepEqual(await b.load(first),item);
    await b.erase(first);
    await assert.rejects(b.load(first),e=>e.code===-7);
    assert.deepEqual(await b.load(third),other);
    assert.equal(counts.erase,1);assert.equal(saved.size,1);
    assert.equal(data.get('level'),'12');assert.equal(data.size,2);
});
test('reserve space before native save, handle interrupted commits and keep provider failures retryable',async()=>{
    const {V,driver,store,data,counts,run}=database();
    const d=run(),original=store.putString,save=driver.save,erase=driver.erase;
    store.putString=()=>{};
    await assert.rejects(d.save({id:'fail'}),e=>e.code===-9);
    assert.equal(counts.save,0);
    store.putString=original;
    driver.save=async()=>{throw Error('Denied')};
    await assert.rejects(d.save({id:'retry'}));
    assert.equal(data.size,0);
    driver.save=save;
    store.putString=(k,v)=>{if(v.startsWith('1'))throw Error('Interrupted');original(k,v)};
    await assert.rejects(d.save({id:'restored'}),e=>e.code===-9);
    d.close();
    store.putString=original;
    const next=run(),all=await next.list();
    assert.equal(all.length,1);
    assert.equal(counts.release,1);
    driver.erase=async()=>{throw Error('Busy')};
    await assert.rejects(next.erase(all[0]));
    assert(V.equal((await next.list())[0],all[0]));
    driver.erase=erase;
    await next.erase(all[0]);
    assert.deepEqual(await next.list(),[]);
});
test('quota callback rolls back the reservation before native save and restores the prior handler',async()=>{
    const {store,data,counts,run}=database();
    const a=run(),put=store.putString;
    let over=true;
    const original=()=>assert.fail('Reservation should use its own quota handler');
    store.putString=(k,v)=>{put(k,v);if(over)store.onStoreFull()};
    store.onStoreFull=original;
    store.getMaxSizeInBytes=()=>1024;
    store.getSizeInBytes=()=>120;
    await assert.rejects(a.save({id:'table'}),e=>e.code===-9);
    assert.equal(store.onStoreFull,original);
    assert.equal(data.size,0);
    assert.equal(counts.save,0);
    over=false;
    await a.save({id:'table'});
    assert.equal(store.onStoreFull,original);
    assert.equal((await a.list()).length,1);
    assert.equal(counts.save,1);
});
