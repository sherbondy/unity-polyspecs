import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function setup(){
    const app=play('orbit-foundry');
    const {state:s,tick,script}=app;
    tick(2);
    const g=script('OrbitFoundry');
    function at(n,held){
        const {x,y}=s.call('Camera','WorldToViewportPoint',s.component(s.map[app.doc.camera],'Camera'),[s.world(n.$node).p]);
        s.pointer(x,y,held);tick(2);
    }
    function click(target){at(target,true);at(target,false)}
    function drag(i,dest=g.docks[i]){
        at(g.planets[i],true);at(dest,true);at(dest,false);
        tick(20);
    }
    return {...app,s,g,at,click,drag};
}
test('Orbit Foundry plays through three ray selections, matches sockets once and releases them on reset',()=>{
    const {g,drag,click,messages}=setup();
    click(g.guide);assert.equal(g.routes.$node.active,true);
    for(let i=0;i<3;i++){
        drag(i);
        assert.equal(g.filled,i+1);
        assert.equal(g.grabs,i+1);
        assert.equal(g.beacons[i].$node.active,true);
    }
    assert.equal(g.score.$node.label.text,'3 / 3');
    assert.ok(g.won);
    assert.deepEqual(messages,[['foundry.complete','3']]);
    click(g.reset);
    assert.equal(g.filled,0);assert.equal(g.grabs,0);
    for(let i=0;i<3;i++){
        assert.equal(g.docks[i].selected,null);
        assert.equal(g.planets[i].selectors.length,0);
        assert.deepEqual(g.planets[i].$node.p,g.homes[i].$node.p);
    }
    assert.equal(g.routes.$node.active,false);
    assert.deepEqual(messages,[['foundry.complete','3']]);
    drag(0,g.docks[1]);assert.equal(g.filled,0);
});
test('Orbit Foundry responds to the compiled gesture event and releases a dock to the right hand',()=>{
    const {g,drag,s,tick}=setup();
    const right=(x,y,z,held=false,curl=0)=>s.spatial.update(hand(2,x,y,z,held,{curl}));
    right(1,1,0,false,24);tick(42);
    assert.equal(g.routes.$node.active,true);
    tick(90);assert.equal(g.routes.$node.active,true);
    s.spatial.update({slot:2,cancel:true});tick();
    drag(0);assert.equal(g.filled,1);
    right(0,.218,-.045,true);tick();
    assert.equal(g.filled,0);
    assert.equal(g.planets[0].selectors[0].near,true);
    right(.2,.45,-.06,true);tick(3);
    right(.2,.45,-.06,false);tick(24);
    assert.equal(g.grabs,2);assert.equal(g.filled,0);
});
