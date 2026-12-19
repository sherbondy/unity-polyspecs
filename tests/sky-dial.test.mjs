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

test('projected hands keep distinct panel capture across ray, poke, touchscreen and loss',()=>{
    const {state:s,tick,script}=play('sky-dial');
    const game=script('SkyDial'),left=game['<Left>k__BackingField'],right=game['<Right>k__BackingField'];
    const {point,cancel}=panelInput(s,polyScreenMapping);
    const capture=id=>s.call('UIElements.PointerCaptureHelper','GetCapturingElement',null,[left.panel,id]);
    const screen=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth,s.doc.screenPoke);
    const {submit}=panelInput(s,polyScreenMapping);
    const poke=(slot,x,y,depth)=>{
        const joints=new Array(182).fill(0);
        joints[70]=(x/960-.5)*screen.width;
        joints[71]=(.5-y/600)*screen.height;
        joints[72]=screen.distance-depth;joints[76]=1;
        submit({slot,mode:1,x:.5,y:.5,held:false,strength:0,mask:1<<10,joints,ray:[0,0,0,1,0,0]});
    };
    tick(4);
    poke(1,367,282,2.6);poke(2,593,282,2.6);tick();
    point(1,367,282,true);poke(2,593,282,.1);tick();
    assert.deepEqual([left.owner,right.owner],[23,24]);
    const check=()=>{
        assert.equal(capture(23)===left,true);
        assert.equal(capture(24)===right,true);
        assert.equal(capture(1),null);
        assert.deepEqual([left.captures,right.captures],[1,1]);
    };
    check();
    poke(1,244,405,.1);point(2,716,159,true);tick();
    check();
    assert.deepEqual([Math.round(left.angle),Math.round(right.angle)],[90,270]);
    // A simultaneous touch and release on the occupied dial must not
    // release a hand. The compact UI Toolkit touch index here is 1.
    for(const held of [true,false]){
        s.ui.contact(3,367/960,1-282/600,held,false,51,0,true,held?1:0);
        tick();
        assert.equal(s.ui.slots[3].data?.$panelId??null,held?1:null);
        check();
    }
    cancel(1);tick();
    assert.equal(left.canceled,1);
    assert.equal(capture(23),null);assert.equal(capture(24)===right,true);
    point(2,716,159,false);tick();
    assert.equal(right.owner,-1);assert.equal(capture(24),null);
});
