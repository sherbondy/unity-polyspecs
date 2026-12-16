import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyMath} from '../tools/runtime.mjs';

const demo='../Validation/Fixtures/scroll';
const reference=JSON.parse(readFileSync('Validation/Fixtures/scroll/reference.json','utf8'));
const source=readFileSync('Validation/Interop/ScrollTrace.js','utf8');
const read=runInNewContext(source+';scrollState');
const {v2}=polyMath();

test('48 Unity Play Mode layouts agree on 2352 fields, including auto-expansion, disabled axes and stepped thumb offsets',()=>{
    for(const hz of [15,30,60,90,120]){
        const a=play(demo),probe=a.script('ScrollProbe');
        let worst=0;
        assert.equal(reference.length,48);
        for(const [i,expected] of reference.entries()){
            a.tick(4,1/hz);
            assert.equal(probe.step,i+1);
            const actual=read(a.state);
            assert.equal(actual.length,49);
            for(const [j,n] of expected.entries()){
                const d=Math.abs(actual[j]-n);
                assert(d<.0001,`${hz} Hz, case ${i}, field ${j}: ${actual[j]} vs ${n}`);
                worst=Math.max(worst,d);
            }
        }
        assert.equal(probe.checks,48);
        assert.deepEqual(a.logs,[]);
        assert.deepEqual(a.messages,[['scroll.result','48']]);
        assert(worst<.0001);
    }
});

test('Removing an assigned scrollbar or viewport refreshes layout and detaches its callback',()=>{
    const a=play(demo),s=a.state;
    a.tick(16);
    const c=s.find('Panel').scroll;
    const call=(key,...args)=>s.call('UI.ScrollRect',key,c,args);
    const bar=call('get_verticalScrollbar'),viewport=call('get_viewport'),content=call('get_content');
    assert.equal(bar.scroll,c);
    assert.equal(viewport.$node.rect[2],158);
    call('set_verticalScrollbar',null);
    s.ui.refresh();
    assert.equal(bar.scroll,null);
    assert.equal(call('get_verticalScrollbar'),null);
    assert.equal(viewport.$node.rect[2],172);
    call('set_verticalScrollbar',bar);
    call('set_verticalScrollbarSpacing',6);
    s.ui.refresh();
    assert.equal(viewport.$node.rect[2],155);
    assert.equal(bar.scroll,c);
    call('set_content',null);s.ui.refresh();
    assert.equal(call('IsActive'),0);
    call('set_normalizedPosition',v2(1,1));
    call('set_content',content);s.ui.refresh();
    assert.equal(call('IsActive'),1);
    call('set_viewport',null);
    assert.equal(call('get_viewport'),null);
    assert.equal(c.viewport,c.$node.id);
    assert.equal(call('IsActive'),1);
    const copy=s.duplicate(c.$node,[]).scroll;
    assert.equal(s.call('UI.ScrollRect','get_viewport',copy,[]),null);
    assert.equal(copy.viewport,copy.$node.id);
    call('set_viewport',viewport);s.ui.refresh();
    assert.equal(call('get_viewport'),viewport);
});

test('The scrollbar exposes the stepped value and clamps the handle even during elastic overscroll',()=>{
    const a=play(demo),s=a.state;
    a.tick(4);
    const bar=s.find('Free').control;
    const call=(key,...args)=>s.call('UI.Scrollbar',key,bar,args);
    call('set_numberOfSteps',5);
    call('SetValueWithoutNotify',.125);
    assert.equal(call('get_value'),0);
    call('SetValueWithoutNotify',.375);
    assert.equal(call('get_value'),.5);
    call('set_numberOfSteps',0);
    assert.equal(call('get_value'),.375);
    call('set_size',.2);
    call('set_value',1.1);
    assert.equal(call('get_value'),1.1);
    const handle=call('get_handleRect').$node;
    assert.equal(handle.ui.anchorMin.x,.8);
    assert.equal(handle.ui.anchorMax.x,1);
    call('set_size',2);
    assert.equal(call('get_size'),1);
    call('SetDirection',3,true);
    assert.equal(call('get_direction'),3);
    assert.equal(handle.ui.anchorMax.y,1);
});

test('A copied ScrollRect remaps bars and viewport, preserves visibility and starts at rest',()=>{
    const a=play(demo),s=a.state;
    a.tick(16);
    const root=s.find('Panel'),original=root.scroll;
    const call=(x,name,...args)=>s.call('UI.ScrollRect',name,x,args);
    call(original,'set_velocity',v2(2,3));
    call(original,'set_verticalScrollbarSpacing',8);
    const other=s.duplicate(root,[s.map[root.parent].components.Transform,false]).scroll;
    s.ui.refresh();
    assert.equal(call(other,'get_verticalScrollbarSpacing'),8);
    assert.notEqual(other.viewport,original.viewport);
    assert.notEqual(other.content,original.content);
    assert.equal(other.velocity.y,0);
    assert.equal(s.map[other.bars[1]].control.scroll,other);
    assert.equal(s.map[original.bars[1]].control.scroll,original);
    call(other,'set_verticalScrollbar',null);
    assert(call(original,'get_verticalScrollbar'));
    call(other,'set_verticalScrollbarSpacing',2);
    assert.equal(call(original,'get_verticalScrollbarSpacing'),8);
});
