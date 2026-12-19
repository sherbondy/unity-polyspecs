import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,upgradeIteratorTables} from '../tools/runtime.mjs';

test('archived iterator tables distinguish named routines from other hooks and respect current removal',()=>{
    const symbol='System.Collections.IEnumerator';
    const prior={types:{
        Agent:{Dance:0,Wave:4,Start:1,Toggle:2},
        $bases:{'Agent+<Dance>d__1':[symbol],'Agent+<Wave>d__8':[symbol],
            'Agent+<Toggle>d__3':['System.Object'],'Agent+<Omitted>d__2':[symbol]}
    }};
    upgradeIteratorTables(prior);
    assert.deepEqual({...prior.types.Agent.$routines},{Dance:[0,0],Wave:[4,0]});
    delete prior.types.Agent.$routines.Wave;
    upgradeIteratorTables(prior);
    assert.deepEqual({...prior.types.Agent.$routines},{Dance:[0,0]});
});

function setup(){
    const history=[];
    const program=[
        (s,[it,n])=>{s.get(it).left=n},
        (s,[it])=>+(s.get(it).left-->0),
        (s,[it])=>{history.push('current '+s.get(it).left);return null},
        (s,[it])=>{s.get(it).left=3},
        (s,[owner,n])=>{history.push('integer '+n);return s.make('Cursor',0,[n],1,2,3)},
        (s,[owner,value])=>{history.push('boxed '+value.value);return s.make('Cursor',0,[1],1,2,3)},
        s=>{history.push('empty');return s.make('Cursor',0,[1],1,2,3)},
        (s,[it])=>{
            if(it.visit++)return 0;
            it['<>2__current']=it.inner;
            return 1;
        },
        (s,[it])=>s.get(it).nested,
        (s,[it,x])=>{s.get(it).left=1;s.get(it).nested=x}
    ];
    const routes={Collect:[4,1,'System.Int32'],Award:[5,1,'System.Object'],Finish:[6,0,''],
        Multi:[[6,0,''],[5,1,'System.Object'],[4,1,'System.Int32']]};
    const s=polyScene({v:1,collections:1,valueContracts:true,nodes:[{id:1,scripts:[{type:'Game',fields:{}}]}],
        types:{Game:{$routines:routes},$structs:{Point:true}}},program);
    const game=s.map[1].scripts[0];
    const api=(name,...a)=>s.call('MonoBehaviour',name,game,a);
    const start=(...a)=>api('StartCoroutine',...a);
    const tick=(n=1)=>{while(n--)s.tick(1/60)};
    const number=n=>s.boxes.wrap('System.Int32',n);
    return {s,history,api,start,tick,number};
}

test('named coroutine factories bind a boxed argument, select by type and stop by name',()=>{
    const {history,api,start,tick,number}=setup();
    const first=start('Collect',number(3));
    assert.equal(first.done,false);
    assert.deepEqual(history,['integer 3','current 2']);
    tick();
    api('StopCoroutine','Collect');
    tick(3);
    assert.equal(first.done,true);
    assert.deepEqual(history,['integer 3','current 2','current 1']);
    history.length=0;
    start('Multi',number(1));tick();
    start('Award',number(8));tick();
    start('Multi');tick();
    assert.deepEqual(history,['integer 1','current 0','boxed 8','current 0','empty','current 0']);
    assert.equal(start('toString'),null);
});

test('explicit iterator getters can yield other iterators, and Current runs once per successful move',()=>{
    const {s,history,api,start,tick}=setup();
    const inner=s.make('Cursor',0,[3],1,2,3);
    const middle=s.make('Outer',9,[inner],1,8,3);
    const handle=start({$next:7,visit:0,inner:middle});
    assert.deepEqual(history,['current 2']);
    tick(2);
    assert.equal(handle.done,false);
    assert.deepEqual(history,['current 2','current 1','current 0']);
    tick();
    assert.equal(handle.done,true);
    const second=s.make('Cursor',0,[6],1,2,3);
    const live=start(second);
    tick();
    api('StopCoroutine',second);
    assert.equal(live.done,true);
    const one=start('Finish'),two=start('Finish');
    api('StopCoroutine',two);
    assert.equal(one.done,false);
    api('StopAllCoroutines');
    assert(one.done&&two.done);
});

test('a boxed struct retains its cursor and Reset mutates the same box across yields',()=>{
    const {s,start,tick,history}=setup();
    const value=s.make('Point',0,[3],1,2,3);
    const boxed=s.boxes.wrap('Point',value);
    const loop=start(boxed);
    tick(4);
    assert.equal(loop.done,true);
    assert.equal(value.left,3);
    assert.equal(boxed.value.left,-1);
    assert.deepEqual(history,['current 2','current 1','current 0']);
    s.call('System.Collections.IEnumerator','Reset',boxed,[]);
    assert.equal(boxed.value.left,3);
    const future=start({$next:7,visit:0,inner:boxed});
    tick(4);
    assert.equal(future.done,true);
    assert.deepEqual(history.slice(3),history.slice(0,3));
});

test('cancelling by name leaves parallel unnamed routines alive, even after a bad stop',()=>{
    const {history,s,api,start,tick,number}=setup();
    const first=start('Collect',number(2)),second=start('Collect',number(3));
    const cursor=s.make('Cursor',0,[2],1,2,3);
    const direct=start(cursor);
    for(const op of [()=>start(''),()=>start(null),()=>api('StopCoroutine',null)])
        assert.throws(op,error=>error.$type==='System.NullReferenceException');
    assert.equal(direct.done,false);
    assert.equal(first.done,false);
    api('StopCoroutine','Collect');
    assert.equal(first.done,true);
    assert.equal(second.done,true);
    assert.equal(direct.done,false);
    history.length=0;
    tick(3);
    assert.deepEqual(history,['current 0']);
    assert.equal(direct.done,true);
});
