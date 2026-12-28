import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const M=polyMath();
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-5,`${a} vs ${b}`);
const id=[0,0,0,1],zero=[0,0,0];

// A symmetric test rig with one deliberately asymmetric elbow channel.
// Its body centre is the hip and each leg has two equal links.
function walker({excluded=[],scale=1,ik=false,translate=false,hinge=false,shared=false}={}){
    const row=(parent,p,index,channels=[])=>({parent,p:p.map(x=>x*scale),index,channels,
        q:id,s:[1,1,1],axes:channels.length?[0,-1,-1]:[]});
    const joints=[
        row(-1,[0,1,0],0),row(0,[-.1,0,0],1),row(0,[.1,0,0],2),
        row(1,[0,-.5,0],3),row(2,[0,-.5,0],4),row(3,[0,-.5,0],5),row(4,[0,-.5,0],6),
        row(0,[-.2,.5,0],13),row(0,[.2,.5,0],14),row(7,[-.4,0,0],15,[[0,0,0,0,1,Math.PI/4,Math.PI/8]])];
    if(hinge)for(const knee of [3,4]){
        joints[knee].axes=[-1,-1,1];
        joints[knee].channels=[[1,2,-1,0,0,1,1]];
    }
    const paths=[];
    joints.forEach(({parent},i)=>paths.push((parent<0?'':paths[parent]+'/')+'Bone'+i));
    const rig={scale,paths,links:[0,1,2,3,4,5,6],limbs:[[1,3,5],[2,4,6]],stretch:[.05,.05],
        muscles:{count:hinge?2:1,hips:0,basis:[1,2,7,8],weights:translate?[[0,.5],[9,.5]]:[[0,1]],joints,goals:[{q:id},{q:id}]}};
    function motion(sign){
        const channels=joints.flatMap((j,i)=>[[i,0,translate&&i===9?[j.p[0],sign*.2*scale,0]:j.p],[i,1,i===9?
            M.ar(M.axisAngle(sign<0?-45:90,M.v(0,0,1))):id]]);
        const t={channels,p:zero,q:id,bodyP:[0,scale,0],bodyQ:id,mix:[[0,0,[sign,0,0]]]};
        if(ik){
            t.soles=[-.1,.1].map(x=>({p:[x*scale,.1*scale,sign*.25*scale],q:[-.5,.5,-.5,.5]}));
            if(ik!=='one'||sign<0)t.feet=[0,1].map(()=>({axis:zero,upper:.5,lower:.5,stretch:.05,curves:[]}));
        }
        return {0:{0:t}};
    }
    const children=[0,1].map(i=>({motion:i,threshold:i,offset:0,speed:1}));
    const blend={type:'Simple1D',x:'Phase',children};
    const states=[{name:'Stride',full:'Base.Stride',speed:1,write:true,motion:blend,transitions:[]}];
    const animator={name:'Actor',avatarRef:0,humanRig:0,feet:[.1,.1],parameters:[{name:'Phase',value:0}],
        clips:children.map(({motion:i})=>({name:'Step'+i,human:i,time:1,loop:true,events:[],tracks:[]})),
        layers:[{name:'Base',states,initial:0,any:[],weight:1,excluded}]};
    const nodes=[{id:1,name:'Actor',animator},...joints.map((j,i)=>({id:i+2,name:'Bone'+i,parent:j.parent+2,p:j.p}))];
    // A controller asset owns the state machine. Only the Animator and
    // playable output know which character that machine is driving.
    const extra={},avatars=[{human:true,valid:true,rig:0}];
    if(shared){
        avatars.unshift({human:false,valid:true});
        nodes[0].animator={avatarRef:1,humanRig:0,feet:animator.feet,controller:{$controller:0}};
        extra.clipPlayables=true;
        extra.clipLibrary=animator.clips;
        extra.controllerLibrary=[{name:'Walk',config:{parameters:animator.parameters,layers:animator.layers,
            clips:animator.clips.map((clip,i)=>({$clip:i,name:clip.name,humanMotion:true,length:1}))}}];
    }
    const S=polyScene({v:1,nodes,animation:true,avatars,...extra,
        humanoid:{rigs:[rig],clips:[motion(-1),motion(1)]},humanoidIK:true,groundFeet:ik},[]);
    const a=S.map[1].animator;
    return {a,S,advance(x){
        S.call('Animator','SetFloat',a,['Phase',x]);
        S.call('Animator','Update',a,[1/60]);
    }};
}

test('A blend tree mixes normalized muscle amounts before applying asymmetric limits',()=>{
    const {S,a,advance}=walker();
    advance(0);
    assert.ok(!a.human.mixer);
    const angle=degrees=>near(S.map[11].q.z,Math.sin(degrees*Math.PI/360));
    angle(-45);
    advance(.5);angle(0);
    advance(.25);angle(-22.5);
    advance(.75);angle(45);
    advance(1);angle(90);
});

test('Shared controllers mix the output rig even when the controller has no Avatar',()=>{
    const {S,a,advance}=walker({shared:true,scale:1.6});
    assert.equal(a.avatar.$avatar,1);
    assert.equal(a.asset.config.avatarRef,undefined);
    advance(0);near(S.map[11].q.z,Math.sin(-Math.PI/8));
    advance(.75);near(S.map[11].q.z,Math.sin(Math.PI/8));
    S.call('Animator','Rebind',a,[]);
    advance(.5);near(S.map[11].q.z,0);
    assert.ok(a.human.mixer);
});

test('Masked bones keep their authored transforms across muscle blends',()=>{
    const {S,advance}=walker({excluded:[11]});
    advance(.75);near(S.map[11].q.z,0);
});

test('A mixed foot target uses the sole height, Avatar scale and original leg lengths each step',()=>{
    for(const scale of [.6,1,1.8]){
        const {S,advance}=walker({ik:true,scale});
        for(const weight of [.5,.25,.875,.5]){
            advance(weight);
            for(const i of [7,8]){
                const w=S.world(S.map[i]);
                near(w.p.x,(i===7?-.1:.1)*scale);
                near(w.p.y,.2*scale);
                near(w.p.z,(weight-.5)*.5*scale);
                near(Math.abs(w.q.w),1);
                near(M.len(S.map[i].p),scale*.5);
            }
        }
    }
});

test('Mapped translations change the torso centre before mass is placed, without accumulating displacements',()=>{
    for(const scale of [.75,1,2]){
        const {S,advance}=walker({translate:true,scale});
        for(const weight of [.25,.5,.75,.25]){
            advance(weight);
            near(S.map[11].p.y,(weight-.5)*.4*scale);
            const centre=M.scale(M.add(S.world(S.map[2]).p,S.world(S.map[11]).p),.5);
            near(centre.x,0);near(centre.y,scale);near(centre.z,0);
        }
    }
});

test('One active IK clip reaches the blended sole using the calibrated knee plane',()=>{
    const {S,advance}=walker({ik:'one',hinge:true});
    for(const weight of [.25,.5,.75,.99]){
        advance(weight);
        for(const i of [7,8]){
            const ankle=S.world(S.map[i]).p;
            near(ankle.y,.2);near(ankle.z,(weight-.5)*.5);
            const knee=S.world(S.map[i-2]).p;
            near(knee.x,ankle.x);
            assert.ok(knee.z>ankle.z*.5);
        }
    }
});
