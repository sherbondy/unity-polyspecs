import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';

const input=readFileSync('Validation/Interop/BreakwaterTrace.js','utf8');
test('cloning the heightmap preserves Breakwater’s two-light budget',()=>{
    const {doc,script}=play('breakwater');
    const lights=doc.nodes.filter(n=>n.light);
    assert.deepEqual(lights.map(n=>n.name).sort(),['Ice key','Warm edge']);
    assert.equal(doc.forward.limit,lights.length);
    assert.notEqual(script('Breakwater').waterway,script('Breakwater').original);
});

test('Breakwater clears three channels with rays and pokes at steady and irregular render rates',()=>{
    for(const rate of [15,30,60,90,120,0]){
        const sample=play('breakwater'),s=sample.state;
        const game=sample.script('Breakwater');
        let result;
        const step=runInNewContext(input+'\npolyExtension.beforeTick',{print:t=>result=t});
        const heights=game.original.heights.slice();
        for(let tick=0;tick<1300&&!result;tick++){
            step(s,hand=>s.spatial.update(hand));
            sample.tick(1,1/(rate||[15,24,40,90][tick%4]));
        }
        assert.match(result,/three crossings PASS$/);
        assert.equal(game.crossings,0);
        assert.equal(game.turns,0);
        assert.deepEqual(game.original.heights,heights);
        assert.notEqual(game.original,game.waterway);
        assert.deepEqual(game.waterway.heights,heights);
        assert(game.keys[0].gains>0&&game.keys[0].losses>0);
        assert.deepEqual(sample.logs,[]);
    }
});
test('The virtual display, scroll delta, vector mutation and a short secondary click share the frame boundary',()=>{
    const {state:s,tick}=play('breakwater');
    const display=s.call('Display','get_main',null,[]);
    assert.equal(s.screen.displays[0],display);
    for(const axis of ['Width','Height']){
        const logical=s.call('Screen','get_'+axis.toLowerCase(),null,[]);
        assert.equal(s.call('Display','get_rendering'+axis,display,[]),logical);
        assert.equal(s.call('Display','get_system'+axis,display,[]),logical);
    }
    const v=[{x:0,y:0,z:0}];
    s.call('Vector3','Set',s.ref(v,0),[.25,.5,.75]);
    assert.deepEqual(Object.values(v[0]),[.25,.5,.75]);
    const read=(key,...args)=>s.call('Input',key,null,args);
    s.screen.setMouse({scroll:[.5,-1],secondaryClick:true});
    s.screen.setMouse({scroll:[.25,-2]});
    tick();
    assert.deepEqual(Object.values(read('get_mouseScrollDelta')),[.75,-3]);
    assert(Math.abs(read('GetAxisRaw','Mouse ScrollWheel')+.3)<1e-6);
    assert.equal(read('GetMouseButton',1),0);
    assert.equal(read('GetMouseButtonDown',1),1);
    assert.equal(read('GetMouseButtonUp',1),1);
    tick();
    assert.equal(read('GetMouseButtonUp',1),0);
    assert.equal(read('get_mouseScrollDelta').y,0);
    assert.throws(()=>s.screen.setMouse({scroll:[0,Infinity]}));
});
