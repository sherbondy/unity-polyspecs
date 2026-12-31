import test from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,play,polyScene} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

test('XRI value readers run explicit game interfaces and manual buttons wait for the next input frame',()=>{
    const app=play('../Validation/Fixtures/readers'),r=app.script('ReaderProbe');
    app.tick();
    assert.deepEqual([r.manual,r.delegated,r.customValue,r.delayed,r.pressed,r.released],[1,1,.375,1,0,0]);
    app.tick();assert.deepEqual([r.pressed,r.released],[1,0]);
    app.tick();assert.deepEqual([r.pressed,r.released],[1,1]);
    app.tick(3);assert.deepEqual(app.logs,['PolySpecs XRI readers PASS']);
});
test('A serialized XRInputValueReader direct action and a referenced action track different hands',()=>{
    const app=play('../Validation/Fixtures/readers'),r=app.script('ReaderProbe');
    app.tick(3);
    const input=(slot,strength)=>app.state.spatial.update({...hand(slot,0,0,0),strength});
    input(1,.28);input(2,.72);app.tick();
    assert.deepEqual([r.directValue,r.linkedValue],[.72,.28]);
    input(1,.88);input(2,0);app.tick();
    assert.deepEqual([r.directValue,r.linkedValue],[0,.88]);
    app.state.readers.call(r.direct.$type,'DisableDirectActionIfModeUsed',r.direct,[]);
    input(2,.45);app.tick();
    assert.deepEqual([r.directValue,r.linkedValue],[0,.88]);
});

test('Per-target pressure reports the closest active fingertip and clears on final exit',()=>{
    const scene=loadExample('hand-lab');
    scene.doc.reactive=scene.doc.feedback=true;
    const {state:s,script,tick}=play(null,new Map(),{},scene),g=script('HandLab');
    tick(3);
    const caster=s.nodes.find(n=>n.raycaster).raycaster;
    const stream=control=>s.feedback.call(caster.$type,'GetPokeStateDataForTarget',caster,[s.component(control.$node,'Transform')]);
    const pad=stream(g.pad),other=stream(g.wires);
    const move=(slot,z)=>{
        const p=s.world(g.pad.$node).p;
        s.spatial.update(hand(slot,p.x,p.y,p.z-z,false,{ray:[0,0,-2,0,1,0]}));
        tick(2);
    };
    move(1,.2);move(2,.2);move(1,.07);move(2,.035);
    assert.ok(Math.abs(pad.Value.interactionStrength-.75)<1e-6);
    assert.equal(pad.Value.axisNormal.z,-1);
    move(1,0);assert.equal(pad.Value.meetsRequirements,1);
    move(1,.24);assert.ok(Math.abs(pad.Value.interactionStrength-.75)<1e-6);
    assert.equal(pad.Value.meetsRequirements,0);
    move(2,.24);assert.equal(pad.Value.target,null);assert.equal(pad.Value.interactionStrength,0);
    assert.equal(other.Value.target,null);
    assert.equal(g.taps,1);
});

for(const full of [false,true])test('Serialized action references resolve before their '+(full?'asset':'compact map')+' and follow Set',()=>{
    const input=[
        {type:'reference',action:2},
        {type:'property',reference:0,action:-1},
        {type:'action',map:3,name:'Select',kind:1,expected:'Button',bindings:[{path:'<Keyboard>/space'}]},
        {type:'map',name:'Player',actions:[2]},
        {type:'action',map:5,name:'Cancel',kind:1,expected:'Button',bindings:[{path:'<Keyboard>/escape'}]},
        {type:'map',name:'UI',actions:[4]},
        {type:'asset',name:'Game',maps:full?[3,5]:[5]}
    ];
    const s=polyScene({v:1,input,nodes:[]},[]),io=s.actions;
    const [ref,property,select,map,cancel,,asset]=input.map((_,i)=>io.at(i));
    const set=a=>io.call('InputSystem.InputActionReference','Set',ref,[a]);
    const confirm=a=>{
        assert.equal(io.call('InputSystem.InputActionReference','get_action',ref,[]),a);
        assert.equal(io.call('InputSystem.InputActionProperty','get_action',property,[]),a);
        assert.equal(io.call('InputSystem.InputActionReference','op_Implicit',null,[ref]),a);
    };
    assert.equal(select.map,map);
    confirm(select);
    assert.throws(()=>set({name:'Loose'}),/belong/);
    confirm(select);
    set(null);
    confirm(null);
    if(!full)assert.throws(()=>set(select),/belong/);
    set(cancel);
    confirm(cancel);
    asset.$dead=true;
    confirm(null);
});

test('An unassigned reader does not require the Input System runtime',()=>{
    const s=polyScene({v:1,readers:true,nodes:[]},[]);
    const api='XR.Interaction.Toolkit.Inputs.Readers.XRInputButtonReader';
    const empty={button:true,inputSourceMode:2,valueType:'System.Single'};
    assert.equal(s.readers.call(api,'ReadIsPerformed',empty,[]),0);
    assert.equal(s.readers.call(api,'ReadValue',empty,[]),0);
});
