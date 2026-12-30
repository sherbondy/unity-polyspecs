import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';
function setup(){
    const table={};
    const owner='Game.Hud';
    const nested=[];
    table[owner]={name:'Hud',ns:'Game',nested};
    for(const [name,flags] of [['Row',16],['Badge',32],['row',32],['Cell\u00601',16]]){
        const type=owner+'+'+name;
        table[type]={name,ns:'Game',owner};
        nested.push({type,flags});
    }
    const s=polyScene({v:1,nodes:[],valueContracts:true,types:{$typeFacts:table,$reflection:{},$members:{}}},[],{});
    const call=(name,...args)=>s.call('System.Type',name,owner,args);
    return {s,call,owner};
}
test('nested types use declaration order, own visibility and independent arrays',()=>{
    const {call,owner}=setup();
    const all=call('GetNestedTypes',48);
    assert.deepEqual(Array.from(all),['Game.Hud+Row','Game.Hud+Badge','Game.Hud+row','Game.Hud+Cell\u00601']);
    all[0]=null;
    assert.equal(call('GetNestedType','Row'),owner+'+Row');
    assert.equal(call('GetNestedType','Badge'),null);
    assert.equal(call('GetNestedTypes',8).length,0);
    assert.equal(call('GetNestedTypes').length,2);
    assert.equal(call('GetNestedType','Badge',32),owner+'+Badge');
    assert.equal(call('GetNestedType','Cell'),null);
    assert.equal(call('GetNestedType','Cell\u00601'),owner+'+Cell\u00601');
});
test('a namespace must match exactly even during case-insensitive lookup',()=>{
    const {call}=setup();
    assert.equal(call('GetNestedType','Game.badge',33),'Game.Hud+Badge');
    assert.equal(call('GetNestedType','game.Badge',33),null);
    assert.equal(call('GetNestedType','Hud+Badge',33),null);
    assert.throws(()=>call('GetNestedType','row',49),/Ambiguous/);
    assert.throws(()=>call('GetNestedType',null),/Missing nested type/);
});
test('MemberTypes.NestedType queries use the same name matching and return Type identities',()=>{
    const {s,call,owner}=setup();
    const list=call('GetMember','Game.R*',128,49);
    assert.deepEqual([...list],['Game.Hud+Row','Game.Hud+row']);
    const member=name=>s.call('System.Reflection.MemberInfo',name,list[0],[]);
    assert.equal(member('get_MemberType'),128);
    assert.equal(member('get_ReflectedType'),owner);
    assert.equal(member('get_DeclaringType'),owner);
});
