import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const integer='System.Int32',option='System.String',decl='App.Config',dt='System.Type';
const property='System.Reflection.PropertyInfo';
function build(){
    const key={owner:decl,name:'Key',flags:20,propertyType:integer,token:4,index:[],attributes:0,
        get:{token:31,public:true},set:{token:32,public:false}};
    const param={owner:decl,name:'Item',flags:20,propertyType:integer,token:8,index:[integer],get:{token:33,public:true}};
    return polyScene({v:1,nodes:[],types:{
        $typeFacts:{[decl]:{base:'System.Object'}},
        $members:{[decl]:{type:decl,properties:[key,param,{...param,index:[option],token:9}]}},
        $reflection:{[decl]:{full:decl,name:'Config',assembly:'App',methods:[
            {name:'get_Key',id:0,token:31,flags:20,args:[],params:[],result:[integer,1]},
            {name:'set_Key',id:1,token:32,flags:36,args:[integer],params:[[integer,1]]},
            {name:'get_Item',id:2,token:33,flags:20,args:[integer],params:[[integer,1]],result:[integer,1]}
        ]}}
    },valueContracts:true},[
        (s,[item])=>item.x,
        (s,[item,arg])=>{item.x=arg+1},
        (s,[item,arg])=>item.x+arg,
    ]);
}
test('PropertyInfo selects the declared signature and invokes the retained accessor',()=>{
    const s=build(),query=(...args)=>s.call(dt,'GetProperty',decl,args);
    const instance={$type:decl,x:2},read=(f,k,...a)=>s.call(property,k,f,a);
    const key=query('Key');
    assert.equal(key,query('KEY',29));
    assert.equal(query('Key',option),null);
    assert.equal(query('Key',integer),key);
    assert.equal(query('Key',36),null);
    for(const other of ['constructor','__proto__','prototype','$type','x'])assert.equal(query(other),null);
    assert.equal(read(key,'get_CanWrite'),1);
    assert.equal(read(key,'GetSetMethod'),null);
    assert.equal(read(key,'GetSetMethod',1).token,32);
    assert.equal(read(key,'GetAccessors').length,1);
    assert.equal(read(key,'GetAccessors',1).length,2);
    assert.equal(read(key,'GetValue',instance).value,2);
    const box=v=>s.boxes.toObject(v,[integer,1]);
    read(key,'SetValue',instance,box(10));
    assert.equal(instance.x,11);
    assert.equal(s.call('System.Reflection.MemberInfo','get_MemberType',key,[]),16);
    assert.equal(read(query('Item',[integer]),'GetValue',instance,[box(12)]).value,23);
    assert.throws(()=>query('Item'),e=>e.$type==='System.Reflection.AmbiguousMatchException');
    assert.throws(()=>read({...key},'GetValue',instance));
    assert.throws(()=>read(key,'GetValue',null));
    assert.throws(()=>read(key,'SetValue',instance,'wrong'));
    assert.throws(()=>read(query('Item',[integer]),'GetValue',instance,[]));
    const copy=s.call(dt,'GetProperties',decl,[]);
    copy.pop();
    assert.equal(s.call(dt,'GetProperties',decl,[]).length,3);
});
test('Delegate equality uses ordered method and target pairs across independent lists',()=>{
    const s=build();
    const call=(name,...a)=>s.call('System.Delegate',name,null,a);
    const x={},y={},a={id:1,receiver:x},b={id:2,receiver:x},c={id:1,receiver:y};
    assert.equal(call('op_Equality',a,{...a}),1);
    assert.equal(call('op_Inequality',a,c),1);
    assert.equal(call('op_Equality',null,null),1);
    assert.equal(call('op_Equality',null,a),0);
    const add=(...list)=>call('Combine',list);
    const ab=add(a,b);
    const aa=add({...a},{...b});
    assert.equal(call('op_Equality',ab,aa),1);
    assert.equal(call('op_Equality',ab,add(b,a)),0);
    assert.equal(call('Remove',ab,c),ab);
    const single=call('RemoveAll',add(a,a,b,b,c),ab);
    assert.equal(single.chain[0],c);
    assert.equal(call('op_Equality',single,c),0);
    assert.equal(call('Remove',add(a,b,a),ab).chain[0],a);
    assert.equal(call('RemoveAll',ab,ab),null);
    assert.throws(()=>add({$type:'A',id:1},{$type:'B',id:1}));
    const list=s.call('System.Delegate','GetInvocationList',ab,[]);
    list.pop();
    assert.equal(s.call('System.Delegate','Equals',ab,[aa]),1);
    assert.equal(s.call('System.Delegate','get_Target',add(a,b,c),[]),null);
    assert.equal(s.call('System.Delegate','get_Target',c,[]),y);
    assert.equal(call('op_Equality',{$nativeDelegate:()=>0},{$nativeDelegate:()=>0}),0);
});
