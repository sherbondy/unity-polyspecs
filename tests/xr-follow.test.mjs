import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyMath,polyScene,loadExample} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const {v,add,sub,len,vec,ar,rotate,axisAngle,mul}=polyMath();
const delta=(a,b)=>len(sub(a,b));
const angle=(a,b)=>Math.hypot(...ar(a).map((n,i)=>n-ar(b)[i]));
test('XRTransformStabilizer follows Unity world and scaled local samples at seven frame intervals',()=>{
    const {state:s,tick}=play('../Validation/Fixtures/follow');
    tick();
    const values=JSON.parse(readFileSync('Validation/Fixtures/follow/reference.json'));
    const filters=[s.find('World'),s.find('Local')];
    let dp=0,dq=0;
    for(const {dt,goal,values:rows} of values){
        const target=s.find('Target');
        target.p=vec(goal.p);target.q=vec(goal.r);
        tick(1,dt);
        rows.forEach(({p,r},i)=>{
            dp=Math.max(dp,delta(filters[i].p,vec(p)));
            dq=Math.max(dq,angle(filters[i].q,vec(r)));
        });
    }
    assert(dp<.00001,'maximum position error '+dp);
    assert(dq<.00004,'maximum quaternion error '+dq);
});
test('LazyFollow offsets are transformed with the target and an inactive component stops following',()=>{
    const {state:s,tick}=play('../Validation/Fixtures/follow');
    const node=s.find('Offset panel'),target=s.find('Target');
    tick();
    const w=s.world(target);
    const expected=add(w.p,rotate(w.q,mul(w.s,v(.1,.3,.6))));
    assert(delta(s.world(node).p,expected)<.00001);
    node.lazyFollow.$enabled=false;s.move(target,v(1,1,1));tick(4);
    assert(delta(s.world(node).p,expected)<.00001);
    node.lazyFollow.$enabled=true;tick();
    assert(delta(s.world(node).p,expected)>.2);
});
test('A rotated wrist parent converts world offsets locally and does not change raw XR Hands joints',()=>{
    const {state:s,tick}=play('hand-lab');
    tick();const n=s.nodes.find(n=>n.skeleton?.tracker.config.side===2),rig=n.skeleton;
    const root=rig.root.$node;
    const sample=hand(2,.2,.2,1);s.spatial.update(sample);tick();
    s.turn(s.map[root.parent],axisAngle(90,v(0,1)));
    const wrist=s.spatial.trackingPose(2,0);
    s.call('XR.Hands.XRHandSkeletonDriver','ApplyRootPoseOffset',rig,[v(.025,0,0)]);
    assert(delta(rig.shift,v(0,0,.025))<.00001);
    tick();assert(delta(root.p,add(wrist.position,rig.shift))<.00001);
    assert(delta(s.spatial.trackingPose(2,0).position,wrist.position)<.00001);
    s.call('XR.Hands.XRHandSkeletonDriver','ResetRootPoseOffset',rig,[]);tick();
    assert(delta(root.p,wrist.position)<.00001);
});
test('Stock poke displacer follows the UI contact signal and clears on tracking loss',()=>{
    const example=loadExample('hand-lab'),{doc}=example;
    doc.feedback=doc.reactive=doc.xr.rig=doc.xr.follow=true;
    const raw=doc.nodes.find(n=>n.skeleton&&n.name.startsWith('Right'));
    const interactor=doc.nodes.find(n=>n.interactor?.nativePoke&&n.interactor.source===2);
    raw.pokeDisplacer={type:'XR.Interaction.Toolkit.Inputs.XRHandSkeletonPokeDisplacer',enabled:true,
        pokeInteractor:{$id:interactor.id,kind:interactor.interactor.type},pokeStrengthSnapThreshold:.7,smoothingAmount:0,fixedOffset:.004};
    const {state:s,tick,script}=play(null,new Map(),{},example);
    const g=script('HandLab'),n=s.map[raw.id];tick(2);
    for(const z of [.2,.1,.05,.02,.001,-.005]){
        const p=s.world(g.pad.$node).p;
        s.spatial.update(hand(2,p.x,p.y,p.z-z,false,{ray:[0,0,-2,0,1,0]}));tick(2);
    }
    assert(n.pokeDisplacer.stream.Value.interactionStrength>.9);
    assert(len(n.skeleton.shift)>.0001);
    s.spatial.update({slot:2,cancel:true});tick();
    assert.equal(len(n.skeleton.shift),0);
});

test('A palm-up hand menu uses physical roll, honors the selected hand and hides after the tracking grace interval',()=>{
    const poseDriver={type:'InputSystem.XR.TrackedPoseDriver',source:1,position:'aim',rotation:'aim'};
    const handMenu={type:'XR.Interaction.Toolkit.UI.BodyUI.HandMenu',handMenuUIGameObject:{$id:4,kind:'GameObject'},
        leftPalmAnchor:{$id:2,kind:'Transform'},menuHandedness:1,handMenuUpDirection:0,hideMenuWhenGazeDiverges:true,
        menuVisibleGazeDivergenceThreshold:35,menuHideGazeDivergenceThresholdBuffer:10,animateMenuHideAndRevel:true,
        revealHideAnimationDuration:.1,preset:{axis:4,up:true,upAngle:65,upBuffer:10,delay:.14,smooth:false,
            left:[0,-.04,0],right:[0,-.04,0],leftRotation:[0,0,0,1],rightRotation:[0,0,0,1]}};
    const s=polyScene({v:1,camera:1,xr:{hands:true,follow:true,rig:true},nodes:[
        {id:1,camera:true},{id:2,poseDriver},{id:3,handMenu},{id:4,s:[1,1,1],parent:3}]},[]);
    const tick=n=>{for(let i=0;i<n;i++)s.tick(.02)};
    const visible=()=>s.active(s.map[4]);
    const submit=(slot,roll)=>{
        const h=hand(slot,.1,.1,.8);
        h.joints.splice(10,4,...ar(axisAngle(roll,v(0,0,1))));
        s.spatial.update(h);
    };
    tick(2);assert(!visible());submit(2,180);tick(6);assert(!visible());
    submit(1,0);tick(7);assert(!visible());submit(1,180);tick(3);
    assert(visible());assert(s.map[4].s.x>.4&&s.map[4].s.x<.8);
    tick(5);assert(delta(s.world(s.map[4]).p,v(.1,.14,.69))<.0001);
    s.spatial.update({slot:1,cancel:true});tick(4);assert(visible());
    tick(11);assert(!visible());
});
