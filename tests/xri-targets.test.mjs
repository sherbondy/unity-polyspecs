import test from 'node:test';
import assert from 'node:assert/strict';
import {loadExample,polyScene} from '../tools/runtime.mjs';
import {hand} from '../tools/hands.mjs';

const ns='XR.Interaction.Toolkit.',filters=ns+'Filtering.',targetFilter=filters+'XRTargetFilter',
    socket=ns+'Interactors.XRSocketInteractor',point=ns+'Interactors.XRBaseInteractor',
    target=ns+'Interactables.XRBaseInteractable',select=ns+'Interactors.IXRSelectInteractor',
    receiver=ns+'Interactables.IXRSelectInteractable',info=ns+'Interactables.DistanceInfo';
const linear=(a=0,b=1)=>({$curve:[[0,a,0,b-a],[1,b,b-a,0]],pre:8,post:8});
const row=(kind,props={})=>({type:filters+'XR'+kind+'Evaluator',weight:linear(),...props});
function fixture(change=()=>{},socketMode=true){
    const {doc,program}=loadExample('xri');
    const first=doc.nodes.find(n=>n.interactable),pointer=doc.nodes.find(n=>n.interactor?.source===2);
    const bare=(id,p,parent=0)=>({id,p,parent,name:'node'+id,active:true,layer:0,q:[0,0,0,1],s:[1,1,1]});
    const a={...bare(5,[0,0,.2]),s:[.1,.1,.1],shapes:first.shapes,interactable:{
        ...first.interactable,colliders:[5],surfaces:[{$id:5,kind:'BoxCollider',$shape:0}],distanceMode:0,dynamic:false}};
    const b=structuredClone(a);b.id=6;b.p=[.2,0,.3];b.interactable.colliders=[6];b.interactable.surfaces[0].$id=6;
    const p={...bare(7,[0,0,0]),interactor:{...pointer.interactor,attach:8,
        ...socketMode?{type:socket,socket:true,active:true,radius:1,delay:0}:{mode:1,poke:false,radius:.6}}};
    const at=bare(8,[0,0,0],7);
    const f={...bare(9,[0,0,0]),targetFilter:{type:targetFilter,enabled:true,evaluators:[row('Distance',{maxDistance:1})]}};
    doc.nodes=[...doc.nodes.filter(n=>n.camera||n.manager),p,at,a,b,f];doc.curves=true;
    change({p,at,a,b,f,doc});
    const s=polyScene(doc,program,{}),call=(t,k,x,...args)=>s.call(t,k,x,args);
    const filter=s.map[9].targetFilter;
    return {s,call,p:s.map[7].pointer,a:s.map[5].target,b:s.map[6].target,filter,
        run:(method,...args)=>call(targetFilter,method,filter,...args),tick:()=>s.tick(1/60)};
}
const xyz=(x=0,y=0,z=0)=>({x,y,z});
const eq=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' vs '+b);

test('Both sides see independent local and world snapshots at entry, through exit and cancellation',()=>{
    const {p,a,s,call,tick}=fixture(({p,at,a})=>{
        p.p=[1,.5,0];at.p=[.1,0,.3];a.p=[2,1,3];
        p.interactor.startingSelection={$id:5,kind:a.interactable.type};
        p.interactor.radius=.01;
    });
    const get=()=>call(select,'GetLocalAttachPoseOnSelect',p,a);
    const view=()=>call(receiver,'GetAttachPoseOnSelect',a,p);
    const observed=[];
    for(const event of ['selectEntered','selectExited']){
        const ev=call(target,'get_'+event,a);
        s.listen(ev,'AddListener',[{$nativeDelegate:arg=>observed.push([event,get().position.x,view().position.z,arg.isCanceled])}]);
    }
    assert.equal(get().rotation.w,1);
    tick();
    assert.equal(p.selected,a);
    eq(call(point,'GetAttachPoseOnSelect',p,a).position.x,1.1);
    eq(get().position.x,.1);
    const snap=get();snap.position.x=45;
    s.move(s.map[8],xyz(8,1,0));tick();
    eq(get().position.x,.1);eq(view().position.z,3);
    call('Behaviour','set_enabled',p,false);
    assert.equal(observed.length,2);
    for(const [idx,entry] of observed.entries()){
        assert.equal(entry[0],idx?'selectExited':'selectEntered');
        eq(entry[1],.1);eq(entry[2],3);assert.equal(entry[3],idx);
    }
    assert.equal(p.selected,null);eq(get().position.x,0);eq(view().position.z,0);
    // Move away so normal socket proximity cannot select the released object again.
    s.move(s.map[8],xyz(12,3,1));
    call('Behaviour','set_enabled',p,true);tick();assert.equal(p.selected,null);
});

