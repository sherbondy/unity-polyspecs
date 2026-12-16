import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';
import {verifyOrdering} from '../tools/ordering-evidence.mjs';

const scene=()=>polyScene({v:1,camera:1,types:{},rectArrays:true,ordering:true,
    comparisons:true,collections:true,valueContracts:true,nodes:[{id:1,camera:true}]},[]);

test('paired keys, delegates, ranges, bounds and exceptions agree with Unity',()=>{
    assert.equal(verifyOrdering(JSON.parse(readFileSync('Validation/simulator/ordering.json'))),0);
});

test('a range sort is a permutation of the exact input pairs and never moves its guards',()=>{
    const s=scene(),sort=s.ordering.sort;
    let seed=334;
    for(const size of [0,1,2,3,15,16,17,18,19,33,64,128,179,256]){
        for(let run=0;run<12;run++){
            const keys=Array.from({length:size+2},(_,i)=>i===0?-10:i===size+1?-11:
                run===0?size-i:run===1?1:(seed=(Math.imul(seed,1103515245)+12345)>>>0)%23);
            const original=keys.slice(),items=keys.map((_,i)=>i);
            sort(keys,items,1,size,(a,b)=>a-b);
            assert.equal(new Set(items).size,items.length);
            assert.deepEqual([items[0],items.at(-1)],[0,size+1]);
            for(let i=1;i<=size;i++){
                assert.equal(original[items[i]],keys[i]);
                if(i>1)assert(keys[i-1]<=keys[i]);
            }
        }
    }
});

test('managed comparison failures unwind with their cause, host faults escape unchanged',()=>{
    const s=scene(),sort=compare=>s.ordering.sort([1,2],null,0,2,compare);
    const cause=s.exception('in comparison','System.ArithmeticException');
    assert.throws(()=>sort(()=>{throw cause}),e=>e.$type==='System.InvalidOperationException'&&e.inner===cause);
    const fault=new Error('host');
    assert.throws(()=>sort(()=>{throw fault}),e=>e===fault);
    assert.throws(()=>s.ordering.call('FindIndex',[[3],0,2,{}],'System.Int32',0),
        e=>e.$type==='System.ArgumentOutOfRangeException');
});
