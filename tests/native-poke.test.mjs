import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function lab(){
    const {state:s,script,tick}=play('hand-lab');
    const g=script('HandLab');tick(2);
    function move(item,depth,dx=0,slot=2,n=3){
        const p=s.world(item.$node).p;
        s.spatial.update(hand(slot,p.x+dx,p.y,p.z-depth,false,{ray:[0,0,-2,0,1,0]}));
        tick(n);
    }
    function poke(item,slot=2){
        for(const z of [.22,.12,.08,.05,.02,0,-.01,.05,.1,.2])move(item,z,0,slot);
    }
    return {s,g,tick,move,poke};
}
test('Stock XR Poke Interactors filter 3D keys and toggle UI Interaction independently per hand',()=>{
    const {s,g,poke}=lab();
    for(const p of [g.leftPoke,g.rightPoke]){
        assert.ok(p.$type.endsWith('.XRPokeInteractor')&&p.config.nativePoke);
        assert.equal(p.config.depth,.14);assert.equal(p.config.needsFilter,true);
        assert.equal(p.config.ui,true);assert.equal(p.config.clickDown,true);
    }
    assert.equal(g.gate.filter.direction,3);
    assert.equal(g.gate.filter.angle,70);
    assert.equal(g.gate.filter.offset,.002);
    assert.ok(!g.pad.$node.shapes);
    poke(g.pad);assert.equal(g.taps,1);
    assert.equal(g.entered,1);assert.equal(g.exited,1);
    poke(g.gate);assert.equal(g.rightPoke.config.ui,false);
    poke(g.pad);assert.equal(g.taps,1);assert.equal(g.entered,1);
    poke(g.pad,1);assert.equal(g.taps,2);assert.equal(g.exited,2);
    poke(g.reset);assert.equal(g.taps,0);assert.ok(g.rightPoke.config.ui);
    assert.equal(s.ui.slots[2].hit,null);
});
test('Native poke ignores stationary penetration from behind and rejects sideways 3D entry',()=>{
    const {g,move,s}=lab();
    move(g.pad,-.04);move(g.pad,-.01);move(g.pad,.08);
    assert.equal(g.taps,0);
    move(g.pad,0);assert.equal(g.taps,1);
    move(g.pad,0,0,2,60);assert.equal(g.taps,1);
    s.spatial.update({slot:2,cancel:true});
    move(g.gate,0,-.5);move(g.gate,0,-.15);move(g.gate,0);
    assert.ok(g.rightPoke.config.ui&&g.gate.hovers.length);
    move(g.gate,.19);move(g.gate,.048);move(g.gate,0);
    assert.equal(g.rightPoke.config.ui,false);
});
test('Native contact drives a UI slider drag, click timing and animated focus, then releases on tracking loss',()=>{
    const {g,move,tick,s}=lab();
    const fx=g.pad.$node.scripts[0];
    move(g.pad,.08);assert.ok(fx.focus>0&&fx.hovers===1&&!fx.presses);
    move(g.pad,.001);assert.ok(fx.depth>0&&fx.presses===0&&g.taps===1);
    move(g.pad,.22);tick(15);assert.ok(!fx.outline.$node.active);
    move(g.thickness,.10,-.2);move(g.thickness,0,-.2);assert.ok(g.thickness.value<.8);
    move(g.thickness,-.004,.22);assert.ok(g.thickness.value>1.8);
    assert.equal(s.ui.slots[2].capture,g.thickness);
    s.spatial.update({slot:2,cancel:true});tick(20);
    assert.ok(!s.ui.slots[2].capture&&!s.ui.slots[2].hover);
    assert.equal(g.entered,g.exited);
    s.call(g.rightPoke.$type,'set_clickUIOnDown',g.rightPoke,[false]);
    move(g.pad,.08);move(g.pad,0);
    assert.equal(g.taps,1);assert.equal(fx.presses,1);
    move(g.pad,.06);assert.equal(g.taps,2);
});
test('Unregistered and screen-space canvases never receive stock XRI poke input',()=>{
    const {g,poke,s}=lab(),panel=s.find('Instrument');
    const caster=s.component(panel,'XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster');
    assert.ok(caster?.$enabled);
    s.call('Behaviour','set_enabled',caster,[false]);poke(g.pad);
    assert.equal(g.taps,0);
    s.call('Behaviour','set_enabled',caster,[true]);panel.ui.screen=true;poke(g.pad);
    assert.equal(g.taps,0);assert.equal(g.entered,0);
    panel.ui.screen=false;poke(g.pad);assert.equal(g.taps,1);
});
