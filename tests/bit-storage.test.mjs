import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const native='Unity.Collections.NativeBitArray',raw='Unity.Collections.LowLevel.Unsafe.';
const unsafe=raw+'UnsafeBitArray';
function setup(type=native){
    const s=polyScene({v:1,nodes:[],types:{},buffers:true,i64:true,pointers:true,bitStorage:true,jobs:true,memoryViews:true},[]);
    const pair=n=>s.i64.make(Number(n&0xffffffffn),Number((n>>32n)&0xffffffffn));
    const call=(x,m,...args)=>s.bitStorage.call(x?.$type||type,m,x,args);
    return {s,p:s.pointers,pair,call};
}

for(const type of [native,unsafe])
test(type+' agrees with an independent bit vector across word boundaries and aliased copies',()=>{
    const {s,call,pair}=setup(type);
    const size=319,data=call(null,'.ctor',size,4,1),ref=Array(size).fill(0);
    let seed=1968157;
    function next(max){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return Math.floor(seed/4294967296*max);
    }
    for(let i=0;i<1200;i++){
        const n=next(64)+1,at=next(size-n+1),pos=next(size-n+1);
        switch(i%4){
            case 0:{
                const x=(BigInt(next(2**32))<<32n)|BigInt(next(2**32));
                call(data,'SetBits',at,pair(x),n);
                for(let j=0;j<n;j++)ref[at+j]=Number((x>>BigInt(j))&1n);
                break;
            }
            case 1:{
                const bit=next(2);
                call(data,'SetRange',at,bit,n);
                ref.fill(bit,at,at+n);
                break;
            }
            default:
                call(data,'Copy',at,pos,n);
                ref.copyWithin(at,pos,pos+n);
        }
        const from=next(127),len=next(size-from)+1;
        const span=ref.slice(from,from+len),ones=span.reduce((a,b)=>a+b);
        assert.equal(call(data,'CountBits',from,len),ones);
        assert.equal(call(data,'TestAll',from,len),+(ones===len));
        assert.equal(call(data,'TestAny',from,len),+(ones>0));
        assert.equal(call(data,'TestNone',from,len),+(ones===0));
        // Unity permits any valid contiguous run when there are multiple hits.
        const needed=next(Math.min(31,len))+1,result=call(data,'Find',from,len,needed);
        if(result===2147483647)assert.ok(!span.join('').includes('0'.repeat(needed)));
        else{
            assert.ok(result>=from&&result+needed<=from+len);
            assert.ok(ref.slice(result,result+needed).every(x=>!x));
        }
        const bits=BigInt('0b'+ref.slice(at,at+n).reverse().join(''));
        assert.equal(s.i64.string(call(data,'GetBits',at,n),true),String(bits));
    }
    assert.deepEqual(ref,ref.map((_,i)=>call(data,'IsSet',i)));
    call(data,'Dispose');
});

test('Native aliases follow growth, old ranges expire and borrowed storage survives disposal',()=>{
    const {s,p,call}=setup();
    const data=call(null,'.ctor',61,4,1),copy={...data};
    assert.equal(call(data,'get_Capacity'),64);
    call(data,'SetRange',0,true,61);
    const old=call(data,'AsReadOnly');
    call(copy,'Resize',130,1);
    assert.equal(call(data,'get_Length'),130);
    assert.equal(call(data,'get_Capacity'),192);
    assert.equal(call(data,'CountBits',0,130),61);
    assert.throws(()=>call(old,'IsSet',0),/released/);
    assert.throws(()=>call(data,'SetCapacity',129),/Capacity/);
    assert.throws(()=>call(data,'GetBits',68,63),/length/i);
    assert.throws(()=>call(data,'SetBits',0,0,65),/count/i);
    assert.throws(()=>call(data,'Find',-1,2),/count/i);
    assert.throws(()=>call(data,'Find',131,3),/count/i);
    assert.throws(()=>call(data,'Find',127,4,5),/length/i);
    assert.throws(()=>s.bitStorage.call(native,'AsNativeArray',data,[],'Byte'),/whole/);
    call(data,'Resize',1,1);
    call(data,'TrimExcess');
    assert.equal(call(data,'get_Capacity'),64);
    call(copy,'Dispose');
    assert.equal(call(data,'get_IsCreated'),0);
    const block=p.utility('Malloc',[16,8,4]);
    assert.throws(()=>call(null,'Borrow',block,13,1),/whole/);
    const view=call(null,'Borrow',block,16,1);
    assert.throws(()=>call(view,'Resize',129,1),/borrowed/);
    call(view,'SetRange',63,true,3);
    call(view,'Dispose');
    assert.deepEqual(Array.from(p.bytes(block,16)).slice(7,9),[128,3]);
    p.utility('Free',[block,4]);
});

for(const width of [32,64])
test(width+'-bit counters return the previous value, wrap and clamp without losing precision',()=>{
    const type=raw+'UnsafeAtomicCounter'+width;
    const {p,pair,call}=setup(type);
    const ptr=p.utility('Malloc',[width/8,width/8,4]),c=call(null,'.ctor',ptr);
    const max=(1n<<BigInt(width-1))-1n,min=-max-1n;
    const encode=width===64?pair:Number;
    const read=()=>p.load(ptr,'Int'+width);
    call(c,'Reset',encode(max-1n));
    assert.equal(String(call(c,'AddSat',encode(4n),encode(max))),String(max-1n));
    assert.equal(String(read()),String(max));
    assert.equal(String(call(c,'Add',encode(1n))),String(max));
    assert.equal(String(read()),String(min));
    assert.equal(String(call(c,'SubSat',encode(4n),encode(min+1n))),String(min));
    assert.equal(String(read()),String(min+1n));
    assert.equal(String(call(c,'Sub',encode(2n))),String(min+1n));
    assert.equal(String(read()),String(max));
    p.utility('Free',[ptr,4]);
    assert.throws(()=>call(c,'Add',1),/released/);
});