test('Initial selection waits for registration, a later setting is not a selection request',()=>{
    const {p,a,b,s,call,tick}=fixture(({p,a})=>{p.interactor.radius=.01;a.active=false});
    call(point,'set_startingSelectedInteractable',p,a);tick();assert.equal(p.selected,null);
    call('GameObject','SetActive',s.component(a.$node,'GameObject'),true);
    tick();assert.equal(p.selected,a);
    call(point,'set_startingSelectedInteractable',p,b);
    assert.equal(call(point,'get_startingSelectedInteractable',p),b);
    tick();assert.equal(p.selected,a);
});

test('Distance queries use transform, collider origin, collider volume, triggers and managed override',()=>{
    const {call,s,p,a}=fixture(({a})=>{a.shapes[0].center=[0,0,.25]});
    const at=xyz(),get=()=>call(target,'GetDistance',a,at);
    const mode=n=>call(target,'set_distanceCalculationMode',a,n);
    assert.equal(get().collider,null);eq(get().distanceSqr,.04);
    mode(1);const collider=s.map[5].shapes[0].component;
    assert.equal(get().collider,collider);eq(get().point.z,.2);
    mode(2);eq(get().point.z,.175);
    const ref=s.ref({},'value',s.zero(info));
    assert.equal(call(ns+'Utilities.XRInteractableUtility','TryGetClosestPointOnCollider',null,a,at,ref),1);
    eq(call(info,'get_distanceSqr',ref),.175**2);
    call(info,'set_point',ref,xyz(1,1,1));eq(call(info,'get_point',ref).z,1);
    assert.equal(call(info,'get_collider',ref),collider);
    call('Collider','set_isTrigger',collider,1);
    assert.equal(get().collider,null);assert.equal(get().distanceSqr,Math.fround(3.4028234663852886e38));
    call(target,'set_getDistanceOverride',a,{$nativeDelegate:(x,pos)=>({...s.zero(info),point:pos,distanceSqr:x===a?16:25})});
    eq(call(target,'GetDistanceSqrToInteractor',a,p),16);
    call(target,'set_getDistanceOverride',a,null);mode(0);
    eq(call(target,'GetDistanceSqrToInteractor',a,p),.04);
});

test('Shared filters keep zero, exclude negative scores, order results and release on unlink',()=>{
    const {p,a,b,filter,run,call,s}=fixture(({f})=>{f.targetFilter.evaluators[0].weight=linear(1,0)});
    const results=[b,b],input=[a,b];
    call(point,'set_targetFilter',p,filter);
    const linked=[];run('GetLinkedInteractors',linked);assert.equal(linked[0],p);
    run('Process',p,input,results);assert.equal(results[0],b);assert.equal(results[1],a);
    assert.equal(input[0],a);
    const ev=run('GetEvaluatorAt',0);
    const set=(a,b)=>call(filters+'XRTargetEvaluator','set_weight',ev,s.decode(linear(a,b)));
    set(0,0);run('Process',p,input,results);assert.equal(results.length,2);
    set(1,-.1);run('Process',p,input,results);assert.equal(results.length,1);assert.equal(results[0],b);
    call(point,'set_targetFilter',p,null);run('GetLinkedInteractors',linked);assert.equal(linked.length,0);
});

