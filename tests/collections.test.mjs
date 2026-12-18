import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene} from '../tools/runtime.mjs';

const {v}=polyMath();
const reference=JSON.parse(readFileSync('Validation/Fixtures/collections/reference.json'));
const cls='System.Collections.Generic.';
test('Unity board operations use value keys, initialized containers, typed fallbacks, predicates and a deferred query',()=>{
    const app=play('../Validation/Fixtures/collections');
    app.tick(2);
    const g=app.script('CollectionProbe');
    for(const [name,expected] of Object.entries(reference)){
        const value=g[name];
        assert.deepEqual(Array.isArray(value)?Array.from(value):typeof expected==='boolean'?!!value:value,expected,name);
    }
    assert.equal(g.query,60);
    assert.equal(g.queue,573);
});
test('Map keys are independent of later writes and enumerators detect writes through key and value views',()=>{
    const s=play('../Validation/Fixtures/collections').state;
    const call=(name,self,...args)=>s.call(cls+'Dictionary`2',name,self,args);
    const map=call('.ctor',null),a=v(1,2,3);
    call('Add',map,a,5);a.x=8;
    call('Add',map,'v:1,2,3',6);
    assert.equal(call('get_Item',map,v(1,2,3)),5);
    assert.equal(call('get_Item',map,'v:1,2,3'),6);
    assert.throws(()=>call('get_Item',map,a),/Key not present/);
    assert.throws(()=>call('Add',map,v(1,2,3),8),/Duplicate key/);
    const keys=call('get_Keys',map),it=s.call(cls+'Dictionary`2+KeyCollection','GetEnumerator',keys,[]);
    assert.equal(s.nextItem(it),1);
    call('Remove',map,v(1,2,3));
    assert.throws(()=>s.nextItem(it),/modified/);
});
test('A list can append itself without unbounded growth, including independent vector copies',()=>{
    const s=play('../Validation/Fixtures/collections').state;
    const list=[v(1,2),v(2,3)];
    s.call(cls+'List`1','AddRange',list,[list]);
    assert.equal(list.length,4);list[0].x=10;assert.equal(list[2].x,1);
});

test('generic collection enumerators preserve element shape and independent struct positions through boxing',()=>{
    const s=polyScene({v:1,types:{},nodes:[],collections:true,valueContracts:true},[]);
    const list=cls+'List`1',cursor=list+'+Enumerator',nonGeneric='System.Collections.IEnumerator';
    const values=s.call(list,'.ctor',null,[]);
    for(const n of [0,3,8])s.call(list,'Add',values,[n]);
    const shape={valueType:true,initial:0,shape:['System.Single',1]};
    const local=s.call(list,'GetEnumerator',values,[],shape);
    const move=x=>s.call(cursor,'MoveNext',x,[]);
    const current=x=>s.call(cursor,'get_Current',x,[]);
    const boxed=x=>s.call(nonGeneric,'get_Current',x,[]);
    const invalid=e=>e.$type==='System.InvalidOperationException';
    assert.equal(current(local),0);
    assert.throws(()=>boxed(local),invalid);
    assert.equal(move(local),1);
    const copy=s.val(local),box=s.boxes.wrap(cursor,local);
    assert.notEqual(copy,local);
    assert.equal(copy.source,values);
    assert.equal(boxed(box).$type,'System.Single');
    assert.equal(boxed(box).value,0);
    assert.equal(s.call(nonGeneric,'MoveNext',box,[]),1);
    assert.equal(boxed(box).value,3);
    assert.equal(current(local),0);
    assert.equal(current(copy),0);
    assert.equal(move(copy),1);
    assert.equal(move(copy),1);
    assert.equal(current(copy),8);
    assert.equal(move(copy),0);
    assert.equal(current(copy),0);
    assert.throws(()=>boxed(copy),invalid);
    s.call(nonGeneric,'Reset',box,[]);
    assert.throws(()=>boxed(box),invalid);
    assert.equal(move(box),1);
    assert.equal(current(local),0);
    s.call(list,'Add',values,[13]);
    assert.throws(()=>move(local),invalid);
    assert.throws(()=>s.call(nonGeneric,'Reset',box,[]),invalid);
    assert.throws(()=>move(copy),invalid);
});

