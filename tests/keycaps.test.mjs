import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function keys(){
    const app=play('../Validation/Fixtures/keycaps'),s=app.state;
    const probe=app.script('KeyProbe');
    app.tick(2);
    return {...app,s,probe};
}

test('A game Button override controls onClick, atlas UVs, colors and pooled text insertion',()=>{
    const {s,probe:g,tick,tap}=keys(),part=g.key.$node.parts[0];
    assert.deepEqual(Array.from(part.uv),[.5,1,0,0]);
    tap();tick(3);tap();tick(3);
    assert.deepEqual([g.key.clicked,g.received,g.key.pressed,g.priorClicks],[2,2,2,2]);
    assert.deepEqual([g.created,g.recycled,g.changed,g.colors,g.icon],[1,2,1,1,1]);
    assert.deepEqual([g.field.value,g.field.focus,g.field.anchor],['U!!X',3,3]);
    assert.deepEqual(Array.from(part.uv),[.5,1,.5,0]);
    assert.equal(g.letters.free.length,1);
    assert.throws(()=>s.call('Pool.LinkedPool`1','Release',g.letters,[g.letters.free[0]]),/already been returned/);
    s.call('UI.Selectable','set_interactable',g.key,[false]);
    tap();assert.equal(g.received,2);
});

test('Reverse legacy playback seeks while running, stops at zero and leaves clones independent',()=>{
    const {s,probe:g,tick}=keys(),dial=g.dial;
    const anim=(name,...args)=>s.call('Animation',name,dial,args);
    const state=anim('get_Item','Fade');
    assert.equal(state,anim('get_Item','Fade'));
    assert.equal(null,anim('get_Item','Absent'));
    const alter=(name,...args)=>s.call('AnimationState',name,state,args);
    assert.equal(alter('get_speed'),-1.5);
    tick(19);assert.ok(Math.abs(alter('get_normalizedTime')-.5)<.0001);
    assert.ok(Math.abs(dial.$node.p.x-.2)<1e-5&&Math.abs(dial.$node.p.y)<1e-5);
    const clone=s.duplicate(dial.$node,[]).animator;
    alter('set_speed',-.75);
    assert.equal(clone.states[0].state.speed,1);
    alter('set_time',.25);anim('Sample');
    assert.ok(Math.abs(dial.$node.p.y+.05)<.00001);
    tick(24);assert.equal(anim('get_isPlaying'),0);assert.equal(alter('get_time'),0);
    assert.ok(Math.abs(dial.$node.p.y+.1)<.00001);
});

test('SPECS enumerates head and tracked hands, and never pretends to supply eye gaze',()=>{
    const {s,probe:g,tick}=keys();
    assert.equal(g.eye,0);assert.equal(g.hand,0);
    const list=[],scan=mask=>s.call('XR.InputDevices','GetDevicesWithCharacteristics',null,[mask,list]);
    scan(1);assert.equal(list.length,1);
    scan(8);assert.equal(list.length,0);
    s.spatial.update(hand(2,0,.5,-1));tick();
    scan(8);assert.deepEqual(list.map(d=>d.role),[3]);assert.equal(g.hand,1);
    scan(16);assert.equal(list.length,0);
    s.spatial.update({slot:2,cancel:true});tick();scan(8);assert.equal(list.length,0);
});
