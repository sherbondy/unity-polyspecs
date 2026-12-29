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
function human({targets=false,loop=true,turn=false,apply=true,flags=0,mask=false,shared=false,timeline=false,playable=false,packed=null}={}){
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
    if(packed)Object.assign(base,packed);
    const baked={0:base,1:{...base,channels:[[0,0,[0,1,0]],[1,0,[0,-1,.3]]]},
        2:{...base,p:[0,0,0,0,1,1,0,0],channels:[[0,0,[0,1,0]],[1,0,[.1,-1,0]]]}};
    const states=[{name:'Run',full:'Base.Run',speed:1,write:true,motion:0,poseFlags:flags,transitions:[]},
        {name:'Slide',full:'Base.Slide',speed:1,write:true,poseFlags:2,motion:0,transitions:[]}];
    const clip={name:'Travel',human:0,time:1,loop,events:[],tracks:[]};
    const config={name:'Gait',clips:[clip],parameters:[],layers:[{name:'Base',states,initial:0,any:[],
        weight:1,excluded:mask?[3]:[]}]};
    const machine=shared?{controller:{$controller:0}}:playable?{unbound:true,parameters:[],clips:[],layers:[]}:config;
    const scene={v:1,animation:true,motionTargets:targets,playables:playable||timeline,directors:timeline,clipPlayables:shared||playable||timeline,
        humanoid:{rigs:[{scale:1.17,paths:['Waist','Waist/Heel'],links:[0,-1,1]}],clips:[{0:baked}]},
        clipLibrary:[clip],controllerLibrary:[{name:'Gait',config:{...config,clips:[{$clip:0,name:'Travel',humanMotion:true,length:1}]}}],
        nodes:[
            {id:1,name:'Walker',animator:{humanRig:0,rootMotion:apply,...machine}},
            {id:2,name:'Waist',parent:1,p:[0,1,0]},
            {id:3,name:'Heel',parent:2,p:[0,-1,0]}
        ]};
    if(timeline)scene.nodes.push({id:4,name:'Director',director:{links:[],references:[]}});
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

function timelineActor(options={}){
    const x=human({...options,timeline:true});
    const {s,a,clip}=x,d=s.map[4].director;
    const travel={start:0,end:4,duration:4,timeScale:1,clipIn:0,pre:'None',post:'None',
        position:[2,0,1],rotation:[0,0,0,1],removeStart:true,asset:{clip:{$clipData:clip}}};
    const track={kind:'motion',name:'Move',clips:[travel],children:[],offsetMode:'ApplyTransformOffsets'};
    d.asset={$timeline:true,name:'Walk',duration:5,tracks:[track]};
    d.links.set(track,a);
    const direct=(name,...args)=>s.call('Playables.PlayableDirector',name,d,args);
    const start=()=>direct('Play');
    const seek=t=>{direct('set_time',t);direct('Evaluate')};
    return {...x,d,travel,track,direct,start,seek};
}
test('Timeline composes track and clip placements once even after a seek, loop or reverse scrub',()=>{
    const {s,n,track,start,seek,call}=timelineActor({playable:true});
    track.position=[1,0,0];
    track.rotation=[0,Math.SQRT1_2,0,Math.SQRT1_2];
    start();
    for(const t of [.25,.25,2.5,.5]){
        seek(t);
        vector(n.p,v(2+t,0,-2));
        rotation(n.q,axisAngle(90,v(0,1,0)));
        vector(call('get_velocity'),v());
    }
    s.tick(.125);
    vector(n.p,v(2.625,0,-2));
});
test('A Timeline on a running controller commits one move, then resumes the controller at the authored end',()=>{
    const {s,n,a,start,travel,call}=timelineActor();
    const events=[];
    s.doc.types={Move:{OnAnimatorMove:0}};
    n.scripts.push({$node:n,$type:'Move',$running:true,$awake:true,$enabled:true});
    const hook=s.hook;
    s.hook=(who,method,...args)=>{
        if(who===n&&method==='OnAnimatorMove'){
            events.push(call('get_deltaPosition'));
            call('ApplyBuiltinRootMotion');
        }else hook(who,method,...args);
    };
    travel.start=.125;travel.end=.25;travel.duration=.125;
    start();
    for(const p of [v(0,0,.0625),v(0,0,.125),v(2,0,1),v(2,0,1.0625),v(2,0,1.125)]){
        s.tick(.0625);
        vector(n.p,p);
    }
    assert.equal(events.length,5);
    vector(events[2],v(2,0,.875));
    vector(events[4],v(0,0,.0625));
    assert.equal(a.applied,true);
});
test('Scene offsets capture the binding once and respect disabled root application',()=>{
    const {n,track,travel,start,seek}=timelineActor({playable:true});
    track.offsetMode='ApplySceneOffsets';track.position=[100,0,0];
    travel.position=[0,0,0];n.p=v(7,0,2);
    start();
    seek(.5);vector(n.p,v(7,0,2.5));
    seek(.75);vector(n.p,v(7,0,2.75));
    const off=timelineActor({apply:false,playable:true});
    off.start();off.seek(.5);vector(off.n.p,v());
});

test('A custom movement callback can decline a Timeline root jump',()=>{
    const {s,n,call,start,seek}=timelineActor({playable:true,apply:false});
    const moves=[];
    s.doc.types={Choice:{OnAnimatorMove:0}};
    n.scripts.push({$node:n,$type:'Choice',$running:true,$awake:true,$enabled:true});
    const before=s.hook;
    s.hook=(who,method,...args)=>{
        if(who===n&&method==='OnAnimatorMove')moves.push(call('get_deltaPosition'));
        else before(who,method,...args);
    };
    start();seek(.5);
    vector(n.p,v());
    assert.equal(moves.length,1);
    vector(moves[0],v(2,0,1.5));
});

test('A Timeline fade keeps narrow steps and weighted tangent keys in both directions',()=>{
    const {s,travel}=timelineActor();
    const at=(kind,t)=>s.call('Timeline.TimelineClip','EvaluateMix'+kind,travel,[t]);
    travel.mixInDuration=travel.mixOutDuration=1;
    travel.mixIn=s.curves.decode({$curve:[[0,0,0,null],[.503,1,0,0],[1,1,0,0]]});
    assert.equal(at('In',.5029),0);
    assert.equal(at('In',.5031),1);
    travel.mixOut=s.curves.decode({$curve:[[0,1,0,-.1,2,0,.72],[1,0,-2,0,1,.08,0]]});
    for(const t of [0,.16,.45,.9,1]){
        near(at('Out',3+t),s.curves.evaluate(travel.mixOut,Math.fround(t)));
    }
    assert.equal(at('Out',4.5),0);
    travel.mixIn=[0,.7,1];
    near(at('In',.25),.35);
});

function contactActor(active=1,ik=true){
    const x=timelineActor();
    const {s,travel,call}=x;
    const modes=s.doc.humanoid.clips[0][0];
    const soles=(distance,height)=>[-.1,.1].map(side=>({p:[side,height,distance],q:[0,0,0,1]}));
    modes[0].soles=soles(0,0);
    modes[1].soles=soles(.25,.03);
    call('set_feetPivotActive',active);
    near(call('get_feetPivotActive'),active);
    travel.asset.applyFootIK=ik;
    travel.start=.125;travel.end=.25;travel.duration=.125;
    travel.position=[0,0,.125];
    return x;
}

test('Sole support persists through the first controller step after an absolute cut',()=>{
    for(const k of [1,.5,0]){
        const {s,n,start,call}=contactActor(k);
        start();
        for(let i=0;i<4;i++)s.tick(.0625);
        vector(n.p,v(0,0,.1875));
        near(call('get_pivotWeight'),.5);
        vector(call('get_pivotPosition'),v(0,.03,.4375));
        s.tick(.0625);
        vector(call('get_deltaPosition'),v(0,0,.0625+.25*k));
        s.tick(.0625);
        vector(call('get_deltaPosition'),v(0,0,.0625));
    }
});

test('Timeline uses the clip foot setting and keeps the contact step during a moving fade',()=>{
    for(const enabled of [false,true]){
        const {s,n,start,travel,call}=contactActor(1,enabled);
        travel.mixOutDuration=.125;
        start();
        for(let i=0;i<4;i++)s.tick(.0625);
        // Both actors move forward at 1 m/s. The outgoing pose is
        // 25 cm ahead at both feet. Half the offset remains when the
        // controller regains half of the weight, transferring 6.25 cm.
        vector(n.p,v(0,0,.1875+(enabled ? .0625 : 0)));
        s.tick(.0625);
        vector(n.p,v(0,0,.25+(enabled ? .1875 : 0)));
        vector(call('get_deltaPosition'),v(0,0,.0625+(enabled ? .125 : 0)));
    }
});

test('Per-foot motion chooses the stationary foot and measures a wrapped step in foot space',()=>{
    const {s,call,update,a}=human();
    const base=s.doc.humanoid.clips[0][0][0];
    const soles=base.soles=[
        {p:[0,-.1,0,0,1,-.1,0,-1],q:[0,0,0,1]},
        {p:[.1,0,0],q:[0,Math.SQRT1_2,0,Math.SQRT1_2]}
    ];
    update(.75);
    near(call('get_pivotWeight'),0);
    vector(call('get_pivotPosition'),v(-.1,0,0));
    vector(a.human.previous.soles[1].shift,v(-.75,0,0));
    update(.5);
    // The left foot releases and replants as the gait crosses the boundary.
    vector(a.human.previous.soles[0].shift,v(0,0,1));
    vector(a.human.previous.soles[1].shift,v(-.5,0,0));
    near(call('get_pivotWeight'),2/3);
    assert.equal(soles[0].p[7],-1);
});

test('Packed Humanoid channels preserve sparse keys, signs, the last tick and large changes of direction',()=>{
    function encode(samples){
        const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        let text='',previous=0;
        const value=[0,0,0,0],step=[0,0,0,0];
        function add(n){
            for(n>>>=0;n>=32;n>>>=5)text+=alphabet[32+(n&31)];
            text+=alphabet[n];
        }
        add(samples.length);
        for(const [i,...row] of samples){
            add(i-previous);
            previous=i;
            row.forEach((x,j)=>{
                const result=Math.round(x*1e7);
                const next=(result-value[j])|0;
                const change=(next-step[j])|0;
                step[j]=next;
                value[j]=result;
                add((change<<1)^(change>>31));
            });
        }
        return text;
    }
    const p=encode([[0,0,1,-.6],[1,199,0,0],[3,-199,0,.1],[5,0,2,1]]);
    const r=encode([[0,0,0,0,1],[3,0,.7071068,0,.7071068],[5,0,1,0,0]]);
    function clip(source=p){
        return human({loop:false,apply:false,packed:{
            clock:[0,.125,.25,.5,.75,1],channels:[[0,0,source],[0,1,r]]
        }});
    }
    const {s,update}=clip(),hip=s.map[2];
    update(.125);vector(hip.p,v(199,0,0));
    update(.375);vector(hip.p,v(-199,0,.1));rotation(hip.q,axisAngle(90,v(0,1,0)));
    update(.5);vector(hip.p,v(0,2,1));rotation(hip.q,axisAngle(180,v(0,1,0)));
    for(const bad of [p.slice(1),p.slice(0,-1),p+'A','///////','DßAAAA',p[0]+'B'+p.slice(2)]){
        assert.throws(()=>clip(bad),/Invalid humanoid keyframe channel/);
    }
});

const matchMask=(p=v(1,1,1),r=1)=>({m_PositionXYZWeight:p,m_RotationWeight:r});
test('Target prediction follows the authored clip and body frames without advancing or moving twice',()=>{
    const landmarks=[0,1,2,3].map(i=>({p:[i,1,0],q:[0,0,0,1]}));
    const {call,update,n}=human({targets:true,packed:{landmarks}});
    const yaw=axisAngle(90,v(0,1,0));
    call('set_rootPosition',v(2,0,1));call('set_rootRotation',yaw);
    vector(call('get_rootPosition'),v(2,0,1));
    rotation(call('get_rootRotation'),yaw);
    vector(n.p,v());
    rotation(n.q,q());
    n.p=v(2,0,1);n.q=yaw;
    call('SetTarget',5,1.5);
    update(.25);
    vector(call('get_targetPosition'),v(3.5,1,-2));
    rotation(call('get_targetRotation'),yaw);
    vector(n.p,v(2.25,0,1));
    near(call('GetCurrentAnimatorStateInfo',0).normalizedTime,.25);
    call('SetTarget',1,.75);
    update(.125);
    vector(call('get_targetPosition'),v(2.75,1,1));
    vector(n.p,v(2.375,0,1));
});
test('An active root request owns only its axes and respects the interval and a large overshoot',()=>{
    const {n,call,update}=human({targets:true});
    const turn=axisAngle(90,v(0,1,0));
    call('MatchTarget',v(3,5,8),turn,0,matchMask(v(1,0,.5),0),.25,.75);
    call('MatchTarget',v(7,7,7),turn,0,matchMask(),0,.5);
    assert.equal(call('get_isMatchingTarget'),1);
    // The start tick contributes one third of the local axis error.
    update(.25);vector(n.p,v(1,0,.25+7.25/6));
    update(.25);vector(n.p,v(2,0,.5+7.25*3/8));
    update(.625);vector(n.p,v(3,0,1.125+7.25*11/16));
    rotation(n.q,q());
    assert.equal(call('get_isMatchingTarget'),0);
});
test('Each hand correction uses the predicted hand frame before turning the root',()=>{
    const landmarks=[0,1,2,3].map(i=>({p:[i,.3,0],q:[0,0,0,1]}));
    const {n,call,update}=human({targets:true,packed:{landmarks}});
    const yaw=axisAngle(90,v(0,1,0)),end=v(1,2,3);
    call('MatchTarget',end,yaw,4,matchMask(),.25);
    update(.5);update(.5);
    vector(add(n.p,rotate(axisAngle(45,v(0,1,0)),v(2,.3,0))),end);
    const reached=add(n.p,rotate(n.q,v(2,.3,0)));
    rotation(n.q,yaw);
    update(.25);
    vector(add(n.p,rotate(n.q,v(2,.3,0))),add(reached,v(.25,0,0)));
});
test('An in-progress match uses the remaining interval, with explicit cancellation and completion',()=>{
    const {n,call,update}=human({targets:true});
    update(.5);
    call('MatchTarget',v(1,2,3),q(),0,matchMask(),.25,.75);
    update(.125);vector(n.p,v(.5,1,1.75));
    call('InterruptMatchTarget',0);
    update(.25);vector(n.p,v(.5,1,2));
    call('MatchTarget',v(1,2,3),q(),0,matchMask(),.75);
    call('InterruptMatchTarget');update(0);
    vector(n.p,v(1,2,3));
    assert.equal(call('get_isMatchingTarget'),0);
});
test('Root motion gates queued matches and crossfades respect the completion flag',()=>{
    for(const apply of [true,false])for(const finish of [0,1]){
        const {n,call,update}=human({targets:true,apply});
        const point=v(6,0,4);
        call('MatchTarget',point,q(),0,matchMask(),.125,.75,finish);
        update(.25);
        assert.equal(call('get_isMatchingTarget'),1);
        if(!apply){
            update(1);
            assert.equal(call('get_isMatchingTarget'),1);
            vector(n.p,v());
            call('InterruptMatchTarget',0);
            assert.equal(call('get_isMatchingTarget'),0);
            continue;
        }
        call('CrossFade','Slide',.5,0,0);
        update(.125);
        assert.equal(call('get_isMatchingTarget'),0);
        if(finish)vector(n.p,point);
        else assert.ok(n.p.x<3);
    }
});

test('Target clocks are absolute across loops and a transform edit waits for the next evaluation',()=>{
    const {call,n,update}=human({targets:true});
    update(1.125);
    call('SetTarget',0,.75);update(.125);
    vector(call('get_targetPosition'),v(0,0,.75));
    const prior=call('get_rootPosition'),before=call('get_rootRotation');
    n.p=v(2,1,-1);n.q=axisAngle(65,v(0,1,0));
    vector(call('get_rootPosition'),prior);rotation(call('get_rootRotation'),before);
    update(0);
    vector(call('get_rootPosition'),n.p);rotation(call('get_rootRotation'),n.q);
});

test('Passing a deadline keeps the excess stride in the original frame during a turn',()=>{
    const {call,n,update}=human({targets:true});
    const turn=axisAngle(90,v(0,1,0)),point=v(1,2,3);
    call('MatchTarget',point,turn,0,matchMask(),0,.5);
    update(.75);
    vector(n.p,v(1,2,3.25));
    rotation(n.q,turn);
    assert.equal(call('get_isMatchingTarget'),0);
});

test('The pending target selects the Avatar axes before the next animation sample',()=>{
    const landmarks=[0,1,2,3].map(i=>({p:[i,1,0],q:[0,0,0,1]}));
    const {call,update,n}=human({targets:true,packed:{landmarks}});
    update(.25);
    vector(call('get_targetPosition'),n.p);
    const d=Math.SQRT1_2;
    for(const [part,basis] of [[2,q(.5,-.5,.5,.5)],[3,q(.5,-.5,.5,.5)],[4,q(d,0,d,0)],[5,q(0,d,0,d)]]){
        call('SetTarget',part,.75);
        rotation(call('get_targetRotation'),basis);
        vector(call('get_targetPosition'),n.p);
    }
    update(.125);
    vector(call('get_targetPosition'),v(3,1,.75));
    rotation(call('get_targetRotation'),q());
    call('SetTarget',0,.75);
    rotation(call('get_targetRotation'),q(0,-d,0,d));
    call('Play','Slide',0,0);
    update(0);
    update(.25);
    vector(call('get_targetPosition'),n.p);
    rotation(call('get_targetRotation'),n.q);
});

test('A matching target predicts the remaining placement after each correction',()=>{
    const {call,update}=human({targets:true});
    const goal=v(2,1,4);
    call('MatchTarget',goal,q(),0,matchMask(),0,.5);
    update(.25);
    vector(call('get_targetPosition'),v(1,.5,2.25));
    update(.25);
    vector(call('get_targetPosition'),goal);
    assert.equal(call('get_isMatchingTarget'),0);
});
