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

test('queue and stack maintain copied values and release removed slots through repeated wraps',()=>{
    for(const type of [queue,stack]){
        const s=scene(),call=(name,target,...args)=>s.call(type,name,target,args);
        const q=call('.ctor',null,1);
        const list=[];
        const append=n=>{
            const p={x:n,y:~n};
            call(type===queue?'Enqueue':'Push',q,p);
            list.push([p.x,p.y]);p.x=0;
        };
        for(let i=0;i<125;i++)append(i);
        const out={},ref=s.ref(out,'value');
        for(let j=0;j<2048;j++){
            const expected=type===queue?list.shift():list.pop();
            const tmp=call('Peek',q);tmp.x=0;
            assert.equal(call('TryPeek',q,ref),1);
            assert.deepEqual(pair(out.value),expected);
            out.value.x=-90;
            assert.deepEqual(pair(call(type===queue?'Dequeue':'Pop',q)),expected);
            append(710+j);
            if(j%87===0){
                const wanted=type===queue?list:list.slice().reverse();
                const to=call('ToArray',q);
                assert.deepEqual(Array.from(to,pair),wanted);
                const dst=Array(127).fill(null);
                call('CopyTo',q,dst,1);
                assert.deepEqual(dst,[null,...to,null]);
                dst[1].y=-1;
                assert.equal(call('Peek',q).y,wanted[0][1]);
            }
        }
        assert.equal(call('get_Count',q),125);
        if(type===queue)assert(q.values.length<252);
        call('Clear',q);
        assert.equal(call('get_Count',q),0);
        assert.equal(s.call(type,type===queue?'TryDequeue':'TryPop',q,[ref],{x:0,y:0}),0);
        assert.deepEqual(pair(out.value),[0,0]);
        assert.throws(()=>call('Peek',q),/empty/);
        append(55);
        assert.equal(call('Peek',q).x,55);
    }
});

test('trim invalidation follows the managed small-capacity growth and strict 90 percent threshold',()=>{
    const s=scene();
    for(const type of [queue,stack]){
        for(let n=0;n<12;n++){
            const call=(name,target,...args)=>s.call(type,name,target,args);
            const x=call('.ctor',null,n);
            for(let j=0;j<=n;j++)call(type===queue?'Enqueue':'Push',x,j);
            const it=call('GetEnumerator',x);
            call('TrimExcess',x);
            if(type===stack&&(n===1||n===2))assert.equal(s.nextItem(it),1);
            else assert.throws(()=>s.nextItem(it),/modified/);
            const other=call('GetEnumerator',x);
            call('TrimExcess',x);
            assert.equal(s.nextItem(other),1);
        }
        // Constructing from a collection and from an iterator can result
        // in the same sequence but a different amount of spare space.
        for(const source of [[1],{$sequence:()=>[1]}]){
            const x=s.call(type,'.ctor',null,[source]);
            const it=s.call(type,'GetEnumerator',x,[]);
            s.call(type,'TrimExcess',x,[]);
            if(Array.isArray(source))assert.equal(s.nextItem(it),1);
            else assert.throws(()=>s.nextItem(it),/modified/);
        }
    }
});

test('coordinate tokens handle hash collisions, copies, removal, reuse and clearance',()=>{
    const s=scene();
    for(const kind of ['Vector2Int','Vector3Int']){
        const call=(name,x,...args)=>s.collections.call(dict,name,x,args,0,undefined,[kind,-1]);
        const d=call('.ctor',null);
        const key=(x,y)=>kind==='Vector2Int'?{x,y}:{x,y,z:6};
        const keys=kind==='Vector2Int'?[key(1,1),key(-1,-1)]:[key(16,0),key(0,1)];
        assert.equal(s.call(kind,'GetHashCode',keys[0],[]),s.call(kind,'GetHashCode',keys[1],[]));
        const first={...keys[0]};
        call('Add',d,first,107);first.x=0;
        call('Add',d,keys[1],99);
        assert.equal(call('get_Item',d,keys[0]),107);
        assert.equal(call('ContainsKey',d,first),0);
        assert.throws(()=>call('Add',d,keys[1],123),/Duplicate/);
        assert.equal(call('Remove',d,keys[0]),1);
        call('Add',d,keys[0],101);
        assert.equal(call('get_Item',d,keys[1]),99);
        call('Clear',d);
        assert.equal(call('ContainsKey',d,keys[0]),0);
    }
});

