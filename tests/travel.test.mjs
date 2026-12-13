import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath} from '../tools/runtime.mjs';

const M=polyMath(),{vec,v,sub,len,ar,rotate,add}=M;
const ref=JSON.parse(readFileSync('Validation/Fixtures/travel/reference.json'));
const anchor=[.2,1.6,-.125,0,0,1];
function fixture(){
    const app=play('../Validation/Fixtures/travel');
    const s=app.state,probe=app.script('TravelProbe'),pointer=s.find('Right ray').pointer;
    const send=(held=false,ray=anchor,data={})=>{
        s.spatial.update({slot:2,x:.5,y:.5,ray,held,...data});app.tick();
    };
    app.tick(2);
    return {app,s,probe,pointer,send,button:name=>s.signal(s.find(name).control,'onClick',[])};
}
const close=(a,b)=>assert(len(sub(a,b))<1e-5,ar(a)+' vs '+ar(b));
function destination(s){
    const body=s.world(s.find('Origin')),eye=s.world(s.map[s.doc.camera]);
    close(body.p,vec(ref.p));close(eye.p,vec(ref.head));
    for(const axis of [v(0,0,1),v(0,1)]){
        close(rotate(body.q,axis),rotate(vec(ref.q),axis));
        close(rotate(eye.q,axis),rotate(vec(ref.rotation),axis));
    }
    close(s.locomotion.placement().p,eye.p);
}
test('XR ray releases an anchor after its configured delay with the Unity room-scale pose',()=>{
    const {s,probe,send,app}=fixture();
    send();send(true);app.tick(3);
    assert.equal(probe.requested,0);
    send();assert.equal(probe.requested,1);close(probe.last,v(2,.3,2));
    assert.equal(probe.provider.locomotionState,1);
    app.tick(4);assert.equal(probe.started,0);app.tick();
    assert.equal(probe.started,1);assert.equal(probe.ended,1);
    destination(s);
    app.tick(50);assert.equal(probe.ended,1);assert.equal(probe.provider.locomotionState,0);
    assert.deepEqual(app.logs,['PolySpecs XRI teleport events PASS']);
});
test('tracked aim and joints keep camera-relative poses across travel',()=>{
    const {s,app,send}=fixture();
    const joints=Array(182).fill(0);
    const tip=v(.4,1.34,.29);
    for(let i=0;i<26;i++)joints.splice(i*7,7,...ar(tip),0,0,0,1);
    const data={joints,mask:67108863};
    send(true,anchor,data);
    const before=s.spatial.trackingPose(2,10);
    send(false,anchor,data);app.tick(6);
    const body=s.world(s.find('Origin')),ray=s.spatial.slots[2].Ray;
    close(s.spatial.pose(2,10).position,add(body.p,rotate(body.q,tip)));
    close(s.spatial.trackingPose(2,10).position,before.position);
    close(ray.origin,vec(ref.head));
    assert(M.dot(ray.direction,rotate(body.q,v(0,0,1)))>.9999);
    const old=s.locomotion.placement().p;
    s.map[s.doc.camera].p.x+=.16;app.tick();
    close(s.locomotion.placement().p,old);
});
test('cancel, tracking loss, drifting off a pad and a side-face area hit do not teleport',()=>{
    for(const stop of ['cancel','drift','release']){
        const {s,app,send,probe}=fixture();
        send(true);
        if(stop==='cancel')send(false,anchor,{cancel:true});
        if(stop==='drift')send(false,[0,0,0,-1,0,0]);
        if(stop==='release')s.enable(s.find('Right ray'),false);
        app.tick(12);
        assert.equal(probe.requested,0,stop);assert.equal(probe.ended,0);
    }
    const {app,send,probe,pointer}=fixture();
    const side=[1,.25,2,1,0,0];send(true,side);
    assert.equal(pointer.hovered.$node.name,'Deck');assert.equal(pointer.selected,null);
    send(false,side);app.tick(12);assert.equal(probe.requested,0);
});
test('area follows the release point, multi-anchor volume picks the furthest and resets',()=>{
    const {s,app,send}=fixture();
    send(true,[3,2,2,0,-1,0]);send(false,[3.3,2,2,0,-1,0]);app.tick(9);
    close(s.locomotion.ground(),v(3.3,.3,2));
    const hit=[-2,1.6,0,0,0,1],volume=s.find('Volume').target;
    send(false,hit);assert.equal(volume.destinationAnchor.$node.name,'Far');
    send(true,hit);send(false,hit);
    assert.equal(volume.destinationAnchor,null);
    app.tick(9);close(s.locomotion.ground(),v(5,0,4));
});
test('persistent uGUI listener, direct C# TeleportRequest and provider disable',()=>{
    const {s,app,button,probe}=fixture();
    button('Warp');app.tick(8);
    destination(s);
    button('Script warp');app.tick(8);
    assert.equal(probe.accepted,1);close(s.locomotion.ground(),v(-3,1,2));
    button('Warp');probe.provider.$enabled=false;app.tick(12);
    probe.provider.$enabled=true;app.tick(12);
    close(s.locomotion.ground(),v(-3,1,2));
});

test('directional teleport follows the manipulated attach heading and keeps the viewer floor pivot',()=>{
    const {s,probe,pointer:p,send,app}=fixture();
    const target=s.find('Landing pad').target;
    target.matchDirectionalInput=true;target.matchOrientation=0;
    p.directionalManipulationInput={inputSourceMode:4,manualValue:M.v2(1,0)};
    p.manipulateAttachTransform=true;p.rotateMode=1;
    s.readers={read:r=>r.manualValue,direct(){}};
    send();send(true);send(true);send();
    const req=probe.provider.request;
    assert(req);assert.equal(req.matchOrientation,2);
    close(rotate(req.destinationRotation,v(0,0,1)),v(1));
    app.tick(10);
    const eye=s.world(s.map[s.doc.camera]);
    close(rotate(eye.q,v(0,0,1)),v(1));
    close(s.locomotion.ground(),v(2,.3,2));
});
