import test from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,play,polyScene} from '../tools/runtime.mjs';

const R=2,L=1;
const dist=(a,b,eps=.001)=>assert.ok(Math.abs(a-b)<eps,a+' differs from '+b);
import {hand} from '../tools/hands.mjs';
function session(change=()=>{}){
    const {doc,program}=loadExample('xri');
    const cube=doc.nodes.find(n=>n.interactable);
    const events=[];
    change(cube,doc);
    const s=polyScene(doc,program,{interaction:(id,k,e)=>{if(id===cube.id)events.push([k,e?.isCanceled])}});
    const step=(...list)=>{for(const data of list)s.spatial.update(data);s.tick(1/60)};
    return {s,c:s.map[cube.id],events,step};
}

test('An additive export uses the authored camera and a real viewport ray follows a dragged touch',()=>{
    const {state,tick,doc}=play('xri');
    assert.equal(state.map[doc.camera].name,'Main Camera');
    const cube=state.find('Sample grab');
    state.pointer(.5,.5,true);tick();
    assert.equal(cube.target.selectors.length,1);
    state.pointer(.7,.5,true);tick();assert.ok(cube.p.x>.15);
    state.pointer(.8,.5,false);tick();assert.equal(cube.target.selectors.length,0);
    assert.equal(cube.body.kinematic,true);
});
test('Native XRI selection order, direct manipulation and explicit cancellation',()=>{
    const {s,c,events,step}=session();
    step(hand(R,0,0,1));step(hand(R,0,0,1,true));
    assert.equal(c.target.selectors[0].near,true);
    step(hand(R,.25,0,1,true));dist(c.p.x,.25);
    step({slot:R,cancel:true});
    assert.deepEqual(events.map(x=>x[0]),['firstHoverEntered','hoverEntered','firstSelectEntered','selectEntered',
        'lastSelectExited','selectExited','lastHoverExited','hoverExited']);
    assert.equal(events[5][1],1);
    assert.equal(s.spatial.tracked(R),false);
});
test('Indirect ray persists off target and releases without a second selection',()=>{
    const {c,events,step}=session();
    step(hand(R,0,-.3,.2,true));
    assert.equal(c.target.selectors[0].near,false);
    step(hand(R,0,-.3,.2,true,{ray:[0,0,0,.5,0,1]}));assert.ok(c.p.x>.3);
    step(hand(R,0,-.3,.2,false));assert.equal(c.target.selectors.length,0);
    assert.equal(events.find(e=>e[0]==='selectExited')[1],0);
});
test('Two-hand scale and twist rebase when one side lets go',()=>{
    const {c,step}=session();
    step(hand(L,-.05,0,1,true),hand(R,.05,0,1,true));
    assert.equal(c.target.selectors.length,2);
    step(hand(L,0,-.08,1,true),hand(R,0,.08,1,true));
    assert.ok(c.s.x>.16*1.1);
    dist(Math.abs(c.q.z),Math.SQRT1_2);
    const scale=c.s.x;
    step(hand(L,0,-.08,1,false));
    assert.equal(c.target.selectors.length,1);dist(c.s.x,scale);
    step(hand(R,.2,.08,1,true));dist(c.p.x,.2);
    step(hand(R,.2,.08,1,false));assert.equal(c.target.selectors.length,0);
});
test('Single selection and interactor layer masks apply before acquiring a second hand',()=>{
    const {c,step}=session(x=>{x.interactable.multiple=false});
    step(hand(L,0,0,1,true),hand(R,0,0,1,true));assert.equal(c.target.selectors.length,1);
    const other=session(x=>{x.interactable.layers=0});
    other.step(hand(R,0,0,1,true));assert.equal(other.c.target.selectors.length,0);
});
test('Index contact can press simple targets but never grabs an object without a pinch',()=>{
    const simple=session(x=>{x.interactable.grab=false});
    simple.step(hand(R,0,0,1));assert.equal(simple.c.target.selectors.length,1);
    simple.step(hand(R,.2,0,1));assert.equal(simple.c.target.selectors.length,0);
    const grab=session();grab.step(hand(R,0,0,1));assert.equal(grab.c.target.selectors.length,0);
});
test('Joint validity, curl masks, timed custom gestures and surface expiry',()=>{
    const {s,c,step}=session(x=>{x.gestures=[{source:R,extended:6,curled:24,min:0,max:1,tolerance:.3,hold:.05,release:.05,events:{}}]});
    step(hand(R,0,0,.2,false,{curl:24}));assert.equal(c.gestures[0].recognized,false);
    assert.ok(s.spatial.matches(R,6,24));
    assert.equal(s.spatial.call('PolySpecs.SpecsHands','IsEstimated',null,[R,1]),1);
    step();step();step();assert.equal(c.gestures[0].recognized,true);
    step(hand(R,0,0,.2,false,{curl:24,mask:67108863^(1<<10)}));assert.equal(s.spatial.matches(R,6,24),false);
    step({slot:R,cancel:true});assert.equal(c.gestures[0].recognized,false);
    s.spatial.surface([1,2,3,0,1,0]);
    const available=()=>s.spatial.call('PolySpecs.SpecsSurface','get_Available',null,[]);
    assert.equal(available(),1);for(let i=0;i<16;i++)step();assert.equal(available(),0);
});
test('A socket snaps an unheld item and yields to a subsequent direct hand grab',()=>{
    const {c,step}=session((x,doc)=>doc.nodes.push({id:100,name:'Socket',p:[.05,0,1],interactor:{
        type:'XR.Interaction.Toolkit.Interactors.XRSocketInteractor',socket:true,active:true,radius:.2,delay:.5,layers:1,events:{}}}));
    step();dist(c.p.x,.05);assert.equal(c.target.selectors[0].config.socket,true);
    step(hand(R,.05,0,1,true));assert.equal(c.target.selectors.length,1);assert.equal(c.target.selectors[0].config.source,R);
});
test('XRI selection and activation use independent same-hand joint gestures and balance exits',()=>{
    const {c,events,step}=session((x,doc)=>{
        const n=doc.nodes.find(n=>n.interactor?.source===R);
        const base={source:R,extended:0,min:0,max:1,tolerance:.3,hold:0,release:0,events:{}};
        n.gestures=[{...base,curled:16},{...base,curled:8,distances:[[5,15,0,.012]]}];
        n.interactor.selectGesture={$id:n.id,$gesture:0};
        n.interactor.activateGesture={$id:n.id,$gesture:1};
    });
    const count=k=>events.filter(e=>e[0]===k).length;
    step(hand(L,-.03,0,1,true),hand(R,.03,0,1,true));
    assert.equal(c.target.selectors.length,1);
    step(hand(R,.03,0,1,false,{curl:16}));
    assert.equal(c.target.selectors.length,2);
    assert.equal(count('activated'),0);
    step(hand(R,.03,0,1,false,{curl:24,mask:67108863^(1<<15)}));
    assert.equal(count('activated'),0);
    const outside=hand(R,.03,0,1,false,{curl:24});
    outside.joints[15*7]+=.04;
    step(outside);assert.equal(count('activated'),0);
    step(hand(R,.03,0,1,false,{curl:24}));step();
    assert.equal(count('activated'),1);
    assert.equal(count('deactivated'),0);
    step({slot:R,cancel:true});step();
    assert.equal(count('deactivated'),1);
    assert.equal(c.target.selectors.length,1);
    assert.equal(c.target.selectors[0].config.source,L);
});
test('Hand activation while hovering requires explicit opt-in and clears on loss',()=>{
    const {c,events,s,step}=session();
    const side=s.nodes.find(n=>n.pointer?.config.source===R).pointer;
    const press=()=>s.call('PolySpecs.XR.SpecsInteractor','SetActivation',side,[true]);
    step(hand(R,0,0,1));
    press();step();assert.equal(side.activated,null);
    side.config.hoverActivate=true;step();step();
    assert.equal(side.activated,c.target);
    const targets=[];
    s.call('PolySpecs.XR.SpecsInteractor','GetActivateTargets',side,[targets]);
    assert.deepEqual(targets,[c.target]);
    step({slot:R,cancel:true});step(hand(R,0,0,1));
    assert.equal(side.activated,null);
    assert.equal(events.filter(e=>e[0]==='activated').length,1);
    assert.equal(events.filter(e=>e[0]==='deactivated').length,1);
});
test('Exported C# XR Hands delegates, tracking events, pose and activation listeners match their subscription lifetimes',()=>{
    const {state:s,script,tick}=play('hand-events');
    const g=script('HandEventsProbe');
    tick();
    const initialLoss=g.losses;
    const sample=()=>s.spatial.update(hand(R,.025,0,1,false,{curl:24}));
    sample();tick(3);
    assert.equal(g.updates,3);assert.equal(g.before,3);
    assert.equal(g.acquired,1);assert.equal(g.acquisitions,1);assert.equal(g.events,3);assert.equal(g.poses,3);
    dist(g.tip.x,.025);dist(g.tip.z,1);dist(g.wrist.z,.89);
    assert.equal(g.activations,1);assert.equal(g.deactivations,0);
    s.spatial.update({slot:R,cancel:true});tick();
    assert.equal(g.lost,1);assert.equal(g.losses,initialLoss+1);assert.equal(g.tracked,0);
    assert.equal(g.deactivations,1);
    s.call('Behaviour','set_enabled',g,[0]);tick();
    sample();tick(3);
    assert.equal(g.acquired,1);assert.equal(g.events,3);assert.equal(g.activations,1);
    s.call('Behaviour','set_enabled',g,[1]);tick(2);
    assert.equal(g.updates,5);assert.equal(g.poses,5);assert.equal(g.events,5);
});