test('The selected socket and direct hit follow the active filter. Disabling it restores proximity order',()=>{
    for(const socketMode of [true,false])for(const enabled of [true,false]){
        const {p,s,filter,a,b,tick}=fixture(({p,f})=>{
            f.targetFilter.evaluators[0].weight=linear(1,0);
            p.interactor.startingFilter={$id:9,kind:targetFilter};
        },socketMode);
        s.call('Behaviour','set_enabled',filter,[+enabled]);
        if(!socketMode)s.spatial.update(hand(2,0,0,.2,true));
        tick();
        assert.equal(p.selected?.$node.id,(enabled?b:a).$node.id);
    }
});

test('Gaze direction, recency, runtime evaluator edits and error recovery compose',()=>{
    const {p,a,b,s,run,filter,call,tick}=fixture(({f})=>{
        f.targetFilter.evaluators=[row('AngleGaze',{maxAngle:60,gaze:9})];
    });
    const evalType=filters+'XRTargetEvaluator',angle=run('GetEvaluatorAt',0);
    const score=(e,x)=>call(evalType,'GetWeightedScore',e,p,x);
    eq(score(angle,a),1);eq(score(angle,b),0);
    const recent=run('AddEvaluator',filters+'XRLastSelectedEvaluator');
    run('MoveEvaluatorTo',recent,0);assert.equal(run('GetEvaluatorAt',0),recent);
    eq(score(recent,a),.5);
    call(point,'set_targetFilter',p,filter);
    tick();eq(score(recent,a),1);eq(score(recent,b),.5);
    call(evalType,'set_enabled',recent,false);eq(score(recent,a),.5);
    call(evalType,'Dispose',recent);assert.equal(run('get_evaluatorCount'),1);
    assert.equal(call(evalType,'get_disposed',recent),1);
    call(target,'set_getDistanceOverride',a,{$nativeDelegate:()=>run('RemoveEvaluatorAt',0)});
    assert.throws(()=>run('Process',p,[a],[]));
    assert.equal(run('get_canProcess'),1);
    call(target,'set_getDistanceOverride',a,null);run('RemoveEvaluatorAt',0);
    assert.equal(run('get_evaluatorCount'),0);
});

test('A callback that changes a collider cannot feed a stale trigger contact to the next socket',()=>{
    for(const change of ['move-away','move-in','disable','teleport-parent']){
        const {s,a,b,p,tick,call}=fixture(({doc,a,b,p})=>{
            a.p=[0,0,0];b.p=[0,0,0];
            a.interactable.layers=p.interactor.layers=1;
            b.interactable.layers=2;
            p.interactor.monitorContacts=true;
            p.shapes=[{kind:'BoxCollider',size:[.5,.5,.5],center:[0,0,0],enabled:true,trigger:true}];
            const other=structuredClone(p);
            other.id=24;other.name='Neighbor';other.interactor.layers=2;other.interactor.attach=0;
            const parent={id:25,parent:0,name:'Holder',p:[0,0,0],q:[0,0,0,1],s:[1,1,1],active:true,layer:0};
            if(change==='move-in')b.p=[1,0,0];
            if(change==='teleport-parent')b.parent=parent.id;
            doc.nodes.push(other,parent);
        });
        const received=[];
        const onEnter=(x,listener)=>s.listen(call(target,'get_selectEntered',x),'AddListener',[{$nativeDelegate:listener}]);
        onEnter(a,()=>{
            received.push('first');
            if(change==='disable')call('Behaviour','set_enabled',b,false);
            else if(change==='teleport-parent')s.move(s.map[25],xyz(1,0,0));
            else s.move(b.$node,xyz(change==='move-in'?0:1,0,0));
        });
        onEnter(b,()=>received.push('second'));
        tick();
        assert.equal(p.selected?.$node.id,5,change);
        const expected=change==='move-in'?['first','second']:['first'];
        assert.deepEqual(received,expected,change);
        tick();
        assert.deepEqual(received,expected,change+' after another frame');
    }
});