test('grid cursor copies move independently, expose boundary states and keep the original range',()=>{
    const s=scene();
    for(const kind of ['RectInt','BoundsInt']){
        const flat=kind==='RectInt',each=flat?pair:point;
        const type=kind+'+PositionEnumerator',call=(name,x)=>s.call(type,name,x,[]);
        const current=x=>each(call('get_Current',x));
        const b=s.call(kind,'.ctor',null,flat?[7,6,-2,-1]:[7,6,4,-2,-1,2]);
        const it=s.call(kind,'get_allPositionsWithin',b,[]);
        const c=call('GetEnumerator',it);
        const before=flat?[4,5]:[4,5,4];
        assert.deepEqual(current(c),before);
        s.call(kind,'set_x',b,[77]);
        const data=[];
        while(call('MoveNext',it)){
            data.push(current(it));
            call('get_Current',it).x=-4;
        }
        assert.deepEqual(data,flat?[[5,5],[6,5]]:[[5,5,4],[6,5,4],[5,5,5],[6,5,5]]);
        assert.deepEqual(current(it),flat?[5,6]:[5,5,6]);
        assert.deepEqual(current(c),before);
        call('Reset',it);
        assert.deepEqual(current(it),before);
        assert.equal(call('MoveNext',c),1);
        assert.deepEqual(current(c),data[0]);
        assert.deepEqual(current(it),before);
    }
});

test('integer vector boundaries, converted floats, boxed equality and formatting keep grid contracts',()=>{
    const s=scene();
    const name='Vector2Int',call=(method,target,...args)=>s.call(name,method,target,args);
    const u={x:46341,y:1};
    assert.equal(call('ToString',u,'D4'),'(46341, 0001)');
    assert(Number.isNaN(call('get_magnitude',u)));
    assert.equal(call('get_sqrMagnitude',u),-2147479014);
    assert.deepEqual(pair(call('RoundToInt',null,{x:NaN,y:Infinity})),[0,-1]);
    assert.deepEqual(pair(call('FloorToInt',null,{x:-Infinity,y:-2.5})),[0,-3]);
    assert.deepEqual(pair(call('CeilToInt',null,{x:2147483648,y:-2.5})),[-2147483648,-2]);
    assert.equal(call('Equals',u,{$box:true,$type:'Vector2',value:{...u}}),0);
    assert.equal(call('Equals',u,{$box:true,$type:name,value:{...u}}),1);
    const boxed={$box:true,$type:name,value:{...u}};
    assert.equal(s.call('System.Object','ToString',boxed,[]),'(46341, 1)');
    assert.equal(s.call('System.Object','GetHashCode',boxed,[]),call('GetHashCode',u));
    assert.equal(call('GetHashCode',{x:1,y:1}),10423274);
    assert.throws(()=>call('get_Item',u,-1),verifyType('IndexOutOfRangeException'));
    assert.throws(()=>call('set_Item',u,2,5),verifyType('IndexOutOfRangeException'));
    assert.throws(()=>call('op_Division',null,u,0),verifyType('DivideByZeroException'));
    assert.throws(()=>call('op_Division',null,{x:-2147483648,y:5},-1),verifyType('OverflowException'));
});

test('explicit comparers receive grid lookups and may change the meaning of equality',()=>{
    const types={$comparisons:{Vector3Int:{equal:0,hash:1}},$dispatch:[{Lane:0},{Lane:1}]};
    let equal=0,hash=0;
    const s=polyScene({v:1,types,nodes:[],values:true,comparisons:true,collections:true,valueContracts:true},[
        (s,[,a,b])=>{equal++;const result=a.x===b.x;a.x=0;return +result},
        (s,[,p])=>{hash++;const result=p.x%2;p.x=0;return result}
    ]);
    const cmp={$type:'Lane'},key={x:5,y:7,z:-3};
    const map=s.collections.call(dict,'.ctor',null,[cmp],0,undefined,['Vector3Int',0]);
    const call=(name,...args)=>s.collections.call(dict,name,map,args,0,undefined,['Vector3Int',-1]);
    call('Add',key,42);
    call('Add',{x:3,y:7,z:-3},64);
    assert.equal(call('get_Item',{x:5,y:1,z:2}),42);
    assert.throws(()=>call('Add',{x:5,y:7,z:200},-1),/Duplicate/);
    assert.equal(call('Remove',{x:3,y:0,z:0}),1);
    assert.equal(call('get_Item',key),42);
    assert.equal(call('get_Comparer'),cmp);
    assert.equal(key.x,5);
    assert(hash>=6&&equal>=4);
});

