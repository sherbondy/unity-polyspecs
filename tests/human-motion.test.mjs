import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const {v,q,add,product,rotate,axisAngle}=polyMath();
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,a+' differs from '+b);
function vector(point,other){
    for(const key of ['x','y','z'])near(point[key],other[key]);
}
function rotation(r,other){
    const sign=r.x*other.x+r.y*other.y+r.z*other.z+r.w*other.w<0?-1:1;
    for(const key of ['x','y','z','w'])near(r[key],sign*other[key]);
}
function human({loop=true,turn=false,apply=true,flags=0,mask=false,shared=false,playable=false}={}){
    const end=turn?axisAngle(90,v(0,1,0)):q();
    const base={
        p:[0,0,0,0,1,0,0,1],q:[0,0,0,0,1,1,end.x,end.y,end.z,end.w],
        bodyP:[0,1,0],bodyQ:[0,0,0,1],
        channels:[
            [0,0,[0,1,0]],[0,1,[0,0,0,1]],
            [1,0,[0,0,-1,0,1,0,-1,-1]],
            [1,1,[0,0,0,0,1,1,0,0,-Math.SQRT1_2,-Math.SQRT1_2]]
        ]
    };
    const baked={0:base,1:{...base,channels:[[0,0,[0,1,0]],[1,0,[0,-1,.3]]]},
        2:{...base,p:[0,0,0,0,1,1,0,0],channels:[[0,0,[0,1,0]],[1,0,[.1,-1,0]]]}};
    const states=[{name:'Run',full:'Base.Run',speed:1,write:true,motion:0,poseFlags:flags,transitions:[]},
        {name:'Slide',full:'Base.Slide',speed:1,write:true,poseFlags:2,motion:0,transitions:[]}];
    const clip={name:'Travel',human:0,time:1,loop,events:[],tracks:[]};
    const config={name:'Gait',clips:[clip],parameters:[],layers:[{name:'Base',states,initial:0,any:[],
        weight:1,excluded:mask?[3]:[]}]};
    const machine=shared?{controller:{$controller:0}}:playable?{unbound:true,parameters:[],clips:[],layers:[]}:config;
    const scene={v:1,animation:true,playables:playable,clipPlayables:shared||playable,
        humanoid:{rigs:[{scale:1.17,paths:['Waist','Waist/Heel'],links:[0,-1,1]}],clips:[{0:baked}]},
        clipLibrary:[clip],controllerLibrary:[{name:'Gait',config:{...config,clips:[{$clip:0,name:'Travel',humanMotion:true,length:1}]}}],
        nodes:[
            {id:1,name:'Walker',animator:{humanRig:0,rootMotion:apply,...machine}},
            {id:2,name:'Waist',parent:1,p:[0,1,0]},
            {id:3,name:'Heel',parent:2,p:[0,-1,0]}
        ]};
    const s=polyScene(scene,[]);
    const n=s.map[1],a=n.animator;
    const call=(name,...args)=>s.call('Animator',name,a,args);
    const update=t=>call('Update',t);
    return {s,n,a,call,update,clip};
}

test('the same Humanoid clip maintains contact over the root step, reports body pose and resolves bone IDs',()=>{
    const {s,a,n,call,update}=human();
    assert.equal(call('get_isHuman'),1);
    near(call('get_humanScale'),1.17);
    assert.equal(call('GetBoneTransform',2).$node,s.map[3]);
    assert.equal(call('GetBoneTransform',1),null);
    assert.throws(()=>call('GetBoneTransform',3));
    const clip=call('get_runtimeAnimatorController').clips[0];
    assert.equal(s.call('AnimationClip','get_humanMotion',clip,[]),1);
    assert.equal(s.call('Motion','get_isHumanMotion',clip,[]),1);
    update(.5);
    vector(s.world(s.map[3]).p,v());
    rotation(s.map[3].q,axisAngle(45,v(0,0,1)));
    vector(call('get_bodyPosition'),v(0,1,.5));
    vector(call('get_deltaPosition'),v(0,0,.5));
    vector(call('get_velocity'),v(0,0,1));
    const old=call('get_deltaPosition');old.z=99;
    near(a.deltaPosition.z,.5);
    call('ApplyBuiltinRootMotion');
    near(n.p.z,.5);
    update(.5);
    vector(n.p,v(0,0,1));
    update(.25);
    vector(s.world(s.map[3]).p,v(0,0,1));
});

test('turning loops compose rotations across multiple cycles and inverse movement recovers the start',()=>{
    const {s,a,n,call,update}=human({turn:true});
    n.p=v(3,1,2);n.s=v(.5,.5,.5);
    const r=n.q=axisAngle(-45,v(0,1,0));
    update(2);
    const first=add(v(3,1,2),rotate(r,v(.5,0,.5)));
    vector(n.p,first);
    rotation(n.q,product(r,axisAngle(180,v(0,1,0))));
    near(Math.abs(call('get_angularVelocity').y),Math.PI*.5);
    update(2);
    vector(n.p,v(3,1,2));rotation(n.q,r);
    update(1.125);
    call('set_speed',-1);
    update(1.125);
    vector(s.world(n).p,v(3,1,2));rotation(s.world(n).q,r);
    assert.equal(a.human.nodes.length,2);
});

