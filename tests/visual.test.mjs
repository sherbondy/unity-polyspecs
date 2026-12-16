import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {play,polyMath,polyScene,pkg} from '../tools/runtime.mjs';

const {v,ar}=polyMath();

test('Generated Lens host contains no colliding helper declarations',()=>{
    // A duplicate "surface" silently replaced material setup in Lens Studio.
    for(const f of ['lens','engine','geometry','physics','visual','tracking','live','bindings','interaction','ui']){
        const code=readFileSync(resolve(pkg,'Runtime~',f+'.js'),'utf8');
        const names=[...code.matchAll(/^    function (\w+)\(/gm)].map(m=>m[1]);
        assert.equal(new Set(names).size,names.length,f+' duplicate helper');
    }
});

test('C# materials, shared instances, property blocks, atlas metadata and scrolling UVs',()=>{
    const {state:s,doc,script,tick,messages}=play('visual');
    const probe=script('VisualProbe');
    assert.equal(Object.keys(doc.textures).length,1);
    assert.equal(probe.animated.$node.sprite,null);
    tick();
    assert.ok(probe.ready);
    assert.notEqual(probe.sharedA.$node.parts[0].material,probe.sharedB.$node.parts[0].material);
    assert.equal(probe.animated.$node.sprite,probe.frames[0]);
    tick(21);
    assert.equal(probe.animated.$node.sprite,probe.frames[1]);
    tick(38);
    assert.equal(probe.animated.$node.flipX,true);
    const uv=probe.tiled.$node.parts[0].uv;
    assert.equal(uv[0],2);assert.ok(Math.abs(uv[2]-.125)<1e-6);
    assert.deepEqual(messages,[['check.visual','PASS']]);
    const copy=s.duplicate(probe.animated.$node,[]);
    assert.equal(copy.sprite,probe.animated.$node.sprite);
    s.call('SpriteRenderer','set_sprite',probe.animated,[null]);
    assert.equal(probe.animated.$node.sprite,null);
    assert.ok(copy.sprite);
});

test('An override block survives shared material edits. Clearing restores the current base colour',()=>{
    const raw={mesh:'cube',color:[1,1,1,1],materialId:0};
    const s=polyScene({v:1,nodes:[1,2,3].map(id=>({id,kind:'MeshRenderer',parts:[raw]}))},[]);
    const get=id=>s.component(s.map[id],'Renderer');
    const tint=id=>ar(s.map[id].parts[0].color);
    const shared=s.call('Renderer','get_sharedMaterial',get(1),[]);
    assert.equal(s.call('Renderer','get_sharedMaterial',get(2),[]),shared);
    s.call('Material','set_color',shared,[polyMath().color(0,1,1,1)]);
    assert.deepEqual([...tint(3)],[0,1,1,1]);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    s.call('MaterialPropertyBlock','SetColor',block,['_Color',polyMath().color(1,0,0,1)]);
    s.call('Renderer','SetPropertyBlock',get(2),[block]);
    s.call('MaterialPropertyBlock','Clear',block,[]);
    s.call('Material','set_color',shared,[polyMath().color(0,1,0,1)]);
    assert.deepEqual([...tint(1)],[0,1,0,1]);
    assert.deepEqual([...tint(2)],[1,0,0,1]);
    s.call('Renderer','SetPropertyBlock',get(2),[null]);
    assert.deepEqual([...tint(2)],[0,1,0,1]);
    assert.deepEqual(raw.color,[1,1,1,1]);
});

test('Rigidbody2D flags freeze X, Y and rotation independently. No 3D bit assumptions',()=>{
    for(const mask of [0,1,2,4,7]){
        const s=polyScene({v:1,nodes:[{id:1,body:{d2:true,gravity:0,constraints:mask}}]},[]);
        s.map[1].body.velocity=v(2,3);
        s.map[1].body.angular=v(0,0,1);
        s.tick(.01);
        const n=s.map[1];
        assert.equal(n.p.x,mask&1?0:Math.fround(.04));assert.equal(n.p.y,mask&2?0:Math.fround(.06));
        assert.equal(n.body.angular.z,mask&4?0:1);
    }
});

test('A moving body remains in the trigger list through its last overlapping pre-step pose',()=>{
    const phases=[];
    const s=polyScene({v:1,types:{Sensor:{OnTriggerEnter:0,OnTriggerExit:1}},nodes:[
        {id:1,scripts:[{type:'Sensor',enabled:true,fields:{}}],shapes:[{trigger:true}]},
        {id:2,body:{gravity:0},p:[0,.54,0],shapes:[{size:[.1,.1,.1]}]}
    ]},['enter','exit'].map(p=>s=>phases.push([p,s.time.fixedTime,s.map[2].p.y])));
    s.map[2].body.velocity=v(0,1);s.tick(.01);
    assert.deepEqual(phases,[['enter',0,Math.fround(.56)]]);
    s.tick(.01);
    assert.equal(phases[1][0],'exit');assert.equal(phases[1][1],.02);
});
