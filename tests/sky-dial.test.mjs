import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScreenMapping} from '../tools/runtime.mjs';
import {panelInput} from '../docs/web/sky-input.js';

const trace=readFileSync('Validation/Interop/SkyDialTrace.js','utf8');
test('Sky Dial matches with independent rays, contact, tracking loss and one-handed input',()=>{
    for(const hz of [15,24,30,60,90,120]){
        const {state:s,tick,script}=play('sky-dial');
        const {submit}=panelInput(s,polyScreenMapping);
        const messages=[];
        const run=runInNewContext(trace+';polyExtension.beforeTick',{print:m=>messages.push(m)});
        for(let i=0;i<440;i++){
            run(s,submit);
            tick(1,1/hz);
        }
        assert.equal(messages.length,1,hz+' Hz');
        assert.match(messages[0],/three links and restart PASS/);
        const game=script('SkyDial');
        assert.equal(game.flight.links,0);
        assert.equal(game['<Restarts>k__BackingField'],1);
        assert.equal(s.find('Progress').ui.draw[0],440);
    }
});

test('Sky Dial keeps non-control artwork transparent, honors ownership and cancels an interrupted reset',()=>{
    const {state:s,tick,script}=play('sky-dial');
    const game=script('SkyDial'),left=game['<Left>k__BackingField'];
    const {point,cancel}=panelInput(s,polyScreenMapping);
    tick(3);
    assert.equal(left.node.parts[0].displayColor.a,0);
    assert.equal(game.sky.node.parts[0].displayColor.a,0);
    const stars=game.sky.paint.nodes[0].parts[0].picture;
    point(1,367,282,true);tick();
    const owner=left.owner;
    assert.ok(owner>=23);
    point(2,244,405,true);tick();
    assert.equal(left.owner,owner);
    assert.ok(Math.abs(left.angle)<.01);
    cancel(2);tick();
    assert.equal(left.owner,owner);
    assert.equal(left.canceled??0,0);
    point(1,1020,282,true);tick();
    assert.equal(left.canceled,1);
    assert.equal(left.owner,-1);
    point(1,844,44,false);tick();
    point(1,844,44,true);tick();
    assert.ok(game.resetHeld);
    cancel(1);tick(3);
    assert.ok(!game.resetHeld);
    assert.equal(game['<Restarts>k__BackingField']??0,0);
    assert.equal(stars,game.sky.paint.nodes[0].parts[0].picture);
});
