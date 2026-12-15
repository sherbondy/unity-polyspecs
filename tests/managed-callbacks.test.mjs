import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const run=(bad,host={},method='Update')=>{
    const counter={frames:0};
    const doc={v:1,nodes:[{id:1,scripts:[{type:'Example.Emitter',fields:{}},{type:'Example.Counter',fields:{}}]}],
        symbols:['Example.Emitter.'+method,'Example.Counter.Update','Example.Inner.Throw'],
        types:{'Example.Emitter':{[method]:0},'Example.Counter':{Update:1}}};
    const state=polyScene(doc,[bad,()=>counter.frames++,s=>s.nullCall()],host);
    return {state,counter};
};

test('a managed exception exits the current callback, leaves sibling events runnable and is counted on every frame',()=>{
    const reports=[];
    const {state,counter}=run(s=>s.run(2,[]),{unhandled:r=>reports.push(r)});
    for(let n=0;n<5;n++)state.tick(1/60);
    assert.equal(counter.frames,5);
    assert.equal(state.exceptionCount,5);
    assert.deepEqual(reports.map(x=>x.count),[1,2,3,4,5]);
    assert.deepEqual(reports.map(x=>x.frame),[1,2,3,4,5]);
    for(const r of reports){
        assert.equal(r.type,'System.NullReferenceException');
        assert.equal(r.method,'Example.Inner.Throw');
        assert.equal(r.phase,'Update');
    }
    assert.throws(()=>state.run(2,[]),e=>e.$type==='System.NullReferenceException');
    assert.equal(state.exceptionCount,5);
});

test('a caught exception stays inside C# and the next user callback is unaffected',()=>{
    const {state,counter}=run(s=>{
        try{s.nullCall()}catch(e){if(!s.catches(e,'System.NullReferenceException'))throw e}
    },{unhandled:()=>assert.fail('caught inside the method')});
    state.tick(1/60);
    assert.equal(counter.frames,1);
    assert.equal(state.exceptionCount,0);
});

test('unreported failures, invalid host code and runtime limits remain fatal',()=>{
    assert.throws(()=>run(s=>s.nullCall()).state.tick(1/60),e=>e.$type==='System.NullReferenceException');
    for(const bad of [()=>{throw new TypeError('host error')},s=>s.run(193,[]),s=>s.run(0,[])]){
        const {state}=run(bad,{unhandled:()=>assert.fail('must not swallow runtime failure')});
        assert.throws(()=>state.tick(1/60),/host error|Unknown C# method|Recursion limit/);
        assert.equal(state.exceptionCount,0);
    }
});

test('a failed iterator terminates once while another behaviour continues its updates',()=>{
    const reports=[];
    const {state,counter}=run(()=>({$next:2}),{unhandled:r=>reports.push(r)},'Start');
    state.tick(1/60);state.tick(1/60);
    assert.deepEqual(reports.map(x=>x.phase),['MoveNext']);
    assert.equal(counter.frames,2);
});
