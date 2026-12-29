import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function objects(){
    const state=polyScene({v:1,valueContracts:true,types:{},nodes:[
        {id:1,name:'First'},{id:2,name:'Child',parent:1},{id:3,name:'Third'}]},[]);
    const obj=id=>state.component(state.map[id],'GameObject');
    const dispose=(value,now=true)=>state.call('Object',now?'DestroyImmediate':'Destroy',null,[value]);
    const compare=(a,b)=>state.call('Object','op_Equality',null,[a,b]);
    return {state,first:obj(1),child:obj(2),third:obj(3),dispose,compare};
}
test('Distinct destroyed objects compare equal only to CLR null and their own retained wrapper',()=>{
    const {state:s,first:a,child:b,third:c,dispose,compare}=objects();
    const transform=s.component(s.map[1],'Transform');
    const items=[a,b,transform,c];
    const hash=obj=>s.call('Object','GetHashCode',obj,[]);
    const codes=items.map(hash);
    const held=new Set(items);
    assert.equal(compare(a,null),0);
    assert.equal(compare(b,null),0);
    dispose(a);
    assert.equal(compare(b,null),1);
    assert.equal(compare(c,null),0);
    dispose(c);
    for(const obj of items){
        assert(held.has(obj));
        assert.equal(s.call('Object','op_Implicit',null,[obj]),0);
        assert.equal(compare(obj,null),1);
        assert.equal(compare(null,obj),1);
        assert.equal(s.call('Object','Equals',obj,[null]),1);
        assert.equal(s.call('System.Object','Equals',obj,[null]),1);
        assert.equal(s.call('System.Object','Equals',null,[obj,null]),0);
        assert.equal(s.call('System.Object','ReferenceEquals',null,[obj,null]),0);
        for(const other of items){
            assert.equal(compare(obj,other),+(obj===other));
            assert.equal(s.call('Object','op_Inequality',null,[obj,other]),+(obj!==other));
            assert.equal(s.call('Object','Equals',obj,[other]),+(obj===other));
        }
    }
    assert.deepEqual(items.map(hash),codes);
});

test('Queued destruction keeps identity and native lifetime separate across the end of the frame',()=>{
    const {state:s,first:a,third:b,dispose,compare}=objects();
    dispose(a,false);dispose(b,false);
    assert.equal(compare(a,b),0);
    assert.equal(compare(a,null),0);
    s.tick(1/60);
    assert.equal(compare(a,b),0);
    assert.equal(compare(a,null),1);
    assert.equal(compare(b,null),1);
});
