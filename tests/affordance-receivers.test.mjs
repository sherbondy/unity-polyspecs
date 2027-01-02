import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';

const path='../Validation/Fixtures/responses';
const prefix='XR.Interaction.Toolkit.AffordanceSystem.State.';
function rig(){
    const app=play(path),s=app.state;
    app.tick(2);
    const target=app.script('ResponseProbe').source;
    const hand=s.map[3].responses.find(c=>c.role==='pointer');
    const call=(c,n,...args)=>s.call(c.$type,n,c,args);
    return {s,app,target,hand,call};
}

test('Temporary affordance receivers keep the serialized sources on both sides of interaction',()=>{
    const {app,target,hand,call}=rig();
    for(const [provider,key] of [[target,'interactableSource'],[hand,'interactorSource']]){
        const source=call(provider,'get_'+key);
        assert.ok(source);
        const snapshot=provider.currentAffordanceStateData.Value;
        assert.equal(call(provider,'SetBoundInteractionReceiver',null),0);
        app.tick();
        assert.equal(call(provider,'get_'+key),source);
        assert.deepEqual(provider.currentAffordanceStateData.Value,snapshot);
        assert.equal(call(provider,'SetBoundInteractionReceiver',source),1);
        call(provider,'set_'+key,null);
        assert.equal(call(provider,'get_'+key),null);
        assert.equal(call(provider,'SetBoundInteractionReceiver',source),1);
        assert.equal(call(provider,'get_'+key),null);
        call(provider,'set_'+key,source);
        assert.equal(call(provider,'get_'+key),source);
    }
});
test('Focus drives its own state until hover and selection take priority, with independent opt-out',()=>{
    const {s,target,call}=rig();
    const x=target.interactableSource;
    const refresh=()=>{
        call(target,'RefreshState');
        return target.currentAffordanceStateData.Value;
    };
    call(target,'set_ignoreFocusEvents',0);
    call(target,'set_selectClickAnimationMode',0);
    x.focusing.push({});
    assert.equal(refresh().stateIndex,6);
    assert.equal(refresh().stateTransitionIncrement,255);
    call(target,'set_ignoreFocusEvents',1);
    assert.equal(refresh().stateIndex,1);
    call(target,'set_ignoreFocusEvents',0);
    const p=s.map[3].pointer;
    x.hovers.push(p);
    assert.equal(refresh().stateIndex,2);
    x.selectors.push(p);
    assert.equal(refresh().stateIndex,4);
    x.hovers.length=x.selectors.length=0;
    assert.equal(refresh().stateIndex,6);
    x.focusing.length=0;
    assert.equal(refresh().stateIndex,1);
    const names=['disabled','idle','hovered','hoveredPriority','selected','activated','focused'];
    for(let i=0;i<names.length;i++){
        const key='get_'+names[i]+'State';
        const data=s.call(prefix+'AffordanceStateShortcuts',key,null,[]);
        assert.equal(data.stateIndex,i);
        assert.equal(data.stateTransitionAmountFloat,i===2||i===3?0:1);
    }
});
