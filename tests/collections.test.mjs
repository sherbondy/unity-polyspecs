import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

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