test('automatic root application can be toggled and a seek never teleports the character',()=>{
    const {n,call,update}=human({apply:false,loop:false});
    update(.3);vector(n.p,v());vector(call('get_deltaPosition'),v());
    call('set_applyRootMotion',1);
    call('Play','Run',0,.8);update(0);
    vector(n.p,v());
    update(.4);near(n.p.z,.2);
    update(.4);near(n.p.z,.2);near(call('get_velocity').z,0);
    call('Rebind');
    update(.25);near(n.p.z,.45);
});

test('foot IK and mirrored states can share a clip without sharing a pose',()=>{
    const {s,n,call,update}=human({flags:1});
    update(.1);near(s.map[3].p.z,.3);
    call('Play','Slide',0,0);update(0);
    update(.25);
    vector(n.p,v(.25,0,.1));
    vector(s.map[3].p,v(.1,-1,0));
    const masked=human({mask:true});
    masked.update(.4);
    vector(masked.s.map[3].p,v(0,-1,0));
});

test('shared controllers and instantiated Avatars resolve bones relative to their own roots',()=>{
    for(const shared of [false,true]){
        const {s,n,call,update}=human({shared});
        update(.25);const copy=s.duplicate(n,[]);
        const clone=copy.$node?.animator||copy.animator;
        assert.ok(clone?.human);
        const heel=s.call('Animator','GetBoneTransform',clone,[2]).$node;
        assert.notEqual(heel,call('GetBoneTransform',2).$node);
        const before=s.world(n).p;
        s.call('Animator','Update',clone,[.5]);
        vector(s.world(n).p,before);
        assert.equal(s.map[heel.parent].parent,clone.$node.id);
    }
});

test('Humanoid clip playables apply foot settings, pose the body and never jump the root on seek',()=>{
    const {s,n,a,clip,call}=human({playable:true});
    const source={clip:{$clipData:clip},foot:true,time:.5,previous:0,frame:{deltaTime:.5,effectivePlayState:1}};
    const output={target:a,source,weight:1};
    s.clipPlayer.evaluate(output);
    vector(n.p,v(0,0,.5));
    near(s.map[3].p.z,.3);
    source.foot=false;source.frame.seekOccurred=1;
    source.previous=.5;source.time=3.75;
    s.clipPlayer.evaluate(output);
    near(s.map[3].p.z,-.75);near(n.p.z,.5);
    vector(call('get_deltaPosition'),v());
    source.frame.seekOccurred=0;source.previous=3.75;source.time=4.25;
    s.clipPlayer.evaluate(output);
    near(n.p.z,1);near(s.map[3].p.z,-.25);
});

test('An upper-body layer can move the shoulder while keeping the base root and planted leg',()=>{
    const {s,a,n,clip}=human({playable:true});
    a.human.rig.regions=[1,3];
    const arm={id:17,q:q(),p:v()};
    a.human.nodes.push(arm);
    a.human.rig.regions.push(5);
    const base=s.doc.humanoid.clips[0][0];
    base[0].channels.push([2,0,[0,.5,0]]);
    base[1]={...base[1],p:[0,0,0,0,1,1,0,0],channels:[...base[1].channels,[2,0,[.4,.5,0]]]};
    const frame={deltaTime:.5,effectivePlayState:1};
    const node=foot=>({clip:{$clipData:clip},foot,time:.5,previous:0,frame});
    const graph={layers:true,frame,inputs:[{src:node(false)},{src:node(true)}],weights:[1,1],masks:new Map()};
    const mask=s.call('AvatarMask','.ctor',null,[]);
    for(const part of [0,3]){
        assert.equal(s.call('AvatarMask','GetHumanoidBodyPartActive',mask,[part]),1);
        s.call('AvatarMask','SetHumanoidBodyPartActive',mask,[part,0]);
        assert.equal(s.call('AvatarMask','GetHumanoidBodyPartActive',mask,[part]),0);
    }
    assert.equal(s.call('AvatarMask','GetHumanoidBodyPartActive',mask,[5]),1);
    assert.throws(()=>s.call('AvatarMask','GetHumanoidBodyPartActive',mask,[13]));
    graph.masks.set(1,s.clipPlayer.excludedPaths(mask));
    s.clipPlayer.evaluate({target:a,source:graph,weight:1});
    vector(n.p,v(0,0,.5));
    vector(s.world(s.map[3]).p,v());
    vector(arm.p,v(.4,.5,0));
});
