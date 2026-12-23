import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
const {v,q,axisAngle}=polyMath();
const near=(a,b,t=2e-5)=>assert(Math.abs(a-b)<=t,a+' != '+b);

function graph(body,motion=()=>{},humanoid=false){
    const config={parameters:[],layers:[],clips:[],...(humanoid?{humanRig:0,feet:[.07,.09]}:{})};
    const doc={v:1,animation:true,animationJobs:true,playables:true,clipPlayables:true,jobs:true,buffers:true,values:true,
        humanoidIK:humanoid,humanMotion:true,humanoid:{rigs:humanoid?[{links:[0,1,2,3],scale:1.3,
            paths:['Base','Base/Elbow','Base/Elbow/Hand'],limbs:[[0,1,2]]}]:[],clips:[]},
        types:{$animationJobs:{Arm:{ProcessRootMotion:0,ProcessAnimation:1}}},nodes:[
            {id:1,name:'Actor',p:[2,0,0],animator:config},
            {id:2,name:'Base',parent:1,p:[0,1,0]},
            {id:3,name:'Elbow',parent:2,p:[1,0,0]},
            {id:4,name:'Hand',parent:3,p:[1,.15,0]},
            {id:5,name:'Marker',p:[3.2,2,0]},
            {id:6,name:'Other',animator:{clips:[],layers:[],parameters:[]}}]};
    const s=polyScene(doc,[motion,body]);
    const rig=s.map[1].animator;
    const transform=i=>s.component(s.map[i],'Transform');
    const control=(method,...args)=>s.call('Animations.AnimatorJobExtensions',method,null,[rig,...args]);
    const get=(x,name,...args)=>s.call(x.$type,name,x,args);
    const g=s.call('Playables.PlayableGraph','Create',null,['Trial']);
    const o=s.call('Animations.AnimationPlayableOutput','Create',null,[g,'Drive',rig]);
    const create=(props={},ports=0)=>s.call('Animations.AnimationScriptPlayable','Create',null,
        [g,{$type:'Arm',$struct:true,...props},ports],'Arm');
    function use(p,dt=.125){
        s.call('Playables.PlayableOutputExtensions','SetSourcePlayable',null,[o,p,0]);
        get(g,'Evaluate',dt);
    }
    get(g,'SetTimeUpdateMode',2);
    get(g,'Play');
    return {s,g,o,create,transform,get,use,control};
}

test('A struct job owns its value data and its streams expire after evaluation',()=>{
    let held;
    const order=[];
    const {g,get,s,use,create,control,transform}=graph((_,[job,x])=>{
        order.push('pose');
        held=x;
        assert.equal(get(x,'get_isValid'),1);
        assert.equal(get(job.scene,'IsValid',x),1);
        const target=get(job.scene,'GetPosition',x);
        get(job.bone,'SetPosition',x,target);
        const position=get(job.bone,'GetPosition',x);
        near(position.x,3.2);
        near(position.y,2);
        near(s.world(s.map[4]).p.x,4);
        const result={};
        get(job.bone,'GetGlobalTR',x,s.ref(result,'p'),s.ref(result,'q'));
        near(result.p.y,2);
        near(get(job.bone,'GetLocalToWorldMatrix',x).m03,3.2);
        assert.equal(get(job.bone,'GetPositionReadMask',x),1);
        get(job.bone,'SetLocalTRS',x,v(10,20,30),q(),v(1,1,1),1);
        near(get(job.bone,'GetPosition',x).x,3.2);
        job.counter++;
    },(_,[job,x])=>{
        order.push('root');
        near(get(x,'get_deltaTime'),.125);
        get(x,'set_velocity',v(2,0,0));
        near(get(x,'get_velocity').x,2);
        assert.equal(job.counter,12);
    });
    const bone=control('BindStreamTransform',transform(4));
    const p=create({counter:12,bone,scene:control('BindSceneTransform',transform(5))});
    const retrieve=()=>s.call(p.$type,'GetJobData',p,[],'Arm');
    const clone=retrieve();
    clone.counter=27;
    assert.equal(retrieve().counter,12);
    use(p);
    assert.deepEqual(order,['root','pose']);
    near(s.world(s.map[4]).p.x,3.2);
    near(s.world(s.map[4]).p.y,2);
    assert.equal(retrieve().counter,13);
    assert.equal(get(held,'get_isValid'),0);
    assert.equal(get(bone,'IsValid',held),0);
    assert.throws(()=>get(bone,'GetLocalScale',held));
    assert.throws(()=>s.call(p.$type,'GetJobData',p,[],'Other'));
    s.call(p.$type,'SetJobData',p,[clone],'Arm');
    assert.equal(retrieve().counter,27);
    get(g,'Destroy');
    s.tick(1/60); // Unity releases the graph at the end of the frame.
    assert.throws(retrieve);
});

