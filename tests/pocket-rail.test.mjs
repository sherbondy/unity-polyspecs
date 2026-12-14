import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';
import {compareRail} from '../tools/compare-rail.mjs';

test('Pocket Rail evaluates both authored animations at Unity Play Mode phases and weights',()=>{
    const result=compareRail();
    assert.equal(result.frames,334);
    assert.equal(result.transitions,30);
    assert(result.meanMm<.04);
});

test('Pinches and pokes can deliver all parcels without a missed junction at 15 to 120 Hz',()=>{
    const trace=readFileSync('Validation/Interop/RailTrace.js','utf8')+';polyExtension.beforeTick';
    for(const hz of [15,20,24,30,50,60,72,90,120]){
        const {state,tick,script}=play('pocket-rail');
        const results=[];
        const before=runInNewContext(trace,{print:line=>results.push(line)},{timeout:2000});
        for(let i=0;i<hz*12&&!results.length;i++){
            before(state,sample=>state.spatial.update(sample));tick(1,1/hz);
        }
        assert.equal(results.length,1,hz+' Hz');
        assert.match(results[0],/pinch, poke, five parcels, win and reset PASS$/);
        const g=script('PocketRail');
        assert.equal(g.score.$node.label.text,'0 / 5');
        assert(!g.running&&!g.won&&g.loops===0);
    }
});

test('Missed parcels stay through a loop, reset is repeatable and no extra graph is created',()=>{
    const {state,tick,script}=play('pocket-rail');
    tick(3);
    const g=script('PocketRail'),graph=g.graph;
    const position=structuredClone(g.train.$node.p);
    function click(key){
        const p=state.world(g[key].$node).p;
        for(const held of [false,true,false]){
            state.spatial.update({slot:0,x:.5,y:.5,held,strength:+held,ray:[0,0,-2.15,p.x,p.y,2.15+p.z]});
            tick();
        }
    }
    click('sun');tick(60*9);
    assert.equal(g.loops,1);
    assert.equal(g.delivered,2);
    assert(g.cargo.every((item,i)=>!!item.$node.active!==!!g.upper[i]));
    click('moon');tick(60*7);
    assert(g.won&&!g.running&&g.loops===1&&g.delivered===5);
    click('sun');tick(12);
    assert(g.won&&!g.running);
    for(let i=0;i<3;i++){
        click('reset');
        assert.equal(g.graph,graph);
        assert(!g.running&&!g.won&&!g.delivered&&!g.loops);
        assert(g.cargo.every(item=>item.$node.active));
        assert(g.bursts.every(burst=>!burst.$node.active));
        assert.deepEqual({...g.train.$node.p},position);
    }
    click('moon');tick(60*4);
    assert(g.running&&g.delivered===2);
    click('reset');
    assert(!g.running&&!g.delivered);
});
