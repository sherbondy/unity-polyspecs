import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

test('Enhanced Touch resolves the sending hand independently of finger and contact reuse',()=>{
    const state=polyScene({v:1,camera:1,aspect:2,touches:true,input:[],xr:{hands:true},nodes:[{id:1,camera:true}]},[]);
    const source=touch=>{
        const out=[-1];
        const found=state.call('PolySpecs.SpatialInput','TryGetSource',null,[touch,state.ref(out,0)]);
        return [found,out[0]];
    };
    const frame=()=>{
        state.tick(.05);
        return Array.from(state.call('InputSystem.EnhancedTouch.Touch','get_activeTouches',null,[]));
    };
    const sample=(index,x=.35,held=true)=>state.contacts.sample(index,x,.5,held);
    const support=key=>state.call('InputSystem.EnhancedTouch.EnhancedTouchSupport',key,null,[]);
    support('Enable');
    sample(2);sample(1);sample(0);sample(4);
    const batch=frame();
    assert.deepEqual(batch.map(source),[[1,2],[1,1],[1,0],[0,0]]);
    assert.deepEqual(source(null),[0,0]);
    const old=batch[0];
    state.contacts.end(2);
    const end=frame().find(t=>t.touchId===old.touchId);
    assert.deepEqual(source(end),[1,2]);
    frame();
    sample(5);
    const next=frame().find(t=>t.touchId!==old.touchId&&t.finger===old.finger);
    assert.ok(next);
    assert.deepEqual(source(next),[0,0]);
    assert.deepEqual(source(old),[1,2]);
    for(let i=0;i<68;i++){sample(5,i*.012);frame()}
    assert.deepEqual(source(old),[0,0]);
    support('Disable');
    assert.deepEqual(source(batch[1]),[0,0]);
});