test('Pose dwell counts consecutive observations and ignores a stalled frame before entry, dropout or release',()=>{
    const {s,c}=session(x=>{x.gestures=[{source:R,extended:6,curled:24,min:0,max:1,tolerance:.3,hold:.05,dropout:.04,release:.05,events:{}}]});
    const g=c.gestures[0],vSign=hand(R,0,0,.2,false,{curl:24}),open=hand(R,0,0,.2);
    const frame=(pose,dt)=>{s.spatial.update(pose);s.tick(dt)};
    frame(vSign,.7);assert.equal(g.recognized,false);assert.equal(g.elapsed,0);
    frame(vSign,.025);frame(open,.02);
    frame(vSign,.03);
    assert.equal(g.elapsed,.025);assert.equal(g.recognized,false);
    frame(vSign,.026);assert.equal(g.recognized,true);
    frame(open,.45);assert.equal(g.recognized,true);
    frame(vSign,.03);frame(open,.5);frame(open,.02);assert.equal(g.recognized,true);
    frame(open,.04);assert.equal(g.recognized,false);
    frame(vSign,.06);frame(vSign,.02);frame(open,.06);frame(vSign,.06);
    assert.equal(g.elapsed,0);assert.equal(g.recognized,false);
    frame(vSign,.055);assert.equal(g.recognized,true);
    frame({slot:R,cancel:true},.001);assert.equal(g.recognized,false);assert.equal(g.pending,false);
    g.config.hold=0;g.config.release=0;
    frame(vSign,.016);assert.equal(g.recognized,true);
    frame(open,.016);assert.equal(g.recognized,false);
});
