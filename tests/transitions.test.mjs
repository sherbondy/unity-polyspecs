import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const demo='../Validation/Fixtures/transitions';
const reference=JSON.parse(readFileSync('Validation/Fixtures/transitions/reference.json','utf8'));
const trace=readFileSync('Validation/Interop/TransitionTrace.js','utf8');

test('XRI ray and tracked poke drive Unity Animator triggers, graphic clip curves and Sprite Swaps',()=>{
    for(const hz of [15,30,60,90,120]){
        const messages=[],a=play(demo),s=a.state,animated=s.find('Animator');
        const send=data=>s.spatial.update(data);
        const step=runInNewContext(trace+';polyExtension.beforeTick',{print:x=>messages.push(x)});
        const states=new Set();
        for(let i=0;i<121;i++){
            step(s,send);
            a.tick(1,1/hz);
            if(i>=60||i%6!==4)continue;
            const current=s.call('Animator','GetCurrentAnimatorStateInfo',animated.animator,[0]);
            const expected=reference.find(r=>r.shortNameHash===current.shortNameHash);
            assert(expected);
            states.add(expected.key);
            assert.equal(s.visual.sprites[animated.ui.sprite].name,expected.sprite);
            assert(Math.abs(animated.ui.fill-expected.fill)<1e-6);
        }
        assert.deepEqual([...states].sort(),['Blocked','Contact','Focus','Idle','Over']);
        assert.equal(messages.length,1);
        assert.deepEqual(a.logs,[]);
    }
});

test('A canceled pointer leaves the other hand pressed. Disabling the component clears the override',()=>{
    const a=play(demo),s=a.state,n=s.find('Swatches'),p=s.world(n).p;
    const sprite=()=>s.call('UI.Image','get_overrideSprite',n.components['UI.Image'],[]).name;
    const ray=held=>s.spatial.update(hand(1,p.x,p.y,p.z-.4,held,{ray:[p.x,p.y,p.z-1,0,0,1]}));
    const near=z=>s.spatial.update(hand(2,p.x,p.y,p.z-z,false,{ray:[0,0,0,0,1,0]}));
    a.tick(2);
    ray(true);near(.08);a.tick(2);
    assert.equal(sprite(),'Contact');
    near(.001);a.tick(2);
    assert(s.ui.slots[1].capture&&s.ui.slots[2].capture);
    s.spatial.update({slot:1,cancel:true});a.tick(2);
    assert.equal(sprite(),'Contact');
    s.call('Behaviour','set_enabled',n.control,[false]);
    assert.equal(sprite(),'Idle');
    a.tick(2);assert(!s.ui.slots[2].capture);
    s.call('Behaviour','set_enabled',n.control,[true]);a.tick(1);
    assert.equal(sprite(),'Over');
    s.call('UI.Selectable','set_interactable',n.control,[false]);
    assert.equal(sprite(),'Blocked');
});