test('Moving a hovered object outside a trigger prevents selection even on the first frame',()=>{
    const {s,a,p,tick,call}=fixture(({p,b})=>{
        b.active=false;
        p.interactor.monitorContacts=true;
        p.shapes=[{kind:'BoxCollider',size:[1,1,1],center:[0,0,0],enabled:true,trigger:true}];
    });
    const observed=[];
    for(const evt of ['hoverEntered','hoverExited','selectEntered'])
        s.listen(call(target,'get_'+evt,a),'AddListener',[{$nativeDelegate:()=>{
            observed.push(evt);
            if(evt==='hoverEntered')s.move(a.$node,xyz(2,0,0));
        }}]);
    tick();
    assert.equal(p.selected,null);
    tick();
    assert.deepEqual(observed,['hoverEntered','hoverExited']);
});

test('A triggerless socket is manual, while a compound trigger registers edge contact and ignores excluded layers',()=>{
    for(const mode of ['manual','contact','disabled','matrix','wrongBody']){
        const {p,a,s,tick,call}=fixture(({p,a,b,doc})=>{
            p.interactor.monitorContacts=true;
            p.body={kinematic:true,mass:1,gravity:0,detect:true};
            p.interactor.keep=false;
            a.p=[0,0,.149];b.active=false;
            if(mode==='manual')return;
            doc.nodes.push({id:24,parent:7,p:[0,0,0],name:'Trigger',q:[0,0,0,1],s:[1,1,1],active:true,layer:1,
                body:mode==='wrongBody'?{...p.body}:undefined,
                shapes:[{kind:'SphereCollider',sphere:true,trigger:true,enabled:mode!=='disabled',radius:.1,size:[.2,.2,.2],center:[0,0,0]}]});
            if(mode==='matrix'){doc.matrix=Array(32).fill(-1);doc.matrix[1]=-2;doc.matrix[0]=-3}
        });
        tick();
        assert.equal(p.selected?.$node.id,mode==='contact'?5:undefined,mode);
        if(mode==='contact'){
            s.move(a.$node,xyz(0,0,.5));tick();
            assert.equal(p.selected,null);assert.equal(p.hovered,null);
        }
        if(mode==='manual'){
            const m=call(point,'get_interactionManager',p);
            call(ns+'XRInteractionManager','SelectEnter',m,p,a);
            assert.equal(p.selected,a);
        }
    }
});

test('Contact sockets hover each target and sort by the interactable surface mode independent of selection state',()=>{
    const {a,b,p,tick,call}=fixture(({p,b})=>{
        p.interactor.monitorContacts=true;
        p.shapes=[{kind:'BoxCollider',size:[1,1,1],center:[0,0,0],enabled:true,trigger:true}];
        b.s=[.5,.5,.5];b.interactable.distanceMode=2;
    });
    tick();
    assert.equal(p.selected?.$node.id,b.$node.id);
    const visitors=call(point,'get_interactablesHovered',p);
    assert.equal(visitors.length,2);
    assert.equal(call(point,'IsHovering',p,a),1);
    assert.equal(call(point,'IsHovering',p,b),1);
    call('Behaviour','set_enabled',p,0);
    assert.equal(a.hovers.length+b.hovers.length,0);
    assert.equal(b.selectors.length,0);
});

test('Ray selection snapshots the unextended attach and a listener can restore it before movement',()=>{
    for(const restore of [false,true]){
        const {p,a,s,call,tick}=fixture(({p,a,b})=>{
            p.interactor={...p.interactor,type:ns+'Interactors.XRRayInteractor',mode:2,
                createAttach:true,rayAttach:true,attach:0,forceGrab:false};
            a.p=[0,0,1];a.interactable.individualAttach=true;b.active=false;
        },false);
        const follow=()=>call(point,'GetAttachTransform',p,a);
        assert.notEqual(follow().$node,p.$node);
        let before,extended;
        s.listen(call(target,'get_selectEntered',a),'AddListener',[{$nativeDelegate:()=>{
            before=call(select,'GetLocalAttachPoseOnSelect',p,a);
            extended=call('Transform','get_position',follow()).z;
            if(restore)call('Transform','SetLocalPositionAndRotation',follow(),before.position,before.rotation);
        }}]);
        const pose=held=>hand(2,0,-.3,.2,held,{ray:[0,0,0,0,0,1]});
        s.spatial.update(pose(false));tick();
        eq(follow().$node.p.z,0);
        s.spatial.update(pose(true));tick();
        assert.equal(p.selected?.$node.id,5);eq(before.position.z,0);eq(extended,.95);
        eq(s.world(a.$node).p.z,restore?0:.95);
        s.spatial.update(pose(false));tick();eq(follow().$node.p.z,0);assert.equal(p.selected,null);
    }
});

