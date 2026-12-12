import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function start(){
    const app=play('lantern-trail');
    const {state:s,tick}=app;
    const g=app.script('LanternTrail');
    function tap(go,offset=0){
        const point={...s.world(go.$node).p};point.y+=offset;
        const {x,y}=s.call('Camera','WorldToViewportPoint',s.component(s.map[app.doc.camera],'Camera'),[point]);
        s.pointer(x,y,true);tick(2);s.pointer(x,y,false);tick(2);
    }
    tick(5);
    return {...app,s,g,tap};
}
test('Follow camera, activated XRI colliders and animation events survive a full crossing',()=>{
    const {g,tap,tick,messages}=start();
    for (const i of [0,2,5,6,8,10]){
        assert.equal(g.choices[i].$node.active,true);
        tap(g.choices[i]);
        assert.ok(g.leaping);
        tick(15);
        assert.ok(g.traveler.$node.p.y>.14);
        tick(80);
        const column=Math.floor(i/2)+1;
        assert.ok(!g.leaping);
        assert.equal(g.step,column);
        assert.equal(g.beats,column);
        assert.ok(g.lanterns[i].$node.active);
        assert.ok(Math.abs(g.view.$node.p.x-.417*column-(column===6?-.004:.176))<.002);
    }
    assert.ok(g.over);
    assert.equal(g.status.$node.label.text,'Pip is home!');
    assert.deepEqual(messages,[['trail.result','6 / 6']]);
    tap(g.resetButton);
    assert.equal(g.beats,0);
    assert.equal(g.step,0);
    assert.equal(g.start.$node.active,true);
    assert.ok(!g.over);
    assert.ok(Math.abs(g.view.$node.p.x-.176)<1e-4);
});
test('Double presses are debounced and the game can be played again after a loss',()=>{
    const {g,tap,tick,messages}=start();
    tap(g.companion,.2);
    assert.equal(g.status.$node.label.text,'Pip says hello!');
    tick(64);
    for(let miss=1;miss<=3;miss++){
        tap(g.choices[1]);tap(g.choices[1]);
        assert.equal(g.misses,miss);
        tick(45);
    }
    assert.ok(g.over);
    assert.deepEqual(messages,[['trail.result','0 / 6']]);
    tap(g.resetButton);
    tap(g.choices[0]);tick(70);
    assert.equal(g.step,1);
    assert.equal(g.misses,0);
});
test('Right-hand V-sign triggers the same hint as a button without false repeats',()=>{
    const {g,s,tick,tap}=start();
    s.spatial.update(hand(2,1,1,1,false,{curl:24}));
    tick(4);assert.ok(!g.highlights[0].$node.active);
    tick(8);assert.ok(!g.highlights[0].$node.active); // 200 ms is short of the 210 ms dwell.
    tick(2);assert.ok(g.highlights[0].$node.active);
    assert.ok(!g.highlights[1].$node.active);
    tick(150);assert.ok(!g.highlights[0].$node.active);
    s.spatial.update({slot:2,cancel:true});
    tick(4);tap(g.hintButton);assert.ok(g.highlights[0].$node.active);
});