test('fresh lists keep their exact type through aliases and take snapshots of grid elements',()=>{
    const s=scene(),g=cls+'List`1',type=g+'<Vector3Int>';
    const list=s.boxes.list(type),clone=[];
    assert.equal(s.boxes.name(list),type);
    assert.equal(s.boxes.matches(list,'System.Array'),false);
    assert.equal(s.boxes.test(list,g+'<Vector2Int>'),null);
    assert.equal(s.boxes.test(list,type),list);
    assert.equal(s.boxes.name(s.boxes.tag(list,'System.Object',true)),type);
    assert.deepEqual(Object.keys(list),[]);
    s.boxes.inherit(list,clone);
    assert.equal(s.boxes.name(clone),type);
    const source={x:3,y:7,z:1};
    s.collections.appendGrid(list,source,true);
    source.x=9;
    const entry=s.collections.readList(list,0);
    entry.y=0;
    assert.deepEqual(JSON.parse(JSON.stringify(list)),[{x:3,y:7,z:1}]);
    s.collections.call(g,'set_Item',list,[0,source]);
    source.z=8;
    assert.deepEqual(point(s.collections.listElement(list,0)),[9,7,1]);
    for(const i of [-1,1,2147483647]){
        for(const f of [()=>s.collections.listElement(list,i),()=>s.collections.readList(list,i),
            ()=>s.collections.call(g,'set_Item',list,[i,source]),()=>s.collections.call(g,'get_Item',list,[i])])
            assert.throws(f,verifyType('ArgumentOutOfRangeException'));
    }
    const array=s.boxes.tag([],'Vector3Int[]');
    assert.throws(()=>s.collections.call(cls+'IList`1','get_Item',array,[0]),verifyType('IndexOutOfRangeException'));
    assert.equal(s.collections.listElement(list,0).z,1);
});

test('fresh method groups work as keys without equating unrelated receivers or invocation lists',()=>{
    const type='System.Action',other='System.Predicate`1<System.Int32>';
    const types={$delegates:[type,other]};
    const s=polyScene({v:1,types,nodes:[],comparisons:true,collections:true,valueContracts:true},[]);
    const obj={counter:0},at=(id,receiver=obj,$type=type)=>({$type,id,receiver,args:0});
    const add=(a,b)=>s.call('System.Delegate','Combine',null,[a,b]);
    const main=at(8),another=at(8);
    assert.notEqual(s.boxes.identityHash(main),s.boxes.identityHash(another));
    assert.equal(s.boxes.hash(main),s.boxes.hash(another));
    assert.ok(s.boxes.equal(main,another));
    assert.equal(s.boxes.equal(main,at(8,{counter:0})),false);
    assert.equal(s.boxes.equal(main,at(8,obj,other)),false);
    assert.equal(s.collections.equal({id:8,receiver:obj},{id:8,receiver:obj}),false);
    for(const key of [type,'System.Object',null]){
        const shape=key?[key,0]:undefined;
        const map=s.collections.call(dict,'.ctor',null,[],0,undefined,shape);
        const call=(name,...args)=>s.collections.call(dict,name,map,args,0,undefined,shape);
        call('Add',main,55);
        assert.throws(()=>call('Add',another,33),/Duplicate/);
        call('Add',add(main,at(6)),85);
        call('Add',add(at(6),main),68);
        call('Add',add(at(9),main),98);
        obj.counter++;
        assert.equal(call('get_Item',at(8)),55);
        assert.equal(call('get_Item',add(at(8),at(6))),85);
        assert.equal(call('get_Item',add(at(6),at(8))),68);
        assert.equal(call('get_Item',add(at(9),at(8))),98);
        assert.equal(call('Remove',another),1);
        assert.equal(call('ContainsKey',main),0);
        assert.equal(call('get_Count'),3);
    }
});