test('Dynamic grab transforms are per pointer and survive a two-hand rebase without changing selection snapshots',()=>{
    const {p,s,a,call}=fixture(({p,a,doc})=>{
        p.interactor.createAttach=true;p.interactor.attach=0;
        p.p=[0,0,.15];
        const other=structuredClone(p);other.id=12;other.p=[.1,0,.2];doc.nodes.push(other);
        a.interactable.dynamic=true;a.interactable.individualAttach=true;a.interactable.multiple=true;
        a.interactable.reinitialize=true;
    },false);
    const r=s.map[12].pointer;
    const m=call(point,'get_interactionManager',p);
    const act=(key,x)=>call(ns+'XRInteractionManager',key,m,x,a);
    const at=x=>call(target,'GetAttachTransform',a,x).$node;
    act('SelectEnter',p);act('SelectEnter',r);
    assert.equal(a.selectors.length,2);assert.notEqual(at(p),at(r));
    eq(s.world(at(p)).p.z,.15);eq(s.world(at(r)).p.x,.1);
    const snap=()=>call(receiver,'GetLocalAttachPoseOnSelect',a,r);
    eq(snap().position.x,1);
    s.move(r.$node,xyz(.2,0,.3));act('SelectExit',p);
    eq(s.world(at(r)).p.x,.2);eq(snap().position.x,1);
    act('SelectExit',r);eq(snap().position.x,0);assert.equal(at(r),a.$node);
    const count=s.nodes.length;
    for(let i=0;i<12;i++){act('SelectEnter',p);act('SelectExit',p)}
    assert.equal(s.nodes.length,count);
});

test('Far filters rerank visible candidates, keep the first physics hit, and never see through a wall',()=>{
    const ray=ns+'Interactors.XRRayInteractor';
    for(const rig of [false,true])for(const wall of [false,true]){
        const {p,s,call,tick}=fixture(({p,a,b,doc,f})=>{
            p.interactor={...p.interactor,mode:2,closestOnly:false,createAttach:true,attach:0,type:ray,
                startingFilter:{$id:9,kind:targetFilter}};
            if(rig)doc.xr.rig=true;
            a.p=[0,0,.3];b.p=[0,0,.6];
            f.targetFilter.evaluators[0].weight=linear(1,0);
            if(wall)doc.nodes.push({id:15,name:'Wall',p:[0,0,.45],active:true,layer:0,shapes:structuredClone(a.shapes),s:[.1,.1,.05]});
        },false);
        s.spatial.update(hand(2,0,-.3,.2,false,{ray:[0,0,0,0,0,1]}));tick();
        assert.equal(p.hovered?.$node.id,wall?5:6);assert.equal(p.currentHit?.collider.$node.id,5);
        assert.equal(call(point,'get_interactablesHovered',p).length,wall?1:2);
        call(ray,'set_hitClosestOnly',p,1);tick();
        assert.equal(p.hovered?.$node.id,5);assert.equal(call(point,'get_interactablesHovered',p).length,1);
        call(ray,'set_hitClosestOnly',p,0);tick();s.spatial.update({slot:2,cancel:true});tick();
        assert.equal(call(point,'get_interactablesHovered',p).length,0);
    }
});

