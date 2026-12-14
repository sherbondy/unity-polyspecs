import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScreenMapping} from '../tools/runtime.mjs';
import {gameScreen} from '../tools/game-screen.mjs';

const source=readFileSync('Validation/Interop/FieldNotesTrace.js','utf8')+';polyExtension.beforeTick';
function mount(){
    // Supply recognizable per-frame pixels in Node. The signed Simulator
    // trace repeats the same playthrough with the real camera surface.
    let shots=0;
    const {state:s,tick,script}=play('field-notes',new Map(),{
        readTexture(t){
            assert.equal(t.id,g.live.id);
            assert.equal(t.width,640);assert.equal(t.height,360);
            return new Uint8Array(t.width*t.height*4).fill(++shots*53);
        }
    });
    const g=script('FieldNotes');
    const controls=gameScreen(s,polyScreenMapping);
    return {s,g,controls,shots:()=>shots,step(dt=1/60){tick(1,dt);return s.targets.passes()}};
}

test('Field Notes takes three distinct photos from a virtual camera and releases the prints on replay',()=>{
    for(const hz of [12,24,30,60,90,120]){
        const {s,g,step,shots,controls}=mount();
        const results=[];
        const before=runInNewContext(source,{print:line=>results.push(line)},{timeout:2000});
        for(let i=0;i<1000&&!results.length;i++){
            before(s,controls.send);
            const passes=step(1/hz);
            assert.equal(passes.length,1);
            assert.equal(passes[0].info.target,g.live.id);
            assert.equal(passes[0].info.mask,1<<28);
            assert.equal(s.targets.allocated,640*360+g.count*256*144);
        }
        assert.equal(results.length,1,hz+' Hz');
        assert.match(results[0],/three distinct captures and reset PASS/);
        assert.equal(shots(),3);
        assert.equal(s.targets.active,null);
        assert.equal(Object.keys(s.targets.pool).length,1);
        assert.equal(g.count,0);
    }
});

test('The bracket stays selectable, cancelling a pinch abandons it and disabling the scene retires the monitor',()=>{
    const {s,g,step,shots,controls}=mount();
    for(let i=0;i<3;i++)step();
    const key=g.subjects[0].key;
    controls.aim(key);step();
    assert.equal(g.hover,0);
    controls.aim(key,true);step();
    controls.send({cancel:true,slot:2});step();
    assert.equal(g.focus,-1);
    assert.equal(shots(),0);
    for(const held of [false,true,false]){controls.aim(key,held);step()}
    assert.equal(g.focus,0);
    for(let i=0;i<40;i++)step();
    assert.ok(g.ready);
    const active=on=>s.call('GameObject','SetActive',g.$node.components.GameObject,[on]);
    const previous=g.live;
    active(false);assert.equal(step().length,0);
    assert.equal(s.targets.allocated,0);
    assert.ok(previous.$dead);
    active(true);assert.equal(step().length,1);
    assert.notEqual(g.live.id,previous.id);
    assert.equal(g.focus,-1);
    assert.equal(shots(),0);
});