test('interface aliases share iteration state and strict queue enumerators reject invalid Current',()=>{
    const s=polyScene({v:1,types:{},nodes:[],collections:true,valueContracts:true},[]);
    const q=cls+'Queue`1',it=cls+'IEnumerable`1',en=cls+'IEnumerator`1';
    const values=s.call(q,'.ctor',null,[]);
    s.call(q,'Enqueue',values,[12]);
    s.call(q,'Enqueue',values,[17]);
    const local=s.call(q,'GetEnumerator',values,[],{initial:0,valueType:true});
    const alias=s.call(it,'GetEnumerator',values,[],{initial:0,valueType:false});
    assert.equal(alias,s.val(alias));
    const current=x=>s.call(en,'get_Current',x,[]);
    assert.throws(()=>current(local),/outside the collection/);
    assert(s.nextItem(local));
    assert(s.nextItem(alias));
    assert(s.nextItem(s.val(alias)));
    assert.equal(current(local),12);
    assert.equal(current(alias),17);
    s.release(alias);
    assert.throws(()=>current(alias),/outside the collection/);
    assert(!s.nextItem(alias));
    s.call('System.Collections.IEnumerator','Reset',alias,[]);
    assert(s.nextItem(alias));
    assert.equal(current(alias),12);
    assert(s.nextItem(local));
    assert(!s.nextItem(local));
    assert.throws(()=>current(local),/outside the collection/);
});

test('dispose in Unity ends Queue and Stack cursors but leaves array, List and HashSet cursors in place',()=>{
    const s=polyScene({v:1,types:{},nodes:[],collections:true,valueContracts:true},[]);
    for(const [name,first,second,strict,finish] of [
        ['Queue',1,2,true,true],['Stack',2,1,true,true],['List',1,2,false,false],
        ['HashSet',1,2,false,false],['Array',1,2,true,false]
    ]){
        const source=name==='Array'?s.boxes.tag([1,2],'System.Int32[]'):s.call(cls+name+'`1','.ctor',null,[[1,2]]);
        const raw=s.call(cls+'IEnumerable`1','GetEnumerator',source,[],{initial:0,valueType:false});
        const current=()=>s.currentItem(raw);
        if(strict)assert.throws(current,/outside the collection/,name);
        else assert.equal(current(),0,name);
        assert(s.nextItem(raw));
        assert.equal(current(),first,name);
        s.release(raw);
        if(finish)assert.throws(current,/outside the collection/,name);
        else assert.equal(current(),first,name);
        assert.equal(!!s.nextItem(raw),!finish,name);
        if(!finish)assert.equal(current(),second,name);
        s.call('System.Collections.IEnumerator','Reset',raw,[]);
        assert(s.nextItem(raw));
        assert.equal(current(),first,name);
    }
});

test('direct List additions retain capacity, struct copies and version checks of ordinary calls',()=>{
    const s=polyScene({v:1,types:{},nodes:[],collections:true,valueContracts:true},[]);
    const list=cls+'List`1',call=(op,x,...args)=>s.call(list,op,x,args);
    const a=call('.ctor',null,3),b=call('.ctor',null,3);
    const cursor=call('GetEnumerator',a);
    for(let i=0;i<17;i++){
        const value=v(i,i-3,i*4);
        s.collections.addList(a,value);
        call('Add',b,value);
        value.x=-1;
        assert.equal(a[i].x,i);
        assert.equal(call('get_Capacity',a),call('get_Capacity',b));
        assert.equal(a.$version,b.$version);
        assert.equal(s.collections.containsGrid(a,v(i,i-3,i*4),true),1);
        assert.equal(s.collections.containsGrid(a,v(i,i-3,-3),true),0);
        assert.equal(s.collections.containsGrid(a,v(i,i-3,-3),false),1);
        assert.equal(s.collections.containsGrid(a,v(i+1,i-3,i*4),false),0);
    }
    assert.throws(()=>s.nextItem(cursor),/modified/);
    for(const x of [s.boxes.tag([],'System.Int32[]'),s.collections.readOnly(b)])
        assert.throws(()=>s.collections.addList(x,1),e=>e.$type==='System.NotSupportedException');
    const full=[];
    full.length=1000000;
    assert.throws(()=>s.collections.addList(full,0),/capacity/);
    assert.equal(full.length,1000000);
    assert.equal(full.$version,undefined);
});
test('read-only address use initializes an absent struct field once and checks null receivers',()=>{
    const s=polyScene({v:1,types:{},nodes:[],values:true},[]);
    const inherited={bounds:{x:5,width:20}};
    const value=Object.create(inherited);
    const f=s.structField(value,'bounds','RectInt');
    assert.equal(f.width,0);
    assert.equal(f.x,0);
    assert.equal(value.bounds,f);
    f.width=5;
    assert.equal(s.structField(value,'bounds','RectInt'),f);
    assert.equal(inherited.bounds.width,20);
    assert.throws(()=>s.structField(null,'bounds','RectInt'),e=>e.$type==='System.NullReferenceException');
});