test('Direct selection distinguishes distance to a collider surface from distance to its center',()=>{
    for(const mode of [0,1,2,3]){
        const {p,s,call,tick}=fixture(({a,b,p})=>{
            a.p=[0,0,.35];b.p=[.1,0,.5];b.s=[.5,.5,.5];
            a.interactable.distanceMode=2;b.interactable.distanceMode=2;
            p.interactor.nearOrder=mode;p.interactor.nearFar=true;
            p.interactor.type=ns+'Interactors.NearFarInteractor';
        },false);
        assert.equal(call(p.$type,'get_nearCasterSortingStrategy',p),mode);
        s.spatial.update(hand(2,0,0,.2,false));tick();
        assert.equal(p.hovered?.$node.id,mode>=2?6:5,'mode '+mode);
    }
});

const managerType=ns+'XRInteractionManager';
const noManager=doc=>{doc.nodes=doc.nodes.filter(n=>!n.manager)};
test('Automatic manager is shared by activities, scopes collider registration and cancels current selections',()=>{
    const {p,a,b,s,call,tick}=fixture(({doc})=>noManager(doc));
    tick();
    const m=call(point,'get_interactionManager',p),registered=(...args)=>call(managerType,'IsRegistered',m,...args);
    assert.ok(m);
    assert.equal(m,call(target,'get_interactionManager',a));
    assert.equal(s.nodes.filter(n=>n.manager).length,1);
    const result=[false];
    call(managerType,'GetRegisteredInteractables',m,result);
    assert.deepEqual(result.map(c=>c.$node.id),[5,6]);
    assert.equal(registered(p),1);assert.equal(registered(a),1);
    const out={};
    const resolve=()=>call(managerType,'TryGetInteractableForCollider',m,a.colliders[0],
        s.ref(out,'found',null),s.ref(out,'vol',null));
    assert.equal(resolve(),1);assert.equal(out.found,a);assert.equal(out.vol,null);
    assert.equal(p.selected,a);
    const events=[];
    s.listen(call(target,'get_selectExited',a),'AddListener',[{$nativeDelegate:e=>events.push([e.manager===m,e.isCanceled])}]);
    call('Behaviour','set_enabled',m,false);
    assert.equal(registered(p),0);assert.equal(p.selected,null);assert.deepEqual(events,[[true,1]]);
    tick();assert.equal(p.selected,null);
    call('Behaviour','set_enabled',m,true);tick();
    assert.equal(registered(p),1);assert.equal(p.selected,a);
    s.enable(a.$node,false);
    assert.equal(registered(a),0);assert.equal(registered(b),1);
    assert.equal(resolve(),0);assert.equal(out.found,null);
});

test('Explicit managers isolate neighboring sockets and transfers release the previous owner immediately',()=>{
    const {p,a,b,s,call,tick}=fixture(({p,a,b,doc})=>{
        noManager(doc);
        doc.nodes.push({id:10,name:'A',manager:true},{id:11,name:'B',manager:true});
        p.interactor.manager=10;a.interactable.manager=11;b.interactable.manager=10;
    });
    const one=s.map[10].manager,two=s.map[11].manager;
    tick();
    assert.equal(call(point,'get_interactionManager',p),one);
    assert.equal(call(managerType,'IsRegistered',two,a),1);
    assert.equal(call(managerType,'IsRegistered',one,a),0);
    assert.equal(p.selected,b);
    call(target,'set_interactionManager',b,two);
    assert.equal(p.selected,null);
    tick();assert.equal(p.selected,null);
    // B snapped to this socket while selected. Restore its original separation.
    s.move(b.$node,xyz(.2,0,.3));
    call(point,'set_interactionManager',p,two);
    tick();assert.equal(p.selected,a);
    s.enable(s.map[11],false);assert.equal(p.selected,null);
    s.enable(s.map[11],true);tick();assert.equal(p.selected,a);
});