test('Explicit mixing can sample both read-only input streams even at zero weight',()=>{
    const {g,s,get,control,transform,create,use}=graph((_,[job,x])=>{
        if(job.leaf){get(job.bone,'SetLocalPosition',x,v(job.leaf,0,0));return}
        assert.equal(get(x,'get_inputStreamCount'),2);
        const a=get(x,'GetInputStream',0),b=get(x,'GetInputStream',1);
        const p=get(job.bone,'GetLocalPosition',a),q=get(job.bone,'GetLocalPosition',b);
        assert.equal(p.x,5);assert.equal(q.x,13);
        assert.throws(()=>get(x,'GetInputStream',2));
        assert.throws(()=>get(job.bone,'SetLocalPosition',b,v(20,0,0)));
        get(job.bone,'SetLocalPosition',x,v(p.x*.75+q.x*.25,0,0));
    });
    const bone=control('BindStreamTransform',transform(2));
    const a=create({bone,leaf:5}),b=create({bone,leaf:13}),pair=create({bone},2);
    get(g,'Connect',a,0,pair,0);get(g,'Connect',b,0,pair,1);
    get(pair,'SetProcessInputs',0);
    assert.equal(get(pair,'GetProcessInputs'),0);
    use(pair);
    near(s.map[2].p.x,7);
});

test('Scene handles read the scene, stream writes compose under scaled and rotated parents',()=>{
    const {s,get,control,transform}=graph(()=>{});
    s.map[1].q=axisAngle(45,v(0,0,1));s.map[1].s=v(2,3,1);
    s.map[2].q=axisAngle(35,v(0,1,0));
    const box={},ref=s.ref(box,'active');
    assert.equal(control('OpenAnimationStream',ref),1);
    const x=box.active;
    const stream=control('BindStreamTransform',transform(4)),scene=control('BindSceneTransform',transform(4));
    const old=get(scene,'GetPosition',x);
    const wanted=v(2.5,1.1,-.65);
    get(stream,'SetGlobalTR',x,wanted,axisAngle(45,v(0,1,0)),false);
    const actual=get(stream,'GetPosition',x);
    for(const k of ['x','y','z']){
        near(actual[k],wanted[k]);
        near(get(scene,'GetPosition',x)[k],old[k]);
    }
    near(get(stream,'GetLocalToWorldMatrix',x).m23,wanted.z);
    control('UnbindAllStreamHandles');
    assert.equal(get(stream,'IsValid',x),0);
    assert.equal(get(scene,'IsValid',x),1);
    control('CloseAnimationStream',ref);
    assert.equal(get(x,'get_isValid'),0);
    assert.equal(get(box.active,'get_isValid'),0);
    assert.throws(()=>control('BindStreamTransform',transform(5)));
    assert.throws(()=>control('CloseAnimationStream',ref));
});

test('Custom properties are typed, mutable inside one pose and isolated across frames',()=>{
    let frames=0;
    const {s,get,control,create,use}=graph((_,[job,x])=>{
        frames++;
        const h=job.h;
        assert.equal(get(h,'GetFloat',x),0);
        get(h,'SetFloat',x,.625);
        near(get(h,'GetFloat',x),.625);
        assert.equal(get(h,'GetReadMask',x),1);
        assert.throws(()=>get(h,'GetInt',x));
        assert.throws(()=>get(x,'AsHuman'));
    });
    const h=control('BindCustomStreamProperty','Drive',5);
    const p=create({h});
    use(p);use(p);
    assert.equal(frames,2);
});

