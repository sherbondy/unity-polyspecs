import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {polyScene} from '../tools/runtime.mjs';

const dictionary='System.Collections.Generic.Dictionary`2';
const set='System.Collections.Generic.HashSet`1';
const list='System.Collections.Generic.List`1';
const int='System.Int32',single='System.Single',obj='System.Object';
const fixture=()=>{
    const types={
        $objectSlots:{GetHashCode:0,Equals:1,ToString:2},
        $dispatch:[{Key:0},{Key:1},{Key:2},{Tens:3},{Tens:4},{ByRank:5}],
        $assign:{Key:['IKey'],'System.String[]':['System.Object[]'],
            [list+'<System.String>']:['System.Collections.Generic.IEnumerable`1<System.Object>']},
        $aliases:{[list+'<System.String>']:list},
        $comparisons:{'System.Int32':{equal:3,hash:4,order:5},'System.Object':{}},
        $elements:{'System.Single[]':[single,1],'System.String[]':['System.String',0],'System.Object[]':[obj,0]},
        $enums:{Flags:{0:'None',1:'One',2:'Two',3:'Both',4:'Last'}},
        $flags:{Flags:[[4,0,'Last'],[3,0,'Both'],[2,0,'Two'],[1,0,'One']]},
        $reflection:{Client:{full:'Client',name:'Client',assembly:'Tests',methods:[{id:6,name:'Step',flags:24,
            args:[int,int],returns:int,params:[[int,1,1],[int,1,2]],result:[int,1]}]}}
    };
    const S=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],types,nodes:[],comparisons:true,
        collections:true,managedText:true,rectArrays:true,valueContracts:true,i64:true},[
        ()=>7,
        (r,[a,b])=>+(r.get(a).code===b.code),
        (r,[a])=>'key '+r.get(a).code,
        (_,[_self,a,b])=>+(a%10===b%10),
        ()=>0,
        (_,[_self,l,r])=>r-l,
        (r,[a,b])=>{const n=r.get(a);r.write(a,n-1);r.write(b,n+1);return n*2}
    ]);
    return S;
};
const fails=type=>error=>error?.$type==='System.'+type;
test('values preserve exact type, identity, nullability, and independent storage through boxing',()=>{
    const S=fixture(),b=S.boxes;
    const zero=b.wrap(int,0),other=b.wrap(int,0),f=b.wrap(single,0),flag=b.wrap('System.Boolean',0);
    assert(S.truth(zero)&&S.truth(flag));
    assert(b.equal(zero,other)&&!b.equal(zero,f)&&!b.equal(zero,flag));
    assert.equal(S.call(obj,'ReferenceEquals',null,[zero,other]),0);
    assert.equal(S.call(obj,'ReferenceEquals',null,[zero,S.val(zero)]),1);
    assert.equal(S.call(obj,'GetType',f,[]),single);
    assert.equal(S.call(obj,'ToString',flag,[]),'False');
    assert.equal(b.read(int,null,true),null);
    assert.throws(()=>b.read(int,null),fails('NullReferenceException'));
    assert.throws(()=>b.read(single,zero),fails('InvalidCastException'));
    assert.throws(()=>b.test(zero,'System.UInt32',true),fails('InvalidCastException'));
    assert.equal(b.test(zero,'System.UInt32'),null);
    const original={$type:'Point',$struct:true,p:{x:1,y:2,z:3}};
    const box=b.wrap('Point',original),address=b.read('Point',box,false,true);
    S.get(address).p.x=8;
    assert.equal(original.p.x,1);
    const copied=b.read('Point',box);
    copied.p.x=20;
    assert.equal(b.read('Point',box).p.x,8);
});
test('flags resolve composites and reject mixed enum types',()=>{
    const S=fixture(),flags=S.boxes.wrap('Flags',7);
    assert.equal(S.call(obj,'ToString',flags,[]),'Both, Last');
    assert.equal(S.enumName('Flags',0),'None');
    assert.equal(S.enumName('Flags',9),'9');
    assert.equal(S.call('System.Enum','HasFlag',flags,[S.boxes.wrap('Flags',3)]),1);
    assert.throws(()=>S.call('System.Enum','HasFlag',flags,[S.boxes.wrap('Other',3)]),fails('ArgumentException'));
});
test('closed generics and reference arrays preserve covariance and reject writes to the wrong element type',()=>{
    const S=fixture(),b=S.boxes;
    const items=b.tag([],list+'<System.String>');
    assert.equal(b.test(items,list+'<System.Object>'),null);
    assert.equal(b.test(items,'System.Collections.Generic.IEnumerable`1<System.Object>'),items);
    assert.equal(b.test(items,'System.Array'),null);
    const strings=b.tag(['first'],'System.String[]');
    assert.equal(b.test(strings,'System.Object[]'),strings);
    assert.throws(()=>S.storeReference(strings,0,b.wrap(int,5)),fails('ArrayTypeMismatchException'));
    assert.equal(strings[0],'first');
    const array=b.tag([1,2],'System.Single[]');
    const get=(x,i)=>S.rectArrays.call('GetValue',x,[i]);
    assert.equal(b.name(get(array,0)),single);
    S.rectArrays.call('SetValue',array,[b.wrap(single,7),1]);
    const clone=S.rectArrays.call('Clone',array,[]);
    assert.equal(b.name(clone),'System.Single[]');
    assert.equal(b.read(single,get(clone,1)),7);
    const dest=b.tag([null,null],'System.Object[]');
    S.rectArrays.call('Copy',null,[clone,dest,2]);
    assert.equal(b.read(single,dest[0]),1);
});
test('reflected calls unwrap arguments, box results and write ref and out parameters',()=>{
    const S=fixture(),b=S.boxes;
    const method=S.call('System.Type','GetMethod','Client',['Step']);
    const invoke=args=>S.call('System.Reflection.MethodBase','Invoke',method,[null,args]);
    const args=[b.wrap(int,11),null];
    assert.equal(b.read(int,invoke(args)),22);
    assert.deepEqual(args.map(x=>b.read(int,x)),[10,12]);
    assert.throws(()=>invoke([b.wrap(single,1),null]),fails('ArgumentException'));
    assert.throws(()=>invoke([]),fails('Reflection.TargetParameterCountException'));
});
test('dictionary identity, override dispatch, collisions and removals use the real equality test',()=>{
    const S=fixture(),c=S.collections;
    const custom={$type:'Tens'},fresh=(code,stamp)=>({$type:'Key',code,stamp});
    const d=c.call(dictionary,'.ctor',null,[custom],null,null,[int,0]);
    const call=(name,...args)=>c.call(dictionary,name,d,args);
    call('Add',2,'a');call('Add',3,'b');call('set_Item',12,'changed');
    assert.throws(()=>call('Add',22,'c'),fails('ArgumentException'));
    assert.equal(call('get_Item',2),'changed');
    assert.equal(call('Remove',32),1);
    assert.equal(call('ContainsKey',22),0);
    assert.equal(call('get_Item',43),'b');
    assert.throws(()=>call('get_Item',8),fails('Collections.Generic.KeyNotFoundException'));
    call('Clear');call('Add',33,'again');assert.equal(call('get_Count'),1);
    const o=c.call(dictionary,'.ctor',null,[],null,null,[obj,-1]);
    c.call(dictionary,'Add',o,[fresh(3,1),'k']);
    c.call(dictionary,'Add',o,[fresh(9,1),'m']);
    assert.equal(c.call(dictionary,'get_Item',o,[fresh(3,2)]),'k');
    assert.equal(c.call(dictionary,'get_Item',o,[fresh(9,99)]),'m');
});
test('comparison-aware set algebra, LINQ, custom ordering and binary search',()=>{
    const S=fixture(),c=S.collections,byTens={$type:'Tens'},order={$type:'ByRank'};
    const s=c.call(set,'.ctor',null,[[1,2,12,3],byTens],null,null,[int,1]);
    const call=(name,values)=>c.call(set,name,s,[values]);
    assert(call('SetEquals',[11,12,13]));
    call('SymmetricExceptWith',[11,1,4]);
    assert(call('SetEquals',[2,13,4]));
    assert(call('IsProperSubsetOf',[2,3,4,5]));
    call('ExceptWith',[23]);
    call('UnionWith',[24,6]);
    call('IntersectWith',[14,16]);
    assert(call('SetEquals',[4,6]));
    const seq=c.call('System.Linq.Enumerable','Distinct',null,[[3,5,13,15],byTens],null,null,[int,1]);
    assert.deepEqual(Array.from(c.items(seq)),[3,5]);
    const values=[6,1,8,3];
    c.call(list,'Sort',values,[order],null,null,[int,0]);
    assert.deepEqual(Array.from(values),[8,6,3,1]);
    assert.equal(values.$version,1);
    assert.equal(c.call(list,'BinarySearch',values,[6,order],null,null,[int,1]),1);
    assert.equal(c.call(list,'BinarySearch',values,[5,order],null,null,[int,1]),~2);
});
test('the signed value contract client finished after the simulator stability marker',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/valuecontracts.json'));
    assert.equal(proof.packageId,'dev.polyspecs.tests.valuecontracts');
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert(proof.signatureVerified&&proof.errors===0&&proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    assert(proof.checkpoints.some(s=>s.startsWith('60 frames | ')));
    assert(proof.checkpoints.includes('Object boundaries | 50 checks, boxed values, casts, variance, collections, inheritance and reflection PASS'));
});