test('Manual creation and registration keep pending starting selections until an eligible manager is assigned',()=>{
    const {p,a,s,call,tick}=fixture(({p,doc,a})=>{
        noManager(doc);
        doc.xr.registration={create:false,manual:true};
        p.interactor.startingSelection={$id:5,kind:a.interactable.type};
        p.interactor.radius=.01;
    });
    tick();
    assert.equal(call(target,'get_interactionManager',a),null);
    assert.equal(s.nodes.filter(n=>n.manager).length,0);
    const m=s.makeNode({name:'Player',manager:true}).manager;
    tick();assert.equal(p.selected,null);
    call(point,'set_interactionManager',p,m);tick();assert.equal(p.selected,null);
    call(target,'set_interactionManager',a,m);tick();assert.equal(p.selected,a);
    call(point,'set_interactionManager',p,null);tick();assert.equal(p.selected,null);
    assert.equal(call(managerType,'IsRegistered',m,p),0);
});

const reticle=ns+'Interactors.Visuals.XRInteractorReticleVisual';
function sight(mode=2){
    const f=fixture(({doc,p,a})=>{
        doc.xr.rig=true;
        doc.nodes.push({id:11,name:'Ring',prefab:true},{id:12,name:'Point',prefab:true});
        a.p=[0,0,1];
        Object.assign(p.interactor,{type:ns+'Interactors.'+(mode===2?'XRRayInteractor':'XRDirectInteractor'),
            mode,rayAttach:mode===2,distance:3,mask:-1,forceGrab:false});
        p.reticleVisual={type:reticle,reticlePrefab:{$id:11,kind:'GameObject'},undoDistanceScaling:true,
            prefabScalingFactor:.2,alignPrefabWithSurfaceNormal:true,endpointSmoothingTime:0,
            drawOnNoHit:false,drawWhileSelecting:false,raycastMask:-1,maxRaycastDistance:5};
    },false);
    const c=f.p.$node.reticleVisual;
    return {...f,c,get:key=>f.call(reticle,'get_'+key,c),set:(key,v)=>f.call(reticle,'set_'+key,c,v),
        step:(held=false,x=0)=>{
            f.s.spatial.update(hand(2,x,mode===2?-.3:0,.2,held,{ray:[x,0,0,0,0,1]}));f.tick();
        }};
}
test('A reticle follows the actual ray hit, respects draw policies and cleans up only its own clone',()=>{
    const {s,p,c,get,set,step,call,tick}=sight();
    step();step();
    const n=c.instance.$node;
    assert.equal(get('reticleActive'),1);assert.ok(n.active);
    assert.ok(n!==s.map[11]);assert.ok(s.map[11].prefab);
    assert.equal(p.hovered?.$node.id,5);
    eq(n.p.z,p.currentHit.point.z);eq(n.s.x,p.currentHit.point.z*.2);
    assert.ok(Math.abs(n.q.x)>.7);
    step(true);assert.ok(p.selected);assert.equal(get('reticleActive'),0);
    set('drawWhileSelecting',1);step(true);assert.equal(get('reticleActive'),1);
    step();step(false,1);assert.equal(get('reticleActive'),0);
    set('drawOnNoHit',1);step(false,1);assert.equal(get('reticleActive'),1);
    step(false,1);eq(n.p.x,1);eq(n.p.z,3);
    set('undoDistanceScaling',0);set('prefabScalingFactor',.25);step(false,1);
    eq(n.s.x,.25);
    set('reticlePrefab',s.map[12].components.GameObject);step();
    assert.ok(n.dead);assert.ok(c.instance.$node.active);assert.equal(c.instance.$node.name,'Point(Clone)');
    const repl=c.instance.$node;
    s.spatial.update({slot:2,cancel:true});tick();assert.ok(!repl.active);
    step();call('Behaviour','set_enabled',c,false);assert.ok(!repl.active);
    set('reticleActive',1);assert.ok(repl.active);set('reticleActive',0);
    call('Behaviour','set_enabled',c,true);step();assert.ok(repl.active);
    set('reticlePrefab',null);tick();assert.ok(repl.dead);assert.equal(get('reticleActive'),0);
    assert.ok(!s.map[11].dead&&!s.map[12].dead);
});

