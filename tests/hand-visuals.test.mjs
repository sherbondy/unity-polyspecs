import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { loadExample,play,polyMath,pkg } from '../tools/runtime.mjs';
import { hand } from '../tools/hands.mjs';

const M=polyMath(),{v,q,ar,add,sub,scale,rotate,inv,product,euler,len}=M;
const flip=p=>v(p.x,p.y,-p.z);
const close=(a,b)=>assert.ok(len(sub(a,b))<.00001,JSON.stringify([a,b]));
const visual=(app,side)=>app.scripts().find(s=>s.$type.endsWith('.SpecsPointerVisual')&&s.interactor.config.source===side);
const enabled=component=>component.$node.active;
const members=['thumb','index','mid','ring','pinky'];
const source=readFileSync(pkg+'/Runtime~/tracking.js','utf8');
const attachment=2;
const tracking=runInNewContext(source+'\npolyTracking',{ObjectTracking3D:{TrackingMode:{Attachment:attachment}}});

test('Lens attachments in world centimetres round-trip through both exported Unity pointers as the stage translates, rotates and scales',()=>{
    const app=play('orbit-foundry'),{state:s,tick}=app;
    let center,rotation,size;
    const world=local=>add(center,rotate(rotation,scale(flip(local),size)));
    const local=p=>scale(rotate(inv(rotation),sub(p,center)),1/size);
    const stage={
        getInvertedWorldTransform:()=>({multiplyPoint:local}),
        getWorldRotation:()=>({invert:()=>({multiply:r=>product(inv(rotation),r)})})
    };
    const maps=[null,{},{}],trackers=[null];
    const scene={createSceneObject:()=>{
        const slot=trackers.length,points=maps[slot];
        const tracker={
            trackingMode:0,
            isTracking:()=>!!points.wrist,
            isAttachmentPointTracking:key=>!!points[key],
            createAttachmentPoint(key){
                assert.equal(this.trackingMode,attachment);
                assert.equal(this.trackPosition,true);
                assert.equal(this.attachmentModeInheritScale,false);
                assert.equal(this.attachmentModeInheritRotation,false);
                return {getTransform:()=>({getWorldPosition:()=>points[key],getWorldRotation:()=>rotation})};
            }
        };
        let parent;
        trackers.push(tracker);return {
            setParent(obj){parent=obj},
            createComponent(){assert.equal(parent,camera.getSceneObject());return tracker}
        };
    }};
    const eye={};
    const camera={getSceneObject:()=>eye,getTransform:()=>({getWorldPosition:()=>world(v(0,0,-2.15))}),worldSpaceToScreenSpace:()=>({x:.5,y:.5})};
    const submit=data=>s.spatial.update(data);
    const input=tracking(M,[1,2],scene,camera,()=>stage,submit,()=>{},msg=>assert.match(msg,/world attachments/));
    for(let i=0;i<45;i++){
        center=v(1.3*i,-12+3*i,27-i*.75);rotation=euler(i*.6,3*i,-14);size=[17,22,31,100,2.35][i%5];
        for(const slot of [1,2]){
            const base=v((slot===2?1:-1)*(.18+.003*i),-.4+i*.004,-.93);
            const poses=maps[slot];
            poses.wrist=world(base);
            for(const [digit,name] of members.entries())for(let j=0;j<4;j++){
                poses[name+'-'+j]=world(add(base,v(.052*(digit-1),.07+.041*j,-digit*.012)));
            }
        }
        input.tick(1/60,{hands:true});tick();
        for(const slot of [1,2]){
            const poses=maps[slot],p=visual(app,slot);
            assert.ok(enabled(p.art)&&enabled(p.index)&&enabled(p.thumb)&&enabled(p.beam));
            close(world(s.world(p.index.$node).p),poses['index-3']);
            close(world(s.world(p.thumb.$node).p),poses['thumb-3']);
            close(world(s.world(p.beam.$node).p),scale(add(poses['thumb-3'],poses['index-3']),.5));
            const wrist=s.spatial.pose(slot,0);
            close(world(wrist.position),poses.wrist);
            const wristAxis=rotate(wrist.rotation,v(0,0,1));
            const middle=scale(add(flip(local(poses['index-0'])),flip(local(poses['pinky-0']))),.5);
            close(wristAxis,M.unit(sub(add(scale(flip(local(poses['mid-0'])),.7),scale(middle,.3)),wrist.position)));
        }
    }
    trackers[2].onTrackingLost();input.tick(1/60,{hands:true});tick();
    assert.equal(enabled(visual(app,2).art),false);
    assert.equal(enabled(visual(app,1).art),true);
});

