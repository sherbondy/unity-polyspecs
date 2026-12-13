import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

test('C# replay exercises the same hand actions, callbacks and tracking loss as Lens Studio',()=>{
    const log=[];
    const source=readFileSync('Validation/Interop/ActionTrace.js','utf8');
    const extension=runInNewContext(source+';polyExtension',{print:m=>log.push(m),global:{PolySpecs:{submit:d=>state.spatial.update(d)}}});
    const {state,tick,script}=play('action-events',new Map(),{send:extension});
    tick(16);
    assert.deepEqual(log,['[PolySpecs] XR Input Actions PASS']);
    const game=script('ActionProbe');
    assert.equal(game.presses,1);
    assert.equal(game.releases,1);
    assert.equal(game.handPresses,1);
    assert.equal(game.held,4);
    assert.equal(game.pressed,0);
});
test('Right pinch and left poke share Unity action references and support repeated subscription',()=>{
    const {state:s,tick,script}=play('action-events');
    const g=script('ActionProbe');g.trace=0;
    tick();
    s.spatial.update(hand(1,-.2,0,1,false));
    s.spatial.update(hand(2,.1,0,1,true));
    tick();
    assert.equal(g.wasPerformed,1);assert.equal(g.performed,1);assert.equal(g.handPresses,1);
    assert.equal(g.tip.x,-.2);assert.equal(g.joint.x,-.2);assert.equal(g.clicks,1);
    tick(4);
    assert.equal(g.wasPerformed,0);assert.equal(g.performed,1);
    s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(g.canceled,1);assert.equal(g.deviceUp,1);assert.equal(g.releases,1);
    s.enable(g.$node,false);tick();s.enable(g.$node,true);tick();
    s.spatial.update(hand(2,.1,0,1,true));tick();
    assert.equal(g.performed,2);assert.equal(g.handPresses,2);assert.equal(g.clicks,2);
});

test('A hovering second hand cannot redirect a just-released primary swipe',()=>{
    const {state:s,tick}=play('action-events');
    const send=(slot,x,held=false)=>s.spatial.update({slot,x,y:.45,held});
    tick();
    send(1,.2,true);tick();
    send(1,.6,true);send(2,.93);tick();
    assert.equal(s.input.point.x,.6);
    send(1,.7);send(2,.94);
    assert.equal(s.input.up,true);assert.equal(s.input.point.x,.7);
    tick();
    send(2,.83);assert.equal(s.input.point.x,.83);
    send(2,.8,true);tick();
    s.spatial.update({slot:2,cancel:true});send(1,.12);
    assert.equal(s.input.up,true);assert.equal(s.input.point.x,.8);
});