test('Non-ray reticles query the attach transform and honor distance, masks and tracking loss',()=>{
    const {s,c,get,set,step,tick}=sight(1);
    step();
    assert.ok(c.instance);assert.equal(get('reticleActive'),1);
    set('maxRaycastDistance',.2);step();assert.equal(get('reticleActive'),0);
    set('maxRaycastDistance',5);set('raycastMask',0);step();assert.equal(get('reticleActive'),0);
    set('raycastMask',-1);step();assert.equal(get('reticleActive'),1);
    const n=c.instance.$node;
    s.destroyObject(c,true);tick();assert.ok(n.dead);assert.equal(s.map[7].reticleVisual,null);
});

test('XRI exposes stable, live List views on both sides through transfer and cancellation',()=>{
    const {p,a,b,s,call,tick}=fixture(({p,b})=>{
        p.interactor.monitorContacts=true;
        p.shapes=[{kind:'BoxCollider',size:[1,1,1],center:[0,0,0],enabled:true,trigger:true}];
        b.s=[.5,.5,.5];b.interactable.distanceMode=2;
    });
    const read=()=>[
        call(point,'get_interactablesHovered',p),call(select,'get_interactablesSelected',p),
        call(target,'get_interactorsHovering',a),call(target,'get_interactorsHovering',b),
        call(receiver,'get_interactorsSelecting',a),call(receiver,'get_interactorsSelecting',b)
    ];
    const views=read();
    const counts=()=>read().map((row,i)=>{
        assert.ok(row===views[i],'same list for slot '+i);
        assert.equal(s.collections.isList(row),true);
        return row.length;
    });
    assert.deepEqual(counts(),[0,0,0,0,0,0]);
    tick();
    assert.deepEqual(counts(),[2,1,1,1,0,1]);
    assert.ok(views[1][0]===b&&views[5][0]===p);
    const cursor=s.collections.call('System.Collections.Generic.List`1','GetEnumerator',views[0],[]);
    const more=()=>s.collections.call('System.Collections.Generic.List`1+Enumerator','MoveNext',cursor,[]);
    assert.equal(more(),1);
    const manager=call(point,'get_interactionManager',p);
    call(managerType,'SelectExit',manager,p,b);
    assert.deepEqual(counts(),[2,0,1,1,0,0]);
    assert.equal(more(),1);
    call(managerType,'SelectEnter',manager,p,a);
    assert.deepEqual(counts(),[2,1,1,1,1,0]);
    call('Behaviour','set_enabled',p,0);
    assert.deepEqual(counts(),[0,0,0,0,0,0]);
    assert.throws(more,/modified during enumeration/);
});

test('Single-target interactors keep the original selection and hover lists across manager events',()=>{
    const {p,a,b,s,call}=fixture(()=>{},false);
    const manager=call(point,'get_interactionManager',p);
    const hovered=call(point,'get_interactablesHovered',p),selected=call(point,'get_interactablesSelected',p);
    const owners=call(target,'get_interactorsSelecting',a),visitors=call(target,'get_interactorsHovering',a);
    const rows=[hovered,selected,owners,visitors];
    const record=()=>rows.map(list=>list.length);
    const events=[];
    for(const ev of ['hoverEntered','selectEntered','selectExited','hoverExited']){
        s.listen(call(target,'get_'+ev,a),'AddListener',[{$nativeDelegate:()=>events.push([ev,...record()])}]);
    }
    call(managerType,'HoverEnter',manager,p,a);
    call(managerType,'SelectEnter',manager,p,a);
    assert.deepEqual(record(),[1,1,1,1]);
    call(managerType,'SelectExit',manager,p,a);
    call(managerType,'HoverExit',manager,p,a);
    assert.deepEqual(record(),[0,0,0,0]);
    assert.deepEqual(events,[['hoverEntered',1,0,0,1],['selectEntered',1,1,1,1],
        ['selectExited',1,0,0,1],['hoverExited',0,0,0,0]]);
    call(managerType,'HoverEnter',manager,p,b);
    assert.equal(hovered.length,1);assert.ok(hovered[0]===b);
    assert.equal(visitors.length,0);
});
