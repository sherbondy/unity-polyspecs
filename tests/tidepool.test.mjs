import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function dive(dt=1/60){
    const app=play('tidepool');
    const {state:s,tick,doc,script}=app;
    const g=script('Tidepool');
    tick(2,dt);
    function steer(slot,point,held){
        const {x,y,z}=point;
        if(slot===0){
            const screen=s.call('Camera','WorldToViewportPoint',s.component(s.map[doc.camera],'Camera'),[point]);
            s.pointer(screen.x,screen.y,held);
        }else s.spatial.update(hand(slot,0,-1,-1,held,{ray:[0,0,-2.15,x,y,z+2.15]}));
        tick(1,dt);
    }
    function click(item,slot=0){
        const p=s.world(item.$node).p;
        steer(slot,p,true);steer(slot,p,false);
    }
    const advance=t=>tick(Math.ceil(t/dt),dt);
    return {...app,s,g,click,advance,steer};
}
for(const hz of [24,60,90])test('Tidepool at '+hz+' Hz alternates both hand rays and touch, pauses, wins and resets',()=>{
    const {s,g,click,advance,messages,doc}=dive(1/hz);
    assert.equal(doc.sprites.length,13);
    const sheets=[...new Set(doc.sprites.map(sprite=>sprite.texture))];
    assert.deepEqual(sheets.map(id=>doc.textureInfo[id].name).sort(),['Lagoon','Swimmers']);
    const glyphs=doc.fonts[0].world.material.texture;
    assert(!sheets.includes(glyphs)&&doc.fonts[0].world.glyphs.length>0);
    assert.deepEqual(Object.keys(doc.textures).sort(),[...sheets,glyphs].sort());
    const route=[1,2,3,4,5,0];
    for(const [i,id] of route.entries()){
        click(g.pearls[id],i%3);
        if(i===0){
            advance(.2);click(g.pauseButton,2);
            assert.ok(g.paused);
            const clock=g.seconds;
            advance(.25);
            assert.equal(g.seconds,clock);
            click(g.pauseButton,1);assert.ok(!g.paused);
        }
        advance(1.36);
        assert.equal(g.score,i+1);
        assert.equal(g.lives,3);
    }
    assert.ok(g.ended);assert.deepEqual(messages,[['tidepool.result','6']]);
    click(g.resetButton);
    assert.ok(!g.ended&&!g.started);
    assert.equal(g.seconds,45);assert.equal(g.score,0);
    assert.ok(g.pearls.every(c=>s.active(c.$node)));
});

test('Tidepool holds pointer ownership and accepts another hand after tracking loss',()=>{
    const {g,steer,s,tick}=dive();
    const top={x:.34,y:.24,z:0},bottom={x:.32,y:-.24,z:0};
    steer(1,top,true);steer(2,bottom,true);
    assert.equal(g.pointer,1);assert.ok(g.destination.y>0);
    s.spatial.update({slot:1,cancel:true});tick();
    assert.equal(g.pointer,-1);
    steer(2,bottom,false);steer(2,bottom,true);
    assert.equal(g.pointer,2);assert.ok(g.destination.y<0);
});

test('Tidepool stings take one life, immunity protects the respawn, time out ends once',()=>{
    const {g,s,click,tick,advance,messages}=dive();
    click(g.pearls[1]);
    s.move(g.$node,s.world(g.jellies[0].$node).p);
    tick(3);assert.equal(g.lives,2);
    s.move(g.$node,s.world(g.jellies[1].$node).p);
    tick(3);assert.equal(g.lives,2);
    g.seconds=.1;
    advance(2);
    assert.ok(g.ended);assert.equal(g.seconds,0);
    assert.deepEqual(messages,[['tidepool.result','0']]);
});
