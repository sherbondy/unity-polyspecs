import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function fixture(){
    return polyScene({v:1,origin:[0,0,0],rotation:[0,0,0,1],scale:100,nodes:[]},[]);
}

test('a constrained interface call on a class borrows the object behind the argument slot',()=>{
    const s=fixture();
    const row={$type:'Path',buffer:{$type:'Buffer',$struct:true,count:8}};
    const args=[row];
    const slot=s.ref(args,0);
    const receiver=s.receiver(slot);
    assert.equal(receiver,row);
    const target=s.ref(receiver,'buffer',{$struct:true,count:0});
    const length=s.ref(s.get(target),'count',0);
    assert.equal(s.get(length),8);
    s.write(length,12);
    assert.equal(row.buffer.count,12);
    assert.equal(Object.hasOwn(slot,'buffer'),false);
    args[0]={$type:'Path',buffer:null};
    assert.equal(s.receiver(slot),args[0]);
});

test('a constrained call on a struct writes to the referenced slot or box',()=>{
    const s=fixture();
    const data=[{$type:'Counter',$struct:true,count:4}];
    const slot=s.ref(data,0);
    assert.equal(s.receiver(slot),slot);
    const box={$box:true,$type:'Counter',value:s.val(data[0])};
    const receiver=s.receiver(s.ref([box],0));
    assert.equal(s.get(receiver),box.value);
    s.write(s.ref(s.get(receiver),'count'),13);
    assert.equal(box.value.count,13);
    assert.equal(data[0].count,4);
    const primitive=s.ref([7],0);
    assert.equal(s.receiver(primitive),primitive);
    assert.equal(s.receiver(box).owner,box);
});
