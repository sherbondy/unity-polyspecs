import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';
import {compareHands,check} from '../tools/hand-shapes.mjs';

test('Replay Unity XR Hands, finger shapes, oriented poses and skeleton on 256 two-sided traces',()=>{
    check(compareHands(play('gestures'),JSON.parse(readFileSync('Examples/gestures/unity.json'))));
});
test('Partially tracked fingers invalidate the affected conditions without dropping a good wrist',()=>{
    const {state,tick,script}=play('gestures');
    const g=script('GestureProbe');
    const data=hand(1,.12,.2,.3);
    state.spatial.update(data);tick(20);
    assert.ok(g.dwell.recognized);
    state.spatial.update({...data,mask:data.mask^(1<<9)});tick(8);
    assert.ok(g.tracker.tracked);
    assert.ok(!g.dwell.recognized);
    assert.equal(g.values[5],-1);assert.equal(g.values[7],-1);
    assert.ok(g.values[10]>=0);
    state.spatial.update(data);tick(16);assert.ok(g.dwell.recognized);
    state.spatial.update({slot:1,cancel:true});tick();assert.ok(!g.dwell.recognized);
});
test('Simultaneous update phases coalesce and shared profile instances retain identity',()=>{
    const {state,tick,scripts}=play('gestures');
    const [a,b]=scripts();
    a.tracker.config.phases=3;
    state.spatial.update(hand(1,0,0,.12));tick(4);
    assert.equal(a.count,4);
    assert.ok(a.profileOk&&b.profileOk);
    assert.equal(a.profile,b.profile);
    assert.equal(a.profile.other.other,a.profile);
    assert.equal(a.profile.shape,a.pose.handShape);
    assert.equal(a.profile.offsets[0],5);
});
