import assert from 'node:assert/strict';
import {test} from 'node:test';
import {polyScene} from '../tools/runtime.mjs';

const scene=()=>polyScene({v:1,nodes:[],numerics:true,mathRandom:true,types:{}},[]);
const typed=type=>error=>error.$type==='System.'+type;
const invalid=typed('ArgumentException');

test('The player reports invalid seeds, indices and ranges without consuming a valid stream',()=>{
    const s=scene(),rng=(method,self,args=[],out='UInt32')=>s.numerics.call('Random',method,self,args,out,'UInt32');
    assert.throws(()=>rng('.ctor',null,[0]),invalid);
    assert.throws(()=>rng('CreateFromIndex',null,[0xffffffff]),invalid);
    assert.throws(()=>rng('CreateFromIndex',null,[-1]),invalid);
    const r=rng('.ctor',null,[427],'Random');
    assert.equal(r.state,110712721);
    const cases=[
        ['NextInt',[-1]],['NextInt',[2,1]],['NextUInt',[2,1]],
        ['NextInt3',[{x:9,y:9,z:-1}],'int3'],
        ['NextUInt4',[{x:0,y:3,z:7,w:8},{x:1,y:3,z:7,w:7}],'uint4']
    ];
    for(const [name,args,out] of cases){
        assert.throws(()=>rng(name,r,args,out),invalid);
        assert.equal(r.state,110712721);
    }
    assert.equal(rng('NextInt',r,[17,17],'Int32'),17);
    assert.equal(r.state,2701612324);
    rng('NextFloat',r,[2,-10],'Single');
    assert.equal(r.state,1071509077);
    assert.throws(()=>rng('InitState',r,[0]),invalid);
    assert.equal(r.state,0);
    assert.throws(()=>rng('NextBool',r),invalid);
    rng('InitState',r,[427]);
    assert.equal(r.state,110712721);
});

test('Invalid vector and matrix indices retain managed exception types',()=>{
    const s=scene(),n=s.numerics;
    const value={x:4,y:5,z:6};
    assert.throws(()=>n.call('int3','get_Item',value,[3],'Int32','Int32'),invalid);
    assert.throws(()=>n.call('int3','set_Item',value,[-1,42],'Void','Int32'),invalid);
    assert.deepEqual(value,{x:4,y:5,z:6});
    const matrix={c0:value,c1:value,c2:value};
    assert.throws(()=>n.call('int3x3','get_Item',matrix,[3],'int3','Int32'),invalid);
});

test('Signed remainder traps on MinValue divided by -1, including the final vector lane',()=>{
    const s=scene(),value={x:52,y:41,z:-2147483648};
    const rem=(type,x,y)=>s.numerics.call(type,'op_Modulus',null,[x,y],type,type);
    for(const remainder of [true,false]){
        assert.throws(()=>s.divide(value.z,-1,false,remainder),typed('OverflowException'));
        assert.throws(()=>s.divide(value.z,0,false,remainder),typed('DivideByZeroException'));
    }
    assert.throws(()=>rem('int3',value,-1),typed('OverflowException'));
    assert.throws(()=>rem('int3',value,{x:3,y:4,z:0}),typed('DivideByZeroException'));
    assert.equal(s.divide(-2,-1,true,true),4294967294);
    assert.equal(rem('uint3',value,-1).z,2147483648);
    assert.equal(rem('int3',value,3).z,-2);
});

test('Floating reductions keep numeric lanes and the player comparison for unordered vectors',()=>{
    const s=scene();
    const call=(name,x,out='Single')=>s.numerics.call('math',name,null,x,out,'float3');
    const value={x:NaN,y:7,z:-2};
    assert.equal(call('cmin',[value]),-2);
    assert.equal(call('cmax',[value]),7);
    for(const method of ['cmin','cmax'])assert(Number.isNaN(call(method,[{x:NaN,y:NaN,z:NaN}])));
    const normal={x:1,y:2,z:3};
    assert.equal(call('faceforward',[normal,value,normal],'float3').z,3);
    assert.equal(call('faceforward',[normal,normal,normal],'float3').z,-3);
});
