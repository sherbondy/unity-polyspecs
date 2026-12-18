import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const scene=()=>polyScene({v:1,types:{},nodes:[],collections:true,values:true,
    comparisons:true,valueContracts:true,numbers:true,i64:true,civilTime:true,scheduling:true,managedText:true},[]);
const cls='System.Collections.Generic.';
const pair=p=>[p.x,p.y],point=p=>[...pair(p),p.z];
const queue=cls+'Queue`1',stack=cls+'Stack`1';
const dict=cls+'Dictionary`2';
const verifyType=type=>e=>e?.$type==='System.'+type&&e?.managed===true;

const set=cls+'HashSet`1',list=cls+'List`1';
const proxy=(s,type)=>function(op,x,...args){return s.collections.call(type,op,x,args,0,undefined,['System.Int32',-1])};

test('dictionary and set reuse freed slots in the same order as the Unity player',()=>{
    const s=scene(),book=proxy(s,dict),bag=proxy(s,set);
    for(const [call,asSet] of [[book,false],[bag,true]]){
        const x=call('.ctor',null);
        const order=()=>Array.from(s.collections.items(x),item=>asSet?item:item.Key);
        const add=k=>asSet?call('Add',x,k):call('Add',x,k,-k);
        const drop=k=>call('Remove',x,k);
        for(const k of [1,2,3,4,5,6])add(k);
        assert.equal(call('EnsureCapacity',x,0),7);
        for(const k of [2,5,3])drop(k);
        for(const k of [10,11,12])add(k);
        assert.deepEqual(order(),[1,12,10,4,11,6]);
        const it=call('GetEnumerator',x);
        assert.equal(call('EnsureCapacity',x,100),107);
        assert.equal(s.nextItem(it),1);
        for(const k of [1,12,10,4,11,6])drop(k);
        for(const k of [9,2,3])add(k);
        assert.deepEqual(order(),asSet?[9,2,3]:[3,2,9]);
        assert.throws(()=>s.nextItem(it),verifyType('InvalidOperationException'));
        const cursor=call('GetEnumerator',x);
        call('TrimExcess',x);
        assert.equal(call('EnsureCapacity',x,0),3);
        assert.equal(s.nextItem(cursor),1);
        call('Clear',x);
        const empty=call('GetEnumerator',x);
        call('TrimExcess',x);
        if(asSet)assert.throws(()=>s.nextItem(empty),verifyType('InvalidOperationException'));
        else assert.equal(s.nextItem(empty),0);
        assert.equal(call('EnsureCapacity',x,0),asSet?0:3);
        assert.throws(()=>call('EnsureCapacity',x,-1),verifyType('ArgumentOutOfRangeException'));
        assert.throws(()=>call('EnsureCapacity',x,1000001),verifyType('ArgumentOutOfRangeException'));
    }
});

test('key and value views are live and pair removal also checks the requested value',()=>{
    const s=scene(),call=proxy(s,dict),pairs=proxy(s,cls+'ICollection`1'),map=call('.ctor',null);
    const keys=call('get_Keys',map),values=call('get_Values',map);
    for(const Key of [3,7,5])pairs('Add',map,{Key,Value:1-Key});
    assert.equal(keys,call('get_Keys',map));
    assert.equal(values,call('get_Values',map));
    assert.equal(pairs('Remove',map,{Key:7,Value:7}),0);
    assert.equal(pairs('Contains',map,{Key:7,Value:-6}),1);
    assert.equal(pairs('Remove',map,{Key:7,Value:-6}),1);
    assert.throws(()=>pairs('Contains',keys,null),verifyType('ArgumentNullException'));
    call('set_Item',map,6,5);
    call('set_Item',map,3,4);
    assert.deepEqual(Array.from(s.collections.items(keys)),[3,6,5]);
    assert.deepEqual(Array.from(s.collections.items(values)),[4,5,-4]);
    assert.throws(()=>call('TrimExcess',map,2),verifyType('ArgumentOutOfRangeException'));
    const previous=call('GetEnumerator',map);
    call('set_Item',map,3,4);
    assert.throws(()=>s.nextItem(previous),verifyType('InvalidOperationException'));
    s.collections.restore([[1,7],[2,12]],'System.Int32',map);
    assert.deepEqual(Array.from(s.collections.items(keys)),[1,2]);
    assert.deepEqual(Array.from(s.collections.items(values)),[7,12]);
});

test('counted set copies allow an unused tail but protect the entire requested destination',()=>{
    const s=scene(),call=proxy(s,set),bag=call('.ctor',null,[5,1,2,1,4]);
    const buf=Array(6).fill(99);
    call('CopyTo',bag,buf,1,2);
    assert.deepEqual(buf,[99,5,1,99,99,99]);
    call('CopyTo',bag,buf,1,5);
    assert.deepEqual(buf,[99,5,1,2,4,99]);
    assert.throws(()=>call('CopyTo',bag,buf,1,6),verifyType('ArgumentException'));
    assert.throws(()=>call('CopyTo',bag,buf,1,-1),verifyType('ArgumentOutOfRangeException'));
    assert.throws(()=>call('CopyTo',bag,null),verifyType('ArgumentNullException'));
    const c=call('CreateSetComparer',null);
    assert.equal(s.comparisons.equal('set',c,bag,call('.ctor',null,[1,2,4,5])),true);
    assert.equal(s.comparisons.hash('set',c,bag),2);
});

test('set algebra preserves slots, return values and duplicate semantics for a set or arbitrary enumerable',()=>{
    const s=scene(),call=proxy(s,set),make=arr=>call('.ctor',null,arr),values=x=>Array.from(s.collections.items(x));
    const data=[4,0,2,4,6,2,9,7,6];
    const expected=[
        [32,1,31,3,33,5],[0,33,2,32,4,31],[33,1,32,3,31,5,6,9,7],[0,1,2,3,4,5,6,9,7,31,32,33]
    ];
    for(const rhs of [data,make(data)]){
        for(const [k,method] of ['ExceptWith','IntersectWith','SymmetricExceptWith','UnionWith'].entries()){
            const x=make([0,1,2,3,4,5]);
            assert.equal(call('Overlaps',x,rhs),1);
            assert.equal(call('IsSubsetOf',x,rhs),0);
            assert.equal(call('IsSupersetOf',x,rhs),0);
            call(method,x,rhs);
            for(const v of [31,32,33])call('Add',x,v);
            assert.deepEqual(values(x),k===2&&rhs!==data?[9,1,6,3,7,5,31,32,33]:expected[k]);
            assert.throws(()=>call(method,x,null),verifyType('ArgumentNullException'));
        }
    }
    const x=make([]);
    call('SymmetricExceptWith',x,data);
    assert.deepEqual(values(x),[4,0,2,6,9,7]);
    const step=call('GetEnumerator',x);
    call('IntersectWith',x,x);
    call('UnionWith',x,x);
    assert(s.nextItem(step));
    call('SymmetricExceptWith',x,x);
    assert.throws(()=>s.nextItem(step),verifyType('InvalidOperationException'));
    assert.deepEqual(values(x),[]);
    assert.equal(call('IsSubsetOf',x,data),1);
    assert.equal(call('IsProperSubsetOf',x,data),1);
    assert.equal(call('SetEquals',x,[]),1);
    assert.equal(call('IsProperSupersetOf',x,x),0);
});
