import test from 'node:test';
import assert from 'node:assert/strict';
import {play,polyMath} from '../tools/runtime.mjs';

const M=polyMath();
// Compiled by Validation/Editor/SelectionTrials.cs from the same controls
// and C# used by the Unity Play Mode tests.
const fixture=()=>{
    const app=play('../Validation/Fixtures/selection');
    const s=app.state,g=app.script('SelectionProbe');
    const call=(c,name,...args)=>s.call('UI.Selectable',name,c,args);
    const event=(name,...args)=>s.call('EventSystems.EventSystem',name,g.system,args);
    return {...app,g,s,call,event};
};

test('Archived input records preserve selection, deselection, navigation and change events',()=>{
    const {g,tick,event}=fixture();
    tick(3);
    for(const k of ['focused','clear','first','unchanged','automatic','explicitLink','wrap','restored','filtered'])
        assert.equal(g[k],1,k);
    assert.equal(g.entered,1);assert.equal(g.exited,1);assert.equal(g.changed,1);
    assert.equal(event('get_currentSelectedGameObject'),null);
    assert.equal(event('get_current'),g.system);
    assert.equal(g.entry.value,'Ready');
});
test('Rotation, disabled neighbours, explicit links, Selectable enumeration and control state',()=>{
    const {g,call,s,event}=fixture();
    const root=s.find('Navigation'),right=g.right;
    root.q=M.euler(M.v(16,32,-21));
    const go=c=>s.component(c.$node,'GameObject');
    call(g.left,'Select');
    assert.equal(event('get_currentSelectedGameObject'),go(g.left));
    assert.equal(call(g.left,'FindSelectableOnRight'),right);
    assert.equal(call(g.left,'get_image').$node,g.left.$node);
    call(right,'set_interactable',0);
    assert.equal(call(g.left,'FindSelectableOnRight'),g.far);
    assert.equal(call(g.left,'get_allSelectableCount'),3);
    assert.equal(call(g.left,'get_allSelectablesArray').length,3);
    const buffer=[null,null];
    assert.equal(call(g.left,'AllSelectablesNoAlloc',buffer),2);
    assert.equal(buffer[0],g.left);assert.equal(buffer[1],right);
    const settings=call(g.left,'get_navigation');
    settings.mode=4;settings.selectOnRight=right;
    assert.equal(call(g.left,'FindSelectableOnRight'),g.far);
    call(g.left,'set_navigation',settings);
    assert.equal(call(g.left,'FindSelectableOnRight'),right);
    call(g.left,'set_interactable',0);
    assert.equal(event('get_currentSelectedGameObject'),null);
    event('set_pixelDragThreshold',9);assert.equal(s.ui.navigation.threshold(),9);
    event('set_sendNavigationEvents',0);assert.equal(event('get_sendNavigationEvents'),0);
    assert.equal(event('IsPointerOverGameObject'),0);
});