test('An aim-only frame shows a targeting ring and never draws a fictional hand origin',()=>{
    const app=play('orbit-foundry'),{state:s,tick}=app;
    const v=visual(app,2);
    s.spatial.update({slot:2,x:.4,y:.5,mode:1,held:false,ray:[-.176,-.52,-2,0,0,1]});tick(35);
    assert.equal(enabled(v.reticle),true);
    assert.equal(enabled(v.beam),false);
    assert.equal(enabled(v.index)||enabled(v.thumb),false);
    assert.match(app.script('OrbitFoundry').status.$node.label.text,/Ray only/);
});

test('Hover, press, release and near contact preserve the target and the original collider size',()=>{
    const app=play('orbit-foundry'),{state:s,tick}=app,g=app.script('OrbitFoundry');
    const feedback=g.guide.$node.scripts[0],p=visual(app,2),transform=JSON.stringify(g.guide.$node.s);
    const sample=(z,held=false)=>{s.spatial.update(hand(2,-.176,-.52,z,held,{ray:[-.176,-.52,-2,0,0,1]}));tick(16)};
    sample(-.65);assert.ok(enabled(p.beam)&&enabled(feedback.hoverArt));
    close(p.reticle.$node.p,v(-.17556,-.5187,-.0343025));
    const diameter=p.reticle.$node.s.x;
    sample(-.65,true);assert.ok(enabled(feedback.pressedArt)&&enabled(g.routes));
    assert.ok(p.reticle.$node.s.x<diameter);
    sample(-.65);sample(-.104);assert.ok(enabled(feedback.hoverArt)&&!enabled(p.beam));
    sample(-.036);assert.ok(enabled(feedback.pressedArt)&&!enabled(g.routes));
    tick(90);assert.equal(enabled(g.routes),false);
    sample(-.1);assert.ok(enabled(feedback.hoverArt));
    s.spatial.update({slot:2,cancel:true});tick(20);
    assert.ok(!enabled(p.art)&&!enabled(feedback.hoverArt)&&!enabled(feedback.pressedArt));
    assert.equal(JSON.stringify(g.guide.$node.s),transform);
});
test('Hand skeleton hides incident segments when a joint disappears and separates inferred markers',()=>{
    const app=play('signal-garden'),{state:s,tick}=app,g=app.script('SignalGarden');
    const frame=hand(2,.2,-.2,-.5),right=g.rightHand;
    frame.estimated=2|(1<<6)|(1<<11)|(1<<16)|(1<<21);
    s.spatial.update(frame);tick();
    assert.ok(right.joints.every(enabled)&&enabled(right.bones[9]));
    assert.ok(!g.leftHand.joints.some(enabled));
    assert.equal(right.markers[1].$node.parts[0].material.name,'Press');
    s.spatial.update({...frame,mask:frame.mask^(1<<9)});tick();
    assert.ok(!enabled(right.joints[9])&&!enabled(right.bones[8])&&!enabled(right.bones[9]));
    assert.ok(enabled(right.bones[7]));
    s.spatial.update({slot:2,cancel:true});tick();
    assert.ok(!right.joints.some(enabled)&&!right.bones.some(enabled));
});
test('The V sign accepts fingers bent at the knuckle, rejects missing tips and resists brief release jitter',()=>{
    const app=play('orbit-foundry'),{state:s,tick}=app,g=app.script('OrbitFoundry');
    const open=hand(2,.2,.3,-.75),folded=structuredClone(open);
    for(const tip of [20,25])for(let j=0;j<4;j++){
        const offset=(tip-3+j)*7;
        folded.joints[offset+1]-=.02*j;folded.joints[offset+2]=-.81;
    }
    s.spatial.update({...folded,mask:folded.mask^(1<<25)});tick(40);assert.ok(!enabled(g.routes));
    s.spatial.update(folded);tick(8);assert.ok(!enabled(g.routes)&&enabled(g.hold));
    assert.ok(s.spatial.curl(2,8)<.01&&s.spatial.flexion(2,8)>.99);
    tick(8);assert.ok(enabled(g.routes)&&!enabled(g.hold));
    s.spatial.update(open);tick(5);s.spatial.update(folded);tick(20);
    assert.ok(enabled(g.routes));
    s.spatial.update(open);tick(20);s.spatial.update(folded);tick(20);
    assert.ok(!enabled(g.routes));
});
test('A moving camera transports device-local joints exactly once and never re-transforms the world aim ray',()=>{
    const eye={};
    let viewPos,viewRot,active=true;
    const offsets=[null,v(-15,-14,-42),v(16,-19,-38)];
    const scene={createSceneObject(name){
        const slot=name.endsWith('left')?1:2;
        let parent;
        return {
            setParent(obj){parent=obj},
            createComponent(){
                const attached=parent===eye;
                return {
                    isTracking:()=>active,
                    isAttachmentPointTracking:name=>name==='index-3',
                    createAttachmentPoint:()=>({getTransform:()=>({
                        getWorldPosition:()=>attached?add(viewPos,rotate(viewRot,offsets[slot])):offsets[slot],
                        getWorldRotation:()=>attached?viewRot:q()
                    })})
                };
            }
        };
    }};
    const camera={getSceneObject:()=>eye,getTransform:()=>({getWorldPosition:()=>viewPos}),worldSpaceToScreenSpace:()=>({x:.7,y:.6})};
    const center=v(48,-30,-76),rot=euler(-15,73,2),size=17;
    const local=p=>scale(rotate(inv(rot),sub(p,center)),1/size);
    const stage={
        getInvertedWorldTransform:()=>({multiplyPoint:local}),
        getWorldRotation:()=>({invert:()=>({multiply:r=>product(inv(rot),r)})})
    };
    const frames=[];
    const input=tracking(M,[1,2],scene,camera,()=>stage,f=>frames[f.slot]=f,()=>{},message=>assert.match(message,/camera parent/));
    const aimStart=v(0,12,-13),aimDirection=v(0,0,-1);
    const rayOriginInWorld={...aimStart,add:b=>add(aimStart,b)};
    const rayDirectionInWorld={uniformScale:n=>scale(aimDirection,n)};
    for(let i=0;i<40;i++){
        viewPos=v(i-20,3*Math.sin(i),-2*i);
        viewRot=euler(14*Math.sin(i/5),5*i,11*Math.cos(i/6));
        input.aim(2,{isValid:true,rayOriginInWorld,rayDirectionInWorld});
        input.tick(1/60,{hands:true});
        for(const side of [1,2]){
            const f=frames[side];
            assert.equal(f.mask,1<<10);
            const world=add(viewPos,rotate(viewRot,offsets[side]));
            close(v(...f.joints.slice(70,73)),flip(local(world)));
            const start=side===1?viewPos:aimStart;
            const dir=side===1?rotate(viewRot,offsets[side]):aimDirection;
            close(v(...f.ray.slice(0,3)),flip(local(start)));
            close(v(...f.ray.slice(3)),M.unit(flip(rotate(inv(rot),dir))));
        }
    }
    active=false;
    input.tick(.05,{hands:true});
    assert.ok(frames[1].cancel);
    assert.equal(frames[2].mask,0);
    assert.equal(frames[2].joints.length,0);
    input.tick(.15,{hands:true});
    assert.ok(frames[2].cancel);
});

