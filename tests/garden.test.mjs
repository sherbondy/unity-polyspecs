import test from 'node:test';
import assert from 'node:assert/strict';
import {play} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

function start(){
    const app=play('signal-garden');
    const {state:s,tick}=app;
    const g=app.script('SignalGarden');
    const sample=(data,n=1)=>{s.spatial.update(data);tick(n)};
    const on=(key,pressed=true)=>{
        const {x,y}=s.call('Camera','WorldToViewportPoint',s.component(s.map[app.doc.camera],'Camera'),[s.world(key.$node).p]);
        s.pointer(x,y,pressed);tick();
    };
    const press=key=>{on(key);on(key,false)};
    const poke=key=>{
        const {x,y,z}=s.world(key.$node).p;
        sample(hand(2,x,y,z,false),2);
    };
    tick();
    return {...app,g,s,on,sample,press,poke};
}
test('XR Hands includes only available joints and invalidates poses when the wrist disappears',()=>{
    const {sample,g,s}=start();
    const right=hand(2,0,.5,0,false);
    sample({...right,strength:.35});
    assert.equal(g.right.$node.label.text,'R  26 joints  35%');
    assert.equal(g.markers[26+10].$node.active,true);
    sample({...right,mask:right.mask^(1<<10)});
    assert.equal(g.markers[26+10].$node.active,false);
    assert.equal(g.markers[26+5].$node.active,true);
    sample({...right,mask:right.mask^1});
    assert.equal(g.markers[26+5].$node.active,false);
    assert.equal(s.spatial.call('XR.Hands.XRHandJoint','get_trackingState',{side:2,index:5},[]),0);
    sample(right);
    assert.equal(s.spatial.call('XR.Hands.XRHandJoint','get_trackingState',{side:2,index:5},[]),2);
    sample({slot:2,cancel:true});
    assert.ok(g.markers.every(m=>!m.$node.active));
});
test('A fist starts the timed pattern and five fingertip pokes complete it once',()=>{
    const {g,sample,tick,poke,messages,audio}=start();
    sample(hand(1,1,1,0,false,{curl:30}),28);assert.ok(g.demonstrating);
    poke(g.notes[0]);assert.equal(g.notesPlayed,0);
    sample({slot:2,cancel:true});tick(220);
    const started=()=>audio.filter(([, ,play])=>play).map(([,track])=>track);
    const stopped=()=>audio.filter(([, ,play])=>!play).map(([,track])=>track);
    const demo=Array.from(g.pattern,i=>g.tones[i].track);
    assert.equal(demo.length,5);
    assert.deepEqual(started(),demo);
    assert.deepEqual(stopped(),demo);
    assert.ok(g.listening);
    for(const note of g.pattern)poke(g.notes[note]);
    assert.equal(g.score,5);assert.equal(g.notesPlayed,5);
    assert.equal(g.prompt.$node.label.text,'Perfect echo');
    tick(50);
    const expected=[...demo,...demo,g.victory.track];
    assert.deepEqual(started(),expected);
    // Several independent one-shots can finish out of order.
    assert.deepEqual(stopped().sort(),expected.sort());
    assert.deepEqual(messages,[['garden.complete','5']]);
});
test('Ray selects can also restart and recover from a mistake',()=>{
    const {g,press,tick}=start();
    press(g.echo);tick(220);press(g.notes[0]);press(g.notes[4]);
    assert.equal(g.score,0);
    assert.equal(g.prompt.$node.label.text,'Try from the first flower');
    for(const i of g.pattern)press(g.notes[i]);
    assert.equal(g.score,5);press(g.echo);
    assert.ok(g.demonstrating);assert.equal(g.score,0);
});
test('Surface placement requires a current level hit and a V sign restores home',()=>{
    const {s,g,sample,press,tick}=start();
    const surface=s.spatial.surface;
    surface([0,-.62,.35,0,1,0]);tick(18);press(g.place);
    assert.equal(g.prompt.$node.label.text,'Aim at a table or floor');
    surface([0,0,0,1,0,0]);press(g.place);
    assert.equal(g.prompt.$node.label.text,'Choose a level surface');
    surface([.15,-.65,.35,0,1,0]);press(g.place);
    assert.ok(g.grounded);assert.equal(g.stage.$node.p.x,Math.fround(.15));
    assert.ok(Math.abs(g.stage.$node.p.y+.085)<.001);
    sample(hand(2,1,.3,.2,false,{curl:24}),20);
    assert.equal(g.grounded,0);assert.equal(g.stage.$node.p.z,0);
});
test('XR common gestures, IDs, explicit origin and unknown sensor properties use provider conventions',()=>{
    const {s,sample}=start();
    const target=s.makeNode({name:'Tracking origin',p:[.2,0,0],s:[.5,.5,.5]});
    s.doc.xr.origin=target.id;
    const g={side:2},out={},ref=s.ref(out,'current');
    const call=(name)=>s.spatial.call('XR.Hands.XRCommonHandGestures',name,g,[ref]);
    assert.equal(call('TryGetPinchPose'),0);
    sample(hand(2,.3,.25,1,true));
    assert.equal(call('TryGetPinchPose'),1);
    assert.ok(Math.abs(out.current.position.x-.2)<.001);
    assert.equal(call('TryGetPokePose'),1);assert.equal(out.current.position.z,2);
    assert.equal(call('TryGetAimActivatedState'),1);assert.equal(out.current,1);
    assert.equal(call('TryGetGraspValue'),1);assert.equal(out.current,0);
    sample(hand(2,.3,.25,1,true,{curl:30}));assert.equal(call('TryGetGraspFirmState'),1);assert.equal(out.current,1);
    const joint=(name)=>s.spatial.call('XR.Hands.XRHandJoint',name,{side:2,index:10},[ref]);
    assert.equal(joint('TryGetRadius'),0);assert.equal(out.current,0);
    assert.equal(joint('TryGetAngularVelocity'),0);assert.equal(out.current.z,0);
    const id=(name,v)=>s.spatial.call('XR.Hands.XRHandJointIDUtility',name,null,[v]);
    assert.equal(id('GetFrontJointID',1),7);
    assert.equal(id('GetBackJointID',4),26);
    for(let i=0;i<26;i++)assert.equal(id('ToIndex',id('FromIndex',i)),i);
});
