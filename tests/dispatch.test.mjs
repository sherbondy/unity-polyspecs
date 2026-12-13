import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/dispatch';
test('C# overrides, explicit interfaces, serialized receivers, struct copies, tuples and event delegates agree with Unity',()=>{
    const app=play(path),probe=app.script('DispatchProbe');
    const expected=JSON.parse(readFileSync(new URL(path+'/reference.json',import.meta.url)));
    app.tick(1);
    for(const [key,value] of Object.entries(expected))assert.equal(probe[key],value,key);
    assert.equal(app.state.component(probe.$node,'PolySpecs.Checks.IDispatchProbe'),probe);
    assert.equal(app.state.as(probe.saved,'PolySpecs.Checks.DispatchProbe+Rule'),probe.saved);
    assert.equal(app.state.as(probe.saved,'PolySpecs.Checks.DispatchProbe+Penalty'),null);
    assert.equal(probe.invoked,0);assert.equal(probe.steps,1);
    app.tick(8);
    assert.equal(probe.invoked,1);assert.equal(probe.steps,2);
    assert.throws(()=>app.state.method(0,null),/Null reference/);
    assert.throws(()=>app.state.method(0,{}),/Unresolved dispatch/);
});
test('Interlocked operations round-trip exact references and compare against the previous value',()=>{
    const s=play(path).state,value={},other={},owner={};
    const cell=s.ref(owner,'field',null);
    const atomic=(op,...args)=>s.call('System.Threading.Interlocked',op,null,[cell,...args]);
    assert.equal(atomic('CompareExchange',value,null),null);
    assert.equal(atomic('CompareExchange',other,null),value);
    assert.equal(owner.field,value);
    assert.equal(atomic('Exchange',2147483647),value);
    assert.equal(atomic('Increment'),-2147483648);
    assert.equal(atomic('Decrement'),2147483647);
    assert.equal(atomic('Add',1),-2147483648);
});