test('Humanoid stream goals resolve in root space and use the calibrated limb solver',()=>{
    const {s,get,create,use}=graph((_,[job,x])=>{
        const h=get(x,'AsHuman');
        assert.equal(get(h,'get_isValid'),1);
        near(get(h,'get_humanScale'),1.3);
        near(get(h,'get_leftFootHeight'),.07);
        const goal=v(1.2/1.3,2/1.3,0);
        get(h,'SetGoalLocalPosition',0,goal);
        near(get(h,'GetGoalPosition',0).x,3.2);
        near(get(h,'GetGoalLocalPosition',0).x,goal.x);
        near(get(h,'GetGoalPositionFromPose',0).x,4);
        get(h,'SetGoalWeightPosition',0,1);
        get(h,'SolveIK');
        const tip=get(h,'GetGoalPositionFromPose',0);
        near(tip.x,3.2,.002);
        near(tip.y,2,.002);
    },()=>{},true);
    use(create());
    near(s.world(s.map[4]).p.x,3.2,.002);
    near(s.world(s.map[4]).p.y,2,.002);
});

test('Pose edits reach a downstream stream and its reopened Animator without mutating the input',()=>{
    const {s,get,g,create,use,control}=graph((_,[job,x])=>{
        const h=get(x,'AsHuman');
        const yaw=a=>axisAngle(a,v(0,1,0));
        if(job.source){
            get(h,'set_bodyLocalRotation',yaw(25));
            get(h,'set_bodyLocalPosition',v(.2,.9,.1));
            return;
        }
        const source=get(get(x,'GetInputStream',0),'AsHuman');
        near(get(h,'get_bodyRotation').y,yaw(25).y);
        get(h,'set_bodyPosition',v(2.4,1.2,.6));
        get(h,'set_bodyRotation',yaw(-40));
        near(get(source,'get_bodyLocalPosition').x,.2);
        near(get(source,'get_bodyLocalRotation').y,yaw(25).y);
        assert.throws(()=>get(source,'set_bodyRotation',yaw(90)));
    },(_, [job,x])=>{if(!job.source)get(x,'set_velocity',v(0,0,2))},true);
    const a=create({source:true}),b=create({},1);
    get(g,'Connect',a,0,b,0);
    s.call('Playables.PlayableExtensions','SetInputWeight',null,[b,0,1]);
    use(b);
    const record={},slot=s.ref(record,'stream');
    assert.equal(control('OpenAnimationStream',slot),1);
    const h=get(record.stream,'AsHuman');
    near(get(h,'get_bodyLocalPosition').x,.4/1.3);
    near(get(h,'get_bodyPosition').y,1.2);
    near(get(h,'get_bodyRotation').y,axisAngle(-40,v(0,1,0)).y);
    near(s.map[1].animator.human.previous.p.z,.25*1.3);
    control('CloseAnimationStream',slot);
    assert.equal(get(h,'get_isValid'),0);
});

test('IK near maximum reach uses Avatar stretch for rotation without changing stream bone lengths',()=>{
    const {s,get,create,use}=graph((_,[job,x])=>{
        const h=get(x,'AsHuman');
        get(h,'SetGoalLocalPosition',0,v(0,3/1.3,0));
        get(h,'SetGoalWeightPosition',0,1);
        get(h,'SolveIK');
        const end=get(h,'GetGoalPositionFromPose',0);
        near(end.x,2,.0001);
        assert(end.y>2.90&&end.y<2.995);
    },()=>{},true);
    s.map[1].animator.human.rig.stretch=[.12,.1];
    use(create());
    near(s.map[3].p.x,1);
    near(s.map[4].p.x,1);
    near(s.map[4].p.y,.15);
});

test('Local goal axes use the Avatar frame on the right of the goal rotation',()=>{
    const {product,inv}=polyMath();
    const pitch=axisAngle(40,v(1,0,0)),frame=q(-.5,.5,-.5,.5);
    function rotation(a,b){
        near(Math.abs(a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w),1);
    }
    const {s,get,create,use}=graph((_,[job,x])=>{
        const h=get(x,'AsHuman');
        get(h,'SetGoalLocalRotation',0,pitch);
        rotation(get(h,'GetGoalRotation',0),product(product(root,pitch),inv(frame)));
        rotation(get(h,'GetGoalLocalRotation',0),pitch);
        get(h,'SetGoalRotation',0,pitch);
        rotation(get(h,'GetGoalLocalRotation',0),product(product(inv(root),pitch),frame));
    },()=>{},true);
    const root=s.map[1].q=axisAngle(-30,v(0,1,0));
    s.map[1].animator.human.rig.goalFrames=[[frame.x,frame.y,frame.z,frame.w]];
    use(create());
});
