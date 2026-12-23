import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

// Model compiled IEnumerator.MoveNext and .Current. Each item is a yield
// followed by one continuation. The final entry is the return hook.
function launch(){
    const traces=[];
    let frame=0;
    const methods=[
        (s,[it])=>{
            const next=it.steps[it.index++];
            if(typeof next==='function'){next();return 0}
            it.item=next;
            return 1;
        },
        (s,[it])=>it.item
    ];
    const s=polyScene({v:1,collections:1,valueContracts:true,nodes:[1,2].map(id=>({id,
        scripts:[{type:'Actor',fields:{}}]})),types:{Actor:{}}},methods);
    const call=(id,name,...args)=>s.call('MonoBehaviour',name,s.map[id].scripts[0],args);
    const iter=(tag,...steps)=>({$type:'Routine',$next:0,$current:1,index:0,
        steps:[...steps,()=>traces.push([tag,frame])]});
    const start=(tag,...steps)=>call(1,'StartCoroutine',iter(tag,...steps));
    const tick=()=>{frame++;s.tick(1/60)};
    return {traces,call,iter,start,tick};
}

test('A long handle chain unwinds in its leaf frame without recursive JS calls',()=>{
    const {start,tick,traces}=launch();
    let handle=start(0,null);
    for(let i=1;i<1024;i++)handle=start(i,handle);
    assert.equal(traces.length,0);
    tick();
    assert.equal(handle.done,true);
    assert.deepEqual(traces,Array.from({length:1024},(_,i)=>[i,1]));
    tick();
    assert.equal(traces.length,1024);
});

test('Waiting on an already finished handle continues inline, but a null return yields',()=>{
    const {start,tick,traces}=launch();
    const child=start(0,null);
    tick();
    assert.equal(start(1,child),null);
    assert.equal(start(2,null).done,false);
    assert.deepEqual(traces,[[0,1],[1,1]]);
    tick();
    assert.deepEqual(traces.at(-1),[2,2]);
});

test('An immediately empty nested iterator yields once before the outer stack unwinds',()=>{
    const {start,tick,traces,iter}=launch();
    start(3,iter(2,iter(1)));
    assert.deepEqual(traces,[[1,0]]);
    tick();
    assert.deepEqual(traces,[[1,0],[2,1],[3,1]]);
});

test('Stopping a child suppresses pending continuations but releases future joins',()=>{
    const {start,tick,traces,call,iter}=launch();
    const child=start(1,null);
    const parent=call(2,'StartCoroutine',iter(2,child));
    start(3,parent);
    call(1,'StopCoroutine',child);
    tick();
    assert.deepEqual(traces,[]);
    assert.equal(start(4,child),null);
    assert.deepEqual(traces,[[4,1]]);
});

test('Canceling a waiting caller cannot kill a separately scheduled child or transfer its continuation',()=>{
    const {start,tick,traces,call}=launch();
    const child=start(1,null,null);
    const parent=start(2,child);
    call(1,'StopCoroutine',parent);
    start(3,child);
    tick();tick();tick();
    assert.deepEqual(traces,[[1,2]]);
});

test('A nested iterator can be stopped by its own reference',()=>{
    const {start,iter,call,tick,traces}=launch();
    const inside=iter(1,null);
    start(2,inside);
    call(1,'StopCoroutine',inside);
    tick();
    assert.deepEqual(traces,[]);
});

test('Handle completion resumes at the end of a frame and cannot run the next end wait twice',()=>{
    const {start,tick,traces}=launch();
    const end={$type:'WaitForEndOfFrame',phase:'end'};
    const child=start(1,end);
    start(2,child,end);
    start(3,child);
    tick();
    assert.deepEqual(traces,[[1,1]]);
    tick();
    assert.deepEqual(traces,[[1,1],[2,2]]);
});
