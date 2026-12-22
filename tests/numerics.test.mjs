import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyScene} from '../tools/runtime.mjs';
import {requireComparison} from '../tools/simulator-receipt.mjs';

const reference=slug=>JSON.parse(readFileSync(new URL('../Validation/Fixtures/'+slug+'/reference.json',import.meta.url)));
const close=(got,want,eps=1e-5)=>assert(Math.abs(got-want)<=eps,'Expected '+want+', got '+got);

test('Unity matrices, swizzles, transforms and twelve cube poses match the exported program',()=>{
    const key='../Validation/Fixtures/numeric',ref=reference('numeric');
    assert.equal(ref.facts.length,178);
    for(const hz of [15,30,60,90,120]){
        const app=play(key);app.tick(3,1/hz);
        const probe=app.script('NumericProbe');
        assert.equal(probe.used,ref.facts.length);
        ref.facts.forEach((x,i)=>close(probe.facts[i],x));
        const children=app.state.childNodes(probe.$node);
        assert.equal(children.length,12);
        children.forEach((n,i)=>{
            assert(n.visible&&n.components.MeshRenderer);
            for(const [j,k] of ['x','y','z'].entries())close(n.p[k],ref.facts[142+i*3+j]);
        });
    }
});

function math(){
    const state=polyScene({v:1,nodes:[],numerics:true,rotations:true,types:{}},[]);
    const call=(name,args,out,first)=>state.numerics.call('math',name,null,args,out,first);
    return {state,call};
}

test('C# row-vector multiplication and column-vector multiplication use different axes',()=>{
    const {state:s,call}=math();
    const matrix=call('float3x2',[1,2,3,4,5,6],'float3x2','Single');
    const a=call('mul',[s.v(2,-1,3),matrix],'float2','float3');
    assert.deepEqual([a.x,a.y],[14,18]);
    const b=call('mul',[matrix,s.v2(-2,3)],'float3','float3x2');
    assert.deepEqual([b.x,b.y,b.z],[4,6,8]);
    const m=s.val(matrix),c=s.numerics.call('float3x2','get_Item',m,[1],'float3','Int32');
    s.write(c,s.v(0,0,12));
    assert.equal(m.c1.z,12);
    assert.equal(matrix.c1.z,6);
    assert.throws(()=>s.numerics.call('float3x2','get_Item',m,[2],'float3','Int32'),e=>
        e.$type==='System.ArgumentException'&&e.message==='index must be between[0...1]');
});

