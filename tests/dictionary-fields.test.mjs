import {polyScene} from '../tools/runtime.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

const kind='System.Collections.Generic.Dictionary`2';
const keyType='System.String';
const saved=(...items)=>({$collection:'Dictionary',keyType,items});
const init=(s,[self])=>{
    const comparer=s.comparisons.call(keyType,'string','get_OrdinalIgnoreCase',null,[]);
    self.alias=self.inventory=s.collections.create('Dictionary',null,false,keyType,comparer);
    s.collections.call(kind,'Add',self.alias,['sentinel',3]);
};
const sequence=()=>({
    inventory:saved(['Gold',17],['Banner',[4,6]],['peer',{$id:2,kind:'GameObject'}]),
    nested:saved(['Rooms',saved(['West',3],['west',4])]),
    inline:{$type:'Part',inventory:saved(['Slot',7])},
    pointer:{$local:0},$references:[{$type:'Part',inventory:saved(['Slot',14])}]
});
const match=(references=true)=>{
    const fields=sequence();
    if(!references){delete fields.$references;delete fields.pointer}
    const doc={v:1,spawn:true,types:{Host:{$init:0,$fields:['inventory','nested','inline','pointer']},
            $data:{Part:{ctor:0,$fields:['inventory']}}},
        collections:true,valueContracts:true,comparisons:true,
        scenes:[{index:0,name:'First'}],nodes:[{id:1,name:'Base',scripts:[{type:'Host',fields}]},
            {id:2,name:'Child',parent:1}]};
    const logs=[];
    const s=polyScene(doc,[init],{log:v=>logs.push(v)});
    const call=(x,name,...args)=>s.collections.call(kind,name,x,args);
    return {s,logs,host:s.map[1].scripts[0],call,get:(x,k)=>call(x,'get_Item',k)};
};

for(const refs of [false,true])test('scene and live dictionary clones preserve comparers, aliases and references, managed references='+refs,()=>{
    const {host,s,logs,call,get}=match(refs);
    const check=(value,gold)=>{
        assert.equal(value.alias,value.inventory);
        assert.equal(call(value.inventory,'ContainsKey','sentinel'),0);
        assert.equal(get(value.inventory,'GOLD'),gold);
        assert.deepEqual(Array.from(get(value.inventory,'banner')),[4,6]);
        assert.equal(get(value.inventory,'PEER').$node,s.childNodes(value.$node)[0]);
        assert.equal(get(get(value.nested,'Rooms'),'West'),3);
        assert.equal(get(get(value.nested,'Rooms'),'west'),4);
        assert.equal(value.inline.inventory,value.inline.alias);
        assert.equal(get(value.inline.inventory,'slot'),7);
        if(refs)assert.equal(get(value.pointer.inventory,'SLOT'),14);
    };
    check(host,17);
    call(host.inventory,'set_Item','gold',19);
    const clone=s.call('Object','Instantiate',null,[host]);
    check(clone,19);
    assert.notEqual(get(clone.inventory,'PEER'),get(host.inventory,'peer'));
    get(clone.inventory,'Banner')[0]=99;
    call(clone.inline.inventory,'Remove','Slot');
    check(host,19);
    assert.deepEqual(logs,[]);
});

test('async snapshots rebuild each dictionary and key index independently from values at capture time',()=>{
    const {host,s,call,get}=match();
    const source=s.map[1].components.GameObject;
    const op=s.call('Object','InstantiateAsync',null,[source,2],'GameObject','GameObject','Int32');
    call(host.inventory,'Clear');
    call(get(host.nested,'Rooms'),'Clear');
    for(let n=0;n<5&&!op.isDone;n++)s.tick(.02);
    assert.equal(op.result.length,2);
    for(const instance of op.result){
        const copy=instance.$node.scripts[0];
        assert.equal(get(copy.inventory,'gOLD'),17);
        assert.equal(get(copy.inventory,'peer').$node,s.childNodes(instance.$node)[0]);
        assert.equal(get(get(copy.nested,'Rooms'),'West'),3);
        assert.equal(get(copy.pointer.inventory,'slot'),14);
        call(copy.inventory,'Remove','Gold');
        call(get(copy.nested,'Rooms'),'Clear');
    }
});

test('overwriting existing dictionary fields retains the live comparer and skips invalid entries only on load',()=>{
    const {s,host,logs,call,get}=match();
    const field=host.inventory;
    s.assignFields(host,{inventory:saved(['Tea',2],['tea',3],[null,4],['coffee',7])});
    assert.equal(field,host.inventory);
    assert.equal(get(field,'TEA'),2);
    assert.equal(get(field,'COFFEE'),7);
    assert.equal(logs.length,1);
    assert.match(logs[0],/2 duplicate or invalid/);
    assert.throws(()=>call(field,'Add','tea',1),{$type:'System.ArgumentException'});
    assert.throws(()=>call(field,'Add',null,8),{$type:'System.ArgumentNullException'});
    s.assignFields(host,{inventory:saved()});
    assert.equal(field.map.size,0);
    host.inventory=null;
    s.assignFields(host,{inventory:saved(['a',1],['A',2])});
    assert.equal(host.inventory.map.size,2);
});