test('an authored hand subsystem manager gates XR Hands independently of the physical ray',()=>{
    const sample=loadExample('orbit-foundry');
    const type='XR.Hands.OpenXR.OpenXRHandSubsystemManager',node=sample.doc.nodes.find(n=>n.camera);
    node.handManager={type,enabled:true};
    const {state:s,tick}=play(null,new Map(),{},sample);
    const manager=s.map[node.id].handManager,subsystem=s.spatial.subsystem,handValue=subsystem.rightHand;
    const active=()=>s.call('XR.Hands.XRHand','get_isTracked',handValue,[]);
    const run=()=>{s.spatial.update(hand(2,.15,.24,.36,false));tick()};
    run();assert(active());assert.equal(subsystem.updateSuccessFlags,12);
    s.call('Behaviour','set_enabled',manager,[false]);run();
    assert(!active());assert(!subsystem.running);assert.equal(subsystem.updateSuccessFlags,0);
    assert.equal(s.spatial.trackingPose(2,10),null);assert(s.spatial.pose(2,10));assert(s.spatial.slots[2].Tracked);
    s.call('Behaviour','set_enabled',manager,[true]);run();assert(active());
    s.call('SubsystemsImplementation.SubsystemWithProvider','Stop',subsystem,[]);run();assert(!active());
    s.call('ISubsystem','Start',subsystem,[]);run();assert(active());assert(s.spatial.trackingPose(2,10));
});