test('Every valid swizzle is a value copy and simultaneous writes preserve the original lanes',()=>{
    const {state:s}=math();
    const types=JSON.parse(readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/bindings.json',import.meta.url)));
    let count=0;
    for(const [key,calls] of Object.entries(types))if(key.startsWith('Unity.Mathematics.')){
        const t=key.split('.').at(-1);
        for(const method of calls.split(' '))if(/^(get|set)_[xyzw]{2,4}$/.test(method)){
            const x=s.q(1,2,3,4),lanes=method.slice(4).split('');
            const y=s.numerics.call(t,method,x,[s.q(8,7,6,5)],t,'');
            if(method.startsWith('get')){
                lanes.forEach((k,i)=>assert.equal(y['xyzw'[i]],x[k]));
                y.x=0;
                assert.equal(x.x,1);
            }else{
                assert.equal(new Set(lanes).size,lanes.length);
                lanes.forEach((k,i)=>assert.equal(x[k],8-i));
            }
            count++;
        }
    }
    assert.equal(count,2775);
});

test('All six Euler orders round-trip in radians, including outside the primary octant',()=>{
    const {state:s,call}=math();
    for(const order of ['XYZ','XZY','YXZ','YZX','ZXY','ZYX']){
        const make=p=>s.numerics.call('quaternion','Euler'+order,null,[p],'quaternion','float3');
        for(const a of [s.v(.29,-.6,.4),s.v(-1.1,1.22,2.74),s.v(-2.71,-2.37,1.4)]){
            const q=make(a),r=make(call('Euler'+order,[q],'float3','quaternion'));
            close(Math.abs(call('dot',[q,r],'Single','quaternion')),1);
        }
    }
});

test('Unsigned products keep low bits and safe normalization uses the provided fallback',()=>{
    const {state:s,call}=math();
    const x=s.v2(4294967291,4294967293);
    const y=s.numerics.call('uint2','op_Multiply',null,[x,x],'uint2','uint2');
    assert.deepEqual([y.x,y.y],[25,9]);
    const zero=s.v(),fallback=s.v(1,2,3);
    const normalized=call('normalizesafe',[zero,fallback],'float3','float3');
    assert.equal(normalized.z,3);
    normalized.z=5;
    assert.equal(fallback.z,3);
    assert.equal(call('asuint',[Math.fround(-0)],'UInt32','Single'),2147483648);
    assert.equal(polyScene({v:1,nodes:[]},[]).numerics,undefined);
});

test('Engine and Mathematics conversions copy all lanes in either declaration order',()=>{
    const s=polyScene({v:1,nodes:[],values:true,numerics:true,rotations:true,types:{}},[]);
    const roundTrip=(engine,numeric,input,check)=>{
        for(const owner of [engine,numeric]){
            const convert=(value,to,from)=>s.numerics.call(owner,'op_Implicit',null,[value],to,from);
            const converted=convert(input,numeric,engine);
            check(converted);
            const original=convert(converted,engine,numeric);
            assert.deepEqual({...original},input);
            assert.notEqual(converted,input);
            assert.notEqual(original,input);
            (converted.c0??converted.value??converted).x=99;
            assert.deepEqual({...original},input);
        }
    };
    for(const [engine,numeric,lanes] of [
        ['Vector2','float2',{x:-0,y:0.125}],
        ['Vector3','float3',{x:-3.5,y:42,z:-0}],
        ['Vector4','float4',{x:0,y:0.5,z:1,w:0}],
        ['Vector2Int','int2',{x:-2147483648,y:2147483647}],
        ['Vector3Int','int3',{x:-16777217,y:123456789,z:2147483647}]
    ])roundTrip(engine,numeric,lanes,v=>assert.deepEqual({...v},lanes));
    const raw={x:-1.25,y:2,z:0.75,w:-0.25};
    roundTrip('Quaternion','quaternion',raw,q=>assert.deepEqual({...q.value},raw));
    const matrix={$type:'Matrix4x4'};
    for(let i=0;i<4;i++)for(let j=0;j<4;j++)matrix['m'+i+j]=10*i+j+.25;
    roundTrip('Matrix4x4','float4x4',matrix,m=>{
        for(let i=0;i<4;i++)for(let j=0;j<4;j++)assert.equal(m['c'+j]['xyzw'[i]],matrix['m'+i+j]);
    });
});

test('The installed Unity 6.7 SDK preserves engine values and hash results through emitted calls',()=>{
    const read=name=>JSON.parse(readFileSync(new URL('../Validation/'+name+'.json',import.meta.url)));
    const reference=read('Fixtures/conversion/reference');
    assert.match(reference.unity,/^6000\.7\./);
    assert.equal(reference.scalars.length,58);
    assert.deepEqual(reference.scalars.slice(26,42),[1,-5,9,13,2,6,-10,14,3,7,11,-15,4,8,12,16]);
    assert.deepEqual(reference.scalars.slice(42),reference.scalars.slice(26,42));
    assert.deepEqual(reference.cells,[-2147483648,2147483647,-2147483648,2147483647,
        -16777217,123456789,2147483647,-16777217,123456789,2147483647]);
    assert.equal(reference.hashes.length,4);
    for(const hz of [30,60,90]){
        const p=play('../Validation/Fixtures/conversion'),trial=p.script('ConversionTrial');
        assert.deepEqual(Object.keys(p.state.doc.numericHashes).sort(),['int3','int3Wide']);
        p.tick(8,1/hz);
        assert.equal(trial.count,58);
        for(const key of ['scalars','cells','hashes'])assert.deepEqual(Array.from(trial[key]),reference[key]);
        assert(!p.logs?.some(s=>/FAULT|Exception/.test(s)));
    }
    const receipt=requireComparison(read('simulator/conversion'),'conversion','conversion');
    assert.equal(receipt.unity,reference.unity);
    assert(receipt.checkpoints.includes('Mathematics | 14 conversions and 72 values matched Unity PASS'));
});
