// Test-side values only. The packaged runtime reads the Unity project's defaults.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const source=resolve(process.env.POLYSPECS_CORE2D_DRIVER||'.work/physics-core/host/core2d_driver.node');
assert(fs.existsSync(source),'Build with build-core2d.py --targets host --node-include <headers>');
const driver=require(source);
const folder='Playground/Packages/com.polyspecs.bridge/Runtime~/';
const bundle=['math','values','int64','core2dPackets','core2d'].map(f=>fs.readFileSync(folder+f+'.js','utf8')).join('\n');
const {polyMath,polyValues,polyInt64,polyCore2D}=new Function(bundle+'\nreturn {polyMath,polyValues,polyInt64,polyCore2D}')();
const M=polyMath(null,67),{v2}=M;
const matrixLib=polyValues(M,{get:x=>x});
const struct=(k,v)=>({$struct:true,$type:'Unity.U2D.Physics.'+k,...v});
const q=a=>struct('PhysicsRotate',{direction:v2(Math.cos(a),Math.sin(a))});
const t=(x,y,a=0)=>struct('PhysicsTransform',{rotation:q(a),position:v2(x,y)});
const list=a=>({values:a,first:0,length:a.length});
const close=(a,b,limit=1e-5)=>assert(Math.abs(a-b)<=limit,a+' != '+b);
const d=struct('PhysicsWorldDefinition',{
    m_Gravity:v2(0,-10),m_SleepingAllowed:true,m_ContinuousAllowed:true,
    m_BounceThreshold:1,m_BounceIterations:1,m_BouncePropagation:false,m_ContactHitEventThreshold:.5,
    m_ContactFrequency:30,m_ContactDamping:10,m_ContactSpeed:3,m_MaximumLinearSpeed:400,m_ContactRecycleDistance:.02,
    m_SimulationSubSteps:4,m_SimulationType:2
});
const bodyDef=(x,y,type=0)=>struct('PhysicsBodyDefinition',{
    m_Position:v2(x,y),m_Rotation:q(0),m_LinearVelocity:v2(),m_AngularVelocity:0,m_LinearDamping:0,m_AngularDamping:0,
    m_GravityScale:1,m_SleepThreshold:.05,m_CollisionThreshold:.5,m_BodyConstraints:0,m_Awake:true,m_Enabled:true,
    m_SleepingAllowed:true,m_BodyType:type,m_MassOverride:0,m_MassConfiguration:struct('PhysicsBody+MassConfiguration',{
        m_Mass:1,m_Center:v2(),m_RotationalInertia:1})
});
const mask=n=>struct('PhysicsMask',{bitMask:n});
const shapeDef=()=>struct('PhysicsShapeDefinition',{
    m_StartMassUpdate:true,m_TriggerEvents:true,m_ContactEvents:true,m_HitEvents:true,m_Density:1,m_IsTrigger:false,
    contactFilter:struct('PhysicsShape+ContactFilter',{m_Categories:mask(1),m_Contacts:mask(-1),m_GroupIndex:0}),
    surfaceMaterial:struct('PhysicsShape+SurfaceMaterial',{m_Friction:.4,m_Bounciness:0,m_RollingResistance:0,m_TangentSpeed:0,
        m_FrictionMixing:1,m_BouncinessMixing:4,m_FrictionPriority:65535,m_BouncinessPriority:0,m_CustomColor:{r:0,g:0,b:0}})
});
const lines=[],calls=[],listeners=['TransformParentHierarchyChangedCallback','TransformChangedCallback','InvokePreSimulate','InvokePostSimulate','SendBodyUpdateCallback','SendContactBeginCallback','SendContactEndCallback',
    'ToPosition3D','ToRotationFast3D','ToRotationSlow3D','InvokeWorldTransformPlaneChangeEvent'];
const respond=(id,args)=>{
    const name=listeners[id];
    calls.push([name,...args]);
    if(name==='ToPosition3D')return {...args[1],x:args[0].x,y:args[0].y};
    if(name==='ToRotationFast3D'||name==='ToRotationSlow3D')return {z:Math.sin(args[0]/2),w:Math.cos(args[0]/2)};
    if(name==='InvokePreSimulate'&&calls.length===1)assert.equal(api.PhysicsWorld_Simulate(list([args[0]]),args[1]),1);
};
const count=name=>calls.filter(x=>x[0]===name).length;
const target={label:'example'},cb={label:'body'},transform={$node:{id:5,p:{x:9,y:8,z:11},q:{w:1}}};
const hostExtra={map:{92:{}},entityId:t=>t.$node.id,gizmos:{debug(...args){lines.push(args)}},write:(r,v)=>r.value=v,values:matrixLib,
    ref:(a,i)=>a[i],put:(a,i,x)=>{a[i]=x},run:respond,unityWorld:node=>node,writePose:(node,p,q)=>{node.p=p;node.q=q},
    transformJobs:{array(name,access,args){assert.equal(name,'Add');access.push(...args)}}
};
function host(extra={}){
    const config={PhysicsShape_GetDefaultDefinition:[shapeDef()],$hooks:Object.fromEntries(listeners.map((x,i)=>[x,i])),PhysicsWorld_GetDefaultDefinition:[d],PhysicsGlobal_GetDisableSimulation:false,
        PhysicsGlobal_GetTransformChangeMode:1,PhysicsGlobal_GetContactFilterMode:0,PhysicsGlobal_GetContactFilterGroupMode:0,PhysicsWorld_GetLinearSlop:.005};
    const S={...hostExtra,adapter:driver,doc:{physicsCore2D:config},decode:x=>M.copy(x),get:x=>x,step(){},zero:s=>({$type:s,$struct:true}),
        time:{time:1},i64:polyInt64(),exception:(m,t)=>Error(t+' '+m)};
    return polyCore2D(M,Object.assign(S,extra));
}
const api=host(),other=host();
const w=api.PhysicsWorld_Create(d);
assert.equal(other.PhysicsWorld_IsValid(w),false);
assert.equal(api.PhysicsWorld_GetWorldCount(),2);
assert.equal(api.PhysicsWorld_GetSimulationSubSteps(w),4);
const floor=api.PhysicsBody_Create(w,bodyDef(0,-.5,2));
const ball=api.PhysicsBody_Create(w,bodyDef(0,4));
assert.equal(api.PhysicsBody_GetBodyType(ball),0);
assert.equal(api.PhysicsBody_GetBodyType(floor),2);
assert(!other.PhysicsBody_IsValid(ball));
assert.throws(()=>other.PhysicsBody_GetPosition(ball),/destroyed/);
const box=api.PolygonGeometry_CreateBox(v2(14,1),0,t(0,0),false);
assert(api.PolygonGeometry_IsValid(box));
{
    const points=[v2(0,0),v2(1,0),v2(2,0),v2(1,1),v2(0,1)];
    for(const n of [0,1,2,3,4,5])for(const radius of [.1,-1]){
        const g=api.PolygonGeometry_Create_WithPhysicsTransform(list(points.slice(0,n)),radius,t(4,5));
        const h=api.PolygonGeometry_Validate({...g,m_Radius:radius,m_Count:n,
            vertices:Object.fromEntries(points.map((p,i)=>["m_Vertex"+i,p]))});
        for(const v of [g,h]){
            assert.equal(v.m_Count,n<4?0:n-1);
            close(v.m_Radius,n<4?0:v===g?radius:Math.max(0,radius));
            close(v.m_Centroid.x,n<4?0:(v===g?4:0)+(n===4?1:7/9));
            close(v.m_Centroid.y,n<4?0:(v===g?5:0)+(n===4?1/3:4/9));
        }
    }
}
const base=api.PhysicsShape_CreatePolygonShape(floor,box,shapeDef());
const circle=struct('CircleGeometry',{m_Center:v2(),m_Radius:.5});
const f=api.PhysicsShape_CreateCircleShape(ball,circle,shapeDef());
assert(api.PhysicsGlobal_IsRenderingAllowed());
api.PhysicsWorld_SetDrawDepth(w,4);
api.PhysicsBody_SetDrawDepth(floor,2);
api.PhysicsShape_Draw(base);
assert.equal(lines.length,4);assert(lines.every(l=>l[0].z===2&&l[1].z===2&&l[4]===true));
api.PhysicsShape_SetDrawTarget(base,1);
api.PhysicsBody_Draw(floor);assert.equal(lines.length,6); // the two body axes
api.PhysicsShape_SetDrawTarget(base,2);
api.PhysicsBody_Draw(floor);assert.equal(lines.length,12); // axes and four edges
api.PhysicsShape_Draw(f);assert(lines.length>15);
const observed={$node:{id:15,p:{x:0,y:0,z:1},q:{x:0,y:0,z:0,w:1},s:{x:1,y:1,z:1}}};
const move=observed.$node;
api.PhysicsCore2D_RegisterTransformWatcher(observed);
api.PhysicsCore2D_RegisterTransformWatcher(observed);
move.p.y=10;
api.$frame();api.$frame();
assert.equal(count('TransformChangedCallback'),1);
assert.deepEqual(calls.at(-1)[1].m_Buffer.values.map(x=>[x.m_TransformId,x.m_ChangeReason]),[[15,9]]);
move.parent=92;move.s.x=2;
assert.equal(api.PhysicsGlobal_CheckTransformChanges(),1);
assert.equal(count('TransformParentHierarchyChangedCallback'),1);
assert.equal(calls.at(-1)[1].m_Buffer.values[0].m_ChangeReason,128+4+32);
api.PhysicsCore2D_UnregisterTransformWatcher(observed);
move.q.w=0;move.q.z=1;
assert.equal(api.PhysicsGlobal_CheckTransformChanges(),0);
api.PhysicsCore2D_RegisterTransformWatcher(observed);move.dead=true;
move.p.x=1;assert.equal(api.PhysicsGlobal_CheckTransformChanges(),0);
calls.length=0;lines.length=0;
assert.equal(api.PhysicsShape_GetShapeType(f),0);
assert.equal(api.PhysicsShape_GetShapeType(base),3);
assert.equal(api.PhysicsShape_GetFrictionPriority(base),65535);
assert.equal(api.PhysicsBody_GetShapeCount(ball),1);
close(api.PhysicsShape_GetPerimeter(base),30);
close(api.PhysicsShape_GetPerimeter(f),Math.PI);
close(api.PhysicsBody_GetMass(ball),Math.PI*.25);
close(api.CircleGeometry_CalculateMassConfiguration(circle,4).m_Mass,Math.PI);
assert(api.CircleGeometry_OverlapPoint(circle,v2(.2,.1)));
close(api.CircleGeometry_CalculateAABB(circle,t(0,1)).m_UpperBound.y,1.5);
close(api.CircleGeometry_ClosestPoint(circle,v2(3,0)).x,.5);
const ray={m_Origin:v2(0,6),m_Translation:v2(0,-8),m_MaxFraction:1};
const hit=api.PhysicsShape_CastRay(f,ray);
assert(hit.m_IsValid);
close(hit.m_Fraction,.1875);
close(hit.m_Point.y,4.5);
const filter={m_Categories:mask(-1),m_HitCategories:mask(-1),m_IgnoreFilter:0};
const values=x=>x.m_Buffer.values;

// Bound indexes, detached trees, queries and lifetime isolation on reused slots.
{
    const sameValue=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
    const empty=struct("PhysicsWorld",{m_Index1:0,m_Generation:0});
    const bound=api.PhysicsSpace_CreateWithWorld(w),tree=api.PhysicsSpace_Create();
    sameValue(api.PhysicsSpace_GetSourceWorld(bound),w);
    sameValue(api.PhysicsSpace_GetSourceWorld(tree),empty);
    assert(api.Space_IsValid(bound)&&api.Space_IsValid(tree));
    assert.equal(values(api.PhysicsSpace_GetSpaces(2)).length,2);
    const bounds=(x,y)=>struct("PhysicsAABB",{m_LowerBound:v2(x,y),m_UpperBound:v2(x+1,y+1)});
    const hi=mask(polyInt64().make(0,1<<29)),lo=mask(2),both=mask(polyInt64().make(2,1<<29));
    const one=api.PhysicsSpace_CreateProxy(tree,empty,bounds(0,3),lo,f.m_PhysicsHandle);
    const two=api.PhysicsSpace_CreateProxy(tree,empty,bounds(0,1),hi,base.m_PhysicsHandle);
    assert.throws(()=>api.PhysicsSpace_GetProxyAABB(bound,one),/Invalid proxy/);
    assert.equal(api.PhysicsSpace_GetProxyCount(tree),2);
    const all=r=>values(r).map(item=>item.m_ProxyHandle.m_Index1).sort((a,b)=>a-b);
    sameValue(all(api.PhysicsSpace_CastRay(tree,ray,hi,2)),[two.m_Index1]);
    sameValue(all(api.PhysicsSpace_CastRay(tree,ray,both,2)),[one.m_Index1,two.m_Index1]);
    sameValue(all(api.PhysicsSpace_OverlapAABB(tree,bounds(0,.2),lo,2)),[]);
    const castShape={m_ShapeProxy:{m_Count:1,m_Radius:.1,m_Vertices:{m_Vertex0:v2()}},m_Translation:v2(0,4),m_MaxFraction:.5};
    sameValue(all(api.PhysicsSpace_CastShape(tree,castShape,both,2)),[two.m_Index1]);
    sameValue(api.PhysicsSpace_GetRootAABB(tree).m_UpperBound,v2(1,4));
    const batch=list([two,one]);
    assert.equal(api.PhysicsSpace_SetBatchProxyAABB(tree,batch,list([bounds(1,0),bounds(2,3)]),true),0);
    assert.equal(api.PhysicsSpace_SetBatchProxyCategories(tree,batch,list([lo,hi])),0);
    sameValue(values(api.PhysicsSpace_GetBatchProxyCategories(tree,batch,2)),[lo,hi]);
    sameValue(values(api.PhysicsSpace_GetBatchProxyAABB(tree,batch,2)),[bounds(1,0),bounds(2,3)]);
    sameValue(values(api.PhysicsSpace_GetBatchProxyUserHandle(tree,batch,2)),[base.m_PhysicsHandle,f.m_PhysicsHandle]);
    sameValue(all(api.PhysicsSpace_CastRay(tree,ray,both,2)),[]);
    assert(api.PhysicsSpace_DestroyProxy(tree,one));
    const replacement=api.PhysicsSpace_CreateProxy(tree,empty,bounds(2,3),lo,f.m_PhysicsHandle);
    assert(!api.PhysicsSpace_DestroyProxy(tree,one));
    assert.equal(api.PhysicsSpace_SetBatchProxyAABB(tree,batch,list([bounds(0,0)]),true),2);
    assert.equal(api.PhysicsSpace_SetBatchProxyCategories(tree,batch,list([hi,hi])),1);
    assert.equal(values(api.PhysicsSpace_GetBatchProxyUserHandle(tree,batch,2)).length,0);
    assert(api.PhysicsSpace_DestroyProxy(tree,replacement));
    assert(!api.PhysicsSpace_DestroyProxy(bound,two));
    assert(api.PhysicsSpace_ClearProxies(tree));
    assert.equal(api.PhysicsSpace_Clone(tree,w,filter,bounds(-.5,3),true,true),1);
    assert.equal(api.PhysicsSpace_Clone(tree,w,filter,null,false,false),2);
    assert.equal(api.PhysicsSpace_GetProxyCount(tree),3);
    assert.equal(api.PhysicsSpace_Clone(bound,w,filter,null,false,true),2);
    assert.equal(api.PhysicsSpace_SyncShapes(bound,w),2);
    api.PhysicsSpace_ClearProxies(bound);
    const p=values(api.PhysicsSpace_CreateBatchProxyShapes(bound,w,list([base.m_PhysicsHandle,f.m_PhysicsHandle]),2));
    assert.equal(p.length,2);
    assert.equal(api.PhysicsSpace_SyncShapesProxies(bound,w,list(p)),2);
    assert.equal(api.PhysicsSpace_SyncShapesProxies(bound,w,list([p[1],two])),1);
    assert(api.PhysicsSpace_Destroy(bound));
    assert(!api.Space_IsValid(bound));
    const next=api.PhysicsSpace_Create();
    assert(api.Space_IsValid(next)&&!api.Space_IsValid(bound));
    api.PhysicsSpace_CreateProxy(next,empty,bounds(0,1),lo,base.m_PhysicsHandle);
    assert(!api.PhysicsSpace_DestroyProxy(next,p[0]));
    api.PhysicsSpace_DestroyAll();
    assert(!api.Space_IsValid(tree)&&!api.Space_IsValid(next));
}

let hits=values(api.PhysicsWorld_CastRay(w,ray,filter,2,2));
assert.equal(hits.length,2);
close(hits[0].m_Fraction,.1875);
assert.deepEqual(hits[0].m_Shape,f);
assert.deepEqual(hits[1].m_Shape,base);
close(values(api.PhysicsWorld_CastRay(w,{...ray,m_MaxFraction:.5},filter,0,2))[0].m_Fraction,.1875);
assert.equal(values(api.PhysicsWorld_CastRay(w,ray,{...filter,m_IgnoreFilter:1|4},2,2)).length,0);
assert.equal(api.PhysicsWorld_TestOverlapPoint(w,list([v2(0,4)]),filter),true);
assert.equal(api.PhysicsWorld_TestOverlapPoint(w,list([v2(1,3)]),filter),false);
assert.equal(api.PhysicsWorld_TestOverlapCircleGeometry(w,list([circle]),v2(0,4),filter),true);
assert.equal(api.PhysicsWorld_TestOverlapCircleGeometry(w,list([circle]),v2(0,1),filter),false);
assert.equal(api.PhysicsWorld_TestOverlapPolygonGeometry(w,list([box]),v2(0,4),filter),true);
assert.deepEqual(values(api.PhysicsWorld_OverlapPoint(w,list([v2(0,4),v2(0,4)]),filter,2)).map(x=>x.m_Shape),[f]);
assert.deepEqual(values(api.PhysicsBody_GetShapes(ball,2)),[f]);
assert.equal(values(api.PhysicsWorld_GetBodies(w,2)).length,2);
api.PhysicsShape_SetContactFilter(f,{m_Categories:mask(1),m_Contacts:mask(-1),m_GroupIndex:0});
let beginHits=0,impacts=0,moves=0;
const common={m_BodyA:floor,m_BodyB:ball,m_LocalAnchorA:t(0,1),m_LocalAnchorB:t(0,0),
    m_ForceThreshold:1e10,m_TorqueThreshold:1e10,m_TuningFrequency:60,m_TuningDamping:2,m_CollideConnected:true,
    m_EnableSpring:true,m_SpringFrequency:5,m_SpringDamping:.4,m_EnableMotor:false,m_MotorSpeed:1,m_MaxMotorTorque:2,
    m_MaxMotorForce:20,m_EnableLimit:true,m_LowerTranslationLimit:-1,m_UpperTranslationLimit:2};
const types={
    Distance:{m_Distance:2,m_SpringLowerForce:-50,m_SpringUpperForce:60,m_MinDistanceLimit:1,m_MaxDistanceLimit:4},
    Ignore:{},
    Relative:{m_LinearVelocity:v2(1,2),m_AngularVelocity:20,m_MaxForce:3,m_MaxTorque:4,m_SpringMaxForce:5,m_SpringMaxTorque:6,
        m_SpringLinearFrequency:4,m_SpringAngularFrequency:6,m_SpringLinearDamping:.5,m_SpringAngularDamping:.75},
    Slider:{m_SpringTargetTranslation:1},
    Hinge:{m_LowerAngleLimit:-30,m_UpperAngleLimit:20,m_SpringTargetAngle:10},
    Fixed:{m_LinearFrequency:2,m_LinearDamping:.5,m_AngularFrequency:3,m_AngularDamping:.7},
    Wheel:{}
};
for(const [i,name] of Object.keys(types).entries()){
    const d=struct('Physics'+name+'JointDefinition',{...common,...types[name]});
    const prefix=name==='Ignore'?'IgnorePhysicsJoint_':name+'Joint_';
    const handle=api[prefix+'Create'](w,d),id=handle.m_JointHandle;
    assert.equal(api.PhysicsJoint_GetJointType(id),i);
    assert.equal(api.PhysicsBody_GetJointCount(ball),1);
    assert.equal(JSON.stringify(api.PhysicsJoint_GetBodyB(id)),JSON.stringify(ball));
    assert.deepEqual(values(api.PhysicsBody_GetJoints(ball,2)),[id]);
    assert.equal(api.PhysicsJoint_GetCurrentConstraintForce(id).x,0);
    assert(api[prefix+'ReadDefinition'](handle));
    const assigned=api[prefix+'ReadDefinition'](handle);
    if(name!=='Ignore')assigned.m_TuningFrequency=43;
    if(name==='Distance')assigned.m_Distance=1.75;
    if(name==='Hinge')assigned.m_EnableUnpinned=true;
    const oldA=assigned.m_BodyA,oldB=assigned.m_BodyB;
    assigned.m_BodyA=oldB;assigned.m_BodyB=oldA;
    api[prefix+'WriteDefinition'](handle,assigned);
    const edited=api[prefix+'ReadDefinition'](handle);
    assert.deepEqual(edited.m_BodyA,oldA);
    assert.deepEqual(edited.m_BodyB,oldB);
    if(name!=='Ignore')close(api.PhysicsJoint_GetTuningFrequency(id),43);
    if(name==='Distance')close(api.DistanceJoint_GetDistance(handle),1.75);
    if(name==='Hinge'){
        assert(api.HingeJoint_GetEnableUnpinned(handle));
        const pinned=api.HingeJoint_ReadDefinition(handle);
        assert(pinned.m_EnableUnpinned);
        pinned.m_EnableUnpinned=false;
        api.HingeJoint_WriteDefinition(handle,pinned);
        assert(!api.HingeJoint_GetEnableUnpinned(handle));
        api.HingeJoint_SetLowerLimit(handle,-60);close(api.HingeJoint_GetUpperLimit(handle),20);
        close(api.HingeJoint_GetLowerLimit(handle),-60);
        api.HingeJoint_SetMotorSpeed(handle,60);close(api.HingeJoint_GetMotorSpeed(handle),60);
    }
    if(name==='Relative'){
        api.RelativeJoint_SetLinearVelocity(handle,v2(1,-2));
        close(api.RelativeJoint_GetLinearVelocity(handle).y,-2);
    }
    if(name==='Distance'){
        api.DistanceJoint_SetDistance(handle,1.5);close(api.DistanceJoint_GetDistance(handle),1.5);
        api.DistanceJoint_SetSpringUpperForce(handle,9);close(api.DistanceJoint_GetSpringLowerForce(handle),-50);
    }
    if(i!==1){
        api.PhysicsJoint_SetForceThreshold(id,50);close(api.PhysicsJoint_GetForceThreshold(id),50);
        api.PhysicsJoint_SetTuningFrequency(id,45);close(api.PhysicsJoint_GetTuningFrequency(id),45);
        api.PhysicsJoint_SetLocalAnchorA(id,t(2,1));close(api.PhysicsJoint_GetLocalAnchorA(id).position.x,2);
    }
    assert.equal(api.PhysicsJoint_Destroy(id,0),true);
    assert.equal(api.PhysicsJoint_IsValid(id),false);
    assert.equal(api.PhysicsBody_GetJointCount(ball),0);
}
api.PhysicsBody_ApplyForce(ball,v2(1,0),v2(0,6),true);
close(api.PhysicsBody_GetTotalForce(ball).x,1);
close(api.PhysicsBody_GetTotalTorque(ball),-2);
api.PhysicsBody_ClearForces(ball);
close(api.PhysicsBody_GetTotalForce(ball).x,0);
api.PhysicsBody_SetAngularVelocity(ball,90);
close(api.PhysicsBody_GetAngularVelocity(ball),90);
api.PhysicsBody_SetAngularVelocity(ball,0);
api.PhysicsBody_SetFastRotationAllowed(ball,true);
api.PhysicsWorld_SetTransformWriteMode(w,1);
api.PhysicsWorld_SetTransformPlane(w,0);
assert.equal(count('InvokeWorldTransformPlaneChangeEvent'),1);
calls.length=0;
api.PhysicsBody_SetTransformObject(ball,transform);
api.PhysicsBody_SetTransformWriteMode(ball,0);
assert.equal(api.PhysicsBody_GetTransformObject(ball),transform);
const holder=[],map=list([8,9,10]);
const batch=(...ids)=>list(ids.map(m_PhysicsBody=>({m_PhysicsBody})));
assert.equal(api.PhysicsBody_GetBatchTransformObjects(batch(ball,ball),map,holder),-1);
assert.equal(api.PhysicsBody_GetBatchTransformObjects(batch(floor,ball),map,holder),-1);
assert.equal(holder.length,0);
assert.equal(api.PhysicsBody_GetBatchTransformObjects(batch({},ball),map,holder),1);
assert.equal(holder[0],transform);assert.deepEqual(map.values,[1,9,10]);
api.PhysicsBody_SetCallbackTarget(ball,cb,1001);
api.PhysicsWorld_SetAutoBodyUpdateCallbacks(w,true);
assert.equal(api.PhysicsShape_SetCallbackTargetSpan(list([base,f]),target,1002),0);
assert.equal(api.PhysicsWorld_GetCallbackTargetCount(w),2);
assert.equal(api.PhysicsShape_GetCallbackTarget(f),target);
api.PhysicsShape_SetCallbackTarget(base,null,0);
assert.equal(api.PhysicsShape_GetCallbackTarget(base),null);
for(let i=0;i<150;i++){
    assert.equal(api.PhysicsWorld_Simulate(list([w]),1/60),0);
    assert.equal(calls.at(-1)[0],'InvokePostSimulate');
    if(values(api.PhysicsWorld_GetContactBeginEvents(w)).length){
        assert.equal(count('SendContactBeginCallback'),0);
        const events=api.PhysicsWorld_GetContactCallbackTargets(w,2);
        assert.equal(events.beginCallbackTargets.m_Size,1);
        assert.equal(events.endCallbackTargets.m_Size,0);
        api.PhysicsWorld_SendContactCallbacks(w);
        assert.equal(count('SendContactBeginCallback'),1);
        assert.equal(calls.find(x=>x[0]==='SendContactBeginCallback')[1],target);
    }
    close(api.PhysicsBody_GetPosition(ball).y,transform.$node.p.y);
    close(transform.$node.p.z,11);
    beginHits+=values(api.PhysicsWorld_GetContactBeginEvents(w)).length;
    impacts+=values(api.PhysicsWorld_GetContactHitEvents(w)).length;
    moves+=values(api.PhysicsWorld_GetBodyUpdateEvents(w)).length;
}
assert.equal(calls[0][0],'InvokePreSimulate');assert.equal(count('InvokePreSimulate'),150);
assert.equal(count('InvokePostSimulate'),150);assert.equal(count('SendBodyUpdateCallback'),moves);
assert.equal(count('ToPosition3D'),moves);assert.equal(count('ToRotationFast3D'),moves);
assert.equal(beginHits,1);assert(impacts>=1);assert(moves>20);
const contact=values(api.PhysicsBody_GetContacts(ball,2))[0];
const segment={m_Point1:v2(-3,0),m_Point2:v2(3,0)};
const capsule={m_Center1:v2(-.5,0),m_Center2:v2(.5,0),m_Radius:.5};
const front={m_Segment:segment,m_Ghost1:v2(-4,0),m_Ghost2:v2(4,0)};
const cases={Circle:circle,Segment:segment,Capsule:capsule,Polygon:box,ChainSegment:front};
let comparisons=0;
for(const [i,a] of Object.entries(cases))for(const [j,b] of Object.entries(cases)){
    const collide=api['PhysicsQuery_'+i+'And'+j];
    if(!collide)continue;
    const ta=t(5,7),tb=t(5,i==='ChainSegment'?6.7:7.3);
    const m=collide(a,ta,b,tb);
    assert(m.m_PointCount>0&&m.m_PointCount<=2,i+'/'+j);
    const e=m.m_Points.m_ContactInfo0;
    assert(e.m_Separation<0);
    close(e.m_PointB.y-e.m_PointA.y,m.m_Normal.y*e.m_Separation);
    close(e.m_AnchorA.x+ta.position.x,e.m_AnchorB.x+tb.position.x);
    close(e.m_AnchorA.y+ta.position.y,e.m_AnchorB.y+tb.position.y);
    const far=collide(a,ta,b,t(-18,-18));
    assert.equal(far.m_PointCount,0);
    comparisons++;
}
assert.equal(comparisons,18);
const ab=api.PhysicsQuery_CircleAndSegment(circle,t(4,2.3),segment,t(4,2));
const ba=api.PhysicsQuery_SegmentAndCircle(segment,t(4,2),circle,t(4,2.3));
close(ab.m_Normal.y,-1);close(ba.m_Normal.y,1);
close(ab.m_Points.m_ContactInfo0.m_PointA.y,1.8);
close(ab.m_Points.m_ContactInfo0.m_PointB.y,2);
assert.equal(api.PhysicsQuery_ShapeAndShape(base,t(0,0),f,t(0,.92)).m_PointCount,1);
const lengths=api.PhysicsQuery_SegmentDistance(segment,t(-12,8,Math.PI/2),segment,t(-12,4));
close(lengths.m_SqrDistance,1);close(lengths.m_Closest1.y,5);close(lengths.m_Closest2.y,4);
const proxy={m_Count:1,m_Radius:.5,m_Vertices:{m_Vertex0:v2()}};
const xy={m_ShapeProxyA:proxy,m_ShapeProxyB:proxy,m_TransformA:t(3,7,Math.PI/2),m_TransformB:t(3,15),m_UseRadii:true};
const d0=api.PhysicsQuery_ShapeDistance(xy);
close(d0.m_Distance,7);close(d0.m_PointA.y,7.5);close(d0.m_PointB.y,14.5);close(d0.m_Normal.y,1);
close(api.PhysicsQuery_ShapeDistance({...xy,m_UseRadii:false}).m_Distance,8);
const casted=api.PhysicsQuery_CastShapes({...xy,m_TranslationB:v2(0,-14),m_MaxFraction:1,m_CanEncroach:false});
assert(casted.m_IsValid);close(casted.m_Point.x,3);close(casted.m_Point.y,7.5,.01);
close(casted.m_Fraction,.5,.002);close(casted.m_Normal.y,1);
const sweep=(start,end)=>({m_LocalCOM:v2(),m_PositionStart:v2(3,start),m_PositionEnd:v2(3,end),m_RotationStart:q(0),m_RotationEnd:q(0)});
const toi=api.PhysicsQuery_ShapeTimeOfImpact({...xy,m_MaxFraction:1,m_ShapeSweepA:sweep(7,7),m_ShapeSweepB:sweep(15,1)});
assert.equal(toi.m_ImpactState,3);
close(toi.m_Fraction,.5,.002);close(toi.m_Normal.y,1);
assert.equal(api.PhysicsQuery_ShapeTimeOfImpact({...xy,m_MaxFraction:.2,m_ShapeSweepA:sweep(7,7),m_ShapeSweepB:sweep(15,1)}).m_ImpactState,4);
const plane={normal:v2(0,-1),offset:3};assert(api.PhysicsPlane_IsValid(plane));
close(api.PhysicsPlane_GetSeparation(plane,v2(-2,-4)),1);
{
const cw=api.PhysicsWorld_Create({...d,m_Gravity:v2()});
const cbod=api.PhysicsBody_Create(cw,bodyDef(0,0,2));
const dyn=api.PhysicsBody_Create(cw,bodyDef(0,.3));
const fd=api.PhysicsShape_CreateCircleShape(dyn,circle,shapeDef());
const chainVertices=list([v2(3,0),v2(1,0),v2(-1,0),v2(-3,0)]);
const filterDef=shapeDef();
const chainDef={m_IsLoop:false,m_SurfaceMaterial:filterDef.surfaceMaterial,m_ContactFilter:filterDef.contactFilter,m_TriggerEvents:true};
{
    const ring={...chainDef,m_IsLoop:true};
    const loop=gap=>list([v2(7,0),v2(8,0),v2(9,1),v2(8,1),v2(7,gap)]);
    const id=api.PhysicsChain_Create(cbod,loop(0),ring);
    assert.equal(api.PhysicsChain_GetSegmentCount(id),5);
    const ids=values(api.PhysicsChain_GetSegments(id,2));
    const end=ids[4];
    assert.equal(api.PhysicsChain_GetSegmentIndex(id,end),4);
    for(const gap of [0,.002,1,0]){
        api.PhysicsChain_UpdateVertices(id,loop(gap),true);
        assert.deepEqual(values(api.PhysicsChain_GetSegments(id,2)),ids);
        const g=api.PhysicsShape_GetChainSegmentGeometry(end);
        close(g.m_Segment.m_Point1.y,gap);
        close(g.m_Segment.m_Point2.y,0);
        close(g.m_Ghost1.x,8);
        close(g.m_Ghost2.x,8);
        if(!gap)assert.throws(()=>api.PhysicsShape_CreateChainSegmentShape(cbod,g,shapeDef()));
    }
    api.PhysicsChain_Destroy(id,0);
    assert(!api.PhysicsChain_IsValid(id));
}
const chainId=api.PhysicsChain_Create(cbod,chainVertices,chainDef);
assert(api.PhysicsChain_IsValid(chainId));
assert.equal(api.PhysicsChain_GetSegmentCount(chainId),1);
const edge=values(api.PhysicsChain_GetSegments(chainId,2))[0];
assert.equal(api.PhysicsChain_GetSegmentIndex(chainId,edge),0);
assert(api.PhysicsShape_IsChainSegmentShape(edge));
assert.deepEqual(api.PhysicsShape_GetChain(edge),M.copy(chainId));
const geom=api.PhysicsShape_GetChainSegmentGeometry(edge);
assert(api.ChainSegmentGeometry_IsValid(geom));
close(geom.m_Ghost1.x,3);close(geom.m_Segment.m_Point1.x,1);close(geom.m_Segment.m_Point2.x,-1);close(geom.m_Ghost2.x,-3);
api.PhysicsWorld_Simulate(list([cw]),1/60);
assert.equal(values(api.PhysicsBody_GetContacts(dyn,2)).length,1);
api.PhysicsChain_SetFriction(chainId,.25);
close(api.PhysicsChain_GetFriction(chainId),.25);
close(api.PhysicsShape_GetSurfaceMaterial(edge).m_Friction,.25);
const answer={};
const fromAbove={m_Origin:v2(.25,2),m_Translation:v2(0,-4),m_MaxFraction:1};
const fromBelow={m_Origin:v2(.25,-2),m_Translation:v2(0,4),m_MaxFraction:1};
const hit=api.PhysicsChain_CastRay(chainId,fromAbove,answer);
assert(hit.m_IsValid);close(hit.m_Fraction,.5);
assert.deepEqual(answer.value,M.copy(edge));
assert(!api.PhysicsChain_CastRay(chainId,fromBelow,answer).m_IsValid);
assert.equal(answer.value.m_PhysicsHandle.m_Index1,0);
close(api.PhysicsChain_ClosestPoint(chainId,v2(3,1),answer).x,1);
assert.deepEqual(answer.value,M.copy(edge));
const raised=list(chainVertices.values.map(v=>v2(v.x,v.y+1)));
api.PhysicsChain_UpdateVertices(chainId,raised,false);
close(api.PhysicsChain_CastRay(chainId,fromAbove,answer).m_Fraction,.25);
assert(api.PhysicsChain_Destroy(chainId,0));
assert(!api.PhysicsShape_IsValid(edge));assert(!api.PhysicsChain_IsValid(chainId));
const loopPoints=list([v2(-1,-1),v2(1,-1),v2(1,1),v2(-1,1)]);
const loop=api.PhysicsChain_Create(cbod,loopPoints,{...chainDef,m_IsLoop:true});
assert.equal(api.PhysicsChain_GetSegmentCount(loop),4);
const loopData=api.ChainSegmentGeometry_CreateSegments(loopPoints,t(2,3),true,2);
assert.equal(loopData.m_Size,4);
close(values(loopData)[0].m_Ghost1.y,4);
api.ChainSegmentGeometry_UpdateSegments(list(values(loopData)),loopPoints,t(0,0),true);
close(values(loopData)[0].m_Ghost1.y,1);
assert(api.PhysicsBody_Destroy(cbod,0));assert(!api.PhysicsChain_IsValid(loop));
const batchOwner={id:343};
const src=api.$input({first:1,length:2,values:[{},circle,circle,{}]},false);
const bStatic=api.PhysicsBody_Create(cw,bodyDef(0,0,2));
const previousCount=api.PhysicsWorld_GetCounters(w).m_ShapeCount;
assert.throws(()=>api.PhysicsShape_CreateShapeBatch(bStatic,{...src,m_Size:32768},0,shapeDef(),batchOwner,2,2),/32768 live/);
assert.equal(api.PhysicsWorld_GetCounters(w).m_ShapeCount,previousCount);
const [fa,fb]=values(api.PhysicsShape_CreateShapeBatch(bStatic,src,0,shapeDef(),batchOwner,2,2));
assert(api.PhysicsShape_IsValid(fa));assert(api.PhysicsShape_IsValid(fb));assert.equal(api.PhysicsShape_GetOwner(fa),batchOwner);
api.$dispose(src);
assert.equal(src.m_Size,0);
api.PhysicsBody_SetPosition(dyn,v2(.2,0));
for(const fixture of [fa,fb])api.PhysicsShape_SetIsTrigger(fixture,true);
api.PhysicsWorld_Simulate(list([cw]),1/60);
assert.equal(values(api.PhysicsWorld_GetTriggerBeginEvents(cw)).length,2);
assert.deepEqual(values(api.PhysicsShape_GetTriggerVisitors(fa,2)),[fd]);
api.PhysicsShape_SetIsTrigger(fa,false);
api.PhysicsWorld_Simulate(list([cw]),1/60);
assert.equal(values(api.PhysicsWorld_GetTriggerEndEvents(cw)).length,1);
assert.equal(values(api.PhysicsBody_GetContacts(dyn,2)).length,1);
assert.deepEqual(values(api.PhysicsShape_GetTriggerVisitors(fb,2)),[fd]);
assert(api.PhysicsWorld_Destroy(cw,0));
const scale=matrixLib.call('Matrix4x4','Scale',null,[{x:-3,y:2,z:1}]);
const packetPoly=api.PolygonGeometry_Create_WithMatrix(loopPoints,.1,scale);
assert.equal(packetPoly.m_Count,4);
const larger=api.PolygonGeometry_Transform_WithMatrix(packetPoly,scale,true);
close(larger.m_Radius,.3);
const normal=api.PolygonGeometry_InverseTransform_WithMatrix(larger,scale,true);
close(normal.m_Radius,.1);assert.equal(normal.m_Count,4);
const flattened=matrixLib.call('Matrix4x4','Scale',null,[{x:3,y:0,z:1}]);
const selected={values:[packetPoly,packetPoly],first:1,length:1};
api.PolygonGeometry_TransformSpan_WithMatrix(selected,flattened,true);
assert.equal(selected.values[0].m_Count,4);assert.equal(selected.values[1].m_Count,0);
}
{
 const one=v2(1,1),compose=api.PhysicsComposer_Create(2);
 const layer=(coords,op,order,reverse=false)=>{
     const data=api.$input(list(coords.map(([x,y])=>v2(x,y))),false);
     const h=api.PhysicsComposer_AddLayer(compose,{m_LayerType:2,m_DataBuffer:data,m_Transform:t(0,0),
         m_Operation:op,m_Order:order,m_ReverseWinding:reverse});
     api.$dispose(data);
     return h;
 };
 const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 const total=polys=>polys.reduce((sum,item)=>sum+api.PolygonGeometry_CalculateMassConfiguration(item,1).m_Mass,0);
 const polys=(scale=one)=>values(api.PhysicsComposer_CreatePolygonGeometry(compose,scale,0,2));
 const islands=()=>values(api.PhysicsComposer_GetGeometryIslands(compose,2));
 const hit=(cells,x,y)=>cells.some(cell=>api.PolygonGeometry_OverlapPoint(cell,v2(x,y)));
 const cut=layer(box(2,2,4,2),2,1),outside=layer(box(0,0,8,6),0,0),remote=layer(box(10,0,1,1),0,2);
 assert.equal(api.PhysicsComposer_GetLayerCount(compose),3);
 assert.equal(api.PhysicsComposer_GetLayerHandles(compose).m_Size,3);
 assert.equal(api.PhysicsComposer_GetUseDelaunay(compose),true);
 for(const mode of [true,false]){
     api.PhysicsComposer_SetUseDelaunay(compose,mode);
     for(const n of [3,4,8]){
        api.PhysicsComposer_SetMaxPolygonVertices(compose,n);
        const data=polys();
        assert.equal(islands().length,2);assert.equal(islands().reduce((a,x)=>a+x.length,0),data.length);
        assert.equal(api.PhysicsComposer_GetRejectedGeometryCount(compose),0);
        assert(data.every(x=>x.m_Count>=3&&x.m_Count<=n&&api.PolygonGeometry_IsValid(x)));
        close(total(data),41);
        assert(!hit(data,3,3));assert(hit(data,1,1));assert(hit(data,10.5,.5));assert(!hit(data,8.5,2));
        close(total(polys(v2(-2,3))),246);
        const hulls=values(api.PhysicsComposer_CreateConvexHulls(compose,one,2));
        assert.equal(hulls.length,data.length);
        const segments=api.PhysicsComposer_CreateChainGeometry(compose,one,2);
        assert.equal(segments.buffer1.m_Size,12);assert.equal(segments.buffer2.m_Size,3);
     }
 }
 api.PhysicsComposer_RemoveLayer(compose,remote);
 close(total(polys()),40);
 api.PhysicsComposer_RemoveLayer(compose,cut);
 close(total(polys()),48);
 api.PhysicsComposer_ClearLayers(compose);
 assert.equal(polys().length,0);
 layer(box(0,0,3,3),0,0);layer(box(1,1,3,3),1,1);
 close(total(polys()),4);
 api.PhysicsComposer_ClearLayers(compose);
 layer(box(0,0,3,3),0,0);layer(box(1,1,3,3),3,1);
 close(total(polys()),10);
 api.PhysicsComposer_ClearLayers(compose);
 layer(box(0,0,6,6),0,0);layer(box(1,1,4,4),0,1,true);
 close(total(polys()),20);
 api.PhysicsComposer_ClearLayers(compose);
 api.PhysicsComposer_AddLayer(compose,{m_LayerType:0,m_GeometryType:0,m_DataBuffer:api.$input(list([circle]),false),
    m_Transform:t(4,4),m_Operation:0,m_CurveStride:.025,m_Order:0});
 const rounded=polys();
 for(const use of [true,false])for(const cap of [3,4,6,8]){
    api.PhysicsComposer_SetUseDelaunay(compose,use);
    api.PhysicsComposer_SetMaxPolygonVertices(compose,cap);
    const cells=polys();
    assert.equal(api.PhysicsComposer_GetRejectedGeometryCount(compose),0);
    close(total(cells),5*Math.sin(Math.PI/20),1e-5);
 }
 close(total(rounded),Math.PI*.25,.005);assert(hit(rounded,4,4));
 assert(api.Composer_IsValid(compose));assert.equal(api.PhysicsComposer_GetComposers(2).m_Size,1);
 assert(api.PhysicsComposer_Destroy(compose));assert(!api.Composer_IsValid(compose));
}
{
    const wf=api.PhysicsWorld_Create(d);
    const assigned=api.PhysicsWorld_ReadDefinition(wf);
    assigned.m_SimulationSubSteps=2;assigned.m_Gravity=v2(5,-7);assigned.m_MaximumLinearSpeed=28;assigned.m_ContactFilterModeOverride=2;
    api.PhysicsWorld_WriteDefinition(wf,assigned,false);
    assigned.m_Gravity.x=17;
    assert.equal(api.PhysicsWorld_GetGravity(wf).x,5);
    assert.equal(api.PhysicsWorld_GetSimulationSubSteps(wf),2);
    const bd=bodyDef(0,0),id=api.PhysicsBody_Create(wf,bd);
    const dx=api.PhysicsShape_CreateCircleShape(id,circle,shapeDef());
    const dy=api.PhysicsShape_CreateCircleShape(id,circle,shapeDef());
    const def=shapeDef();
    def.surfaceMaterial.m_Friction=.7;def.m_IsTrigger=true;def.m_Density=1.5;
    assert.equal(api.PhysicsShape_WriteDefinitionSpan(list([dx,{},dy]),def),1);
    close(api.PhysicsShape_GetSurfaceMaterial(dx).m_Friction,.7);
    close(api.PhysicsShape_GetDensity(dy),1.5);
    assert(api.PhysicsShape_GetIsTrigger(dy));
    bd.m_LinearVelocity=v2(8,1);bd.m_Position=v2(3,2);
    bd.m_GravityScale=.5;bd.m_AngularVelocity=15;bd.m_LinearDamping=.2;
    api.PhysicsBody_WriteDefinition(id,bd,false);
    close(api.PhysicsBody_GetGravityScale(id),.5);
    close(api.PhysicsBody_GetLinearDamping(id),.2);
    close(api.PhysicsBody_GetAngularVelocity(id),15);
    close(api.PhysicsBody_GetPosition(id).x,3);
    assert.equal(api.PhysicsWorld_Simulate(list([wf]),1/60),0);
    assert(api.PhysicsBody_GetPosition(id).x>3.12);
    assert(api.PhysicsWorld_Destroy(wf,0));
}
const backup=api.PhysicsHandle_Create();
const unique=values(api.PhysicsHandle_CreateBatch(25,2));
for(const x of unique)assert(api.PhysicsHandle_IsValid(x));
api.PhysicsHandle_DestroyBatch(list([unique[0],unique[0],{},unique[2]]));
assert(!api.PhysicsHandle_IsValid(unique[0]));assert(!api.PhysicsHandle_IsValid(unique[2]));
assert(api.PhysicsHandle_IsValid(unique[1]));
const again=api.PhysicsHandle_Create();
assert.equal(again.m_Index1,unique[2].m_Index1);assert.notEqual(again.m_Generation,unique[2].m_Generation);
assert(!api.PhysicsHandle_IsValid(unique[2]));assert(api.PhysicsHandle_IsValid(backup));
const group=api.PhysicsWorld_CreateGroup();
assert.equal(api.PhysicsShape_SetPhysicsGroupSpan(list([base,{},base,f]),group),2);
assert.equal(api.PhysicsShape_SetPhysicsGroupSpan(list([base,f]),group),2);
api.PhysicsBody_SetContactEvents(ball,true);
assert(api.PhysicsShape_GetContactEvents(f));
api.PhysicsBody_SetHitEvents(ball,true);assert(api.PhysicsShape_GetHitEvents(f));
const collision=contact.m_ContactId;
assert(api.PhysicsContactId_IsValid(collision));
assert(!api.PhysicsContactId_IsValid({...collision,m_GenerationId:collision.m_GenerationId+1}));
assert.deepEqual(api.PhysicsContactId_GetContact(collision),contact);
const bounds=api.PhysicsWorld_GetBounds(w);
assert(bounds.m_UpperBound.x>=7&&bounds.m_LowerBound.x<=-7);
const hash=api.PhysicsWorld_GetStateHash(w);
const repeat=api.PhysicsWorld_GetStateHash(w);assert.equal(repeat.lo,hash.lo);assert.equal(repeat.hi,hash.hi);
assert.equal(api.PhysicsWorld_GetGlobalCounters().m_BodyCount,2);
const data=n=>struct('PhysicsUserData',{m_Int:n});
let more=api.PhysicsWorld_Create(d);
const owner=struct('Component',{id:11});
const packet=api.PhysicsBody_CreateBatch(more,list([bodyDef(2,3)]),6,owner,91,3);
assert.equal(packet.m_Size,6);
const items=values(packet);
for(const b of items){
    assert.equal(api.PhysicsBody_GetOwner(b),owner);
    assert(api.PhysicsBody_IsOwned(b));
    close(api.PhysicsBody_GetPosition(b).y,3);
}
const input={values:[null,...items,null],first:1,length:items.length};
const velocities=values(api.PhysicsBody_GetBatchVelocity(input,3));
const transforms=values(api.PhysicsBody_GetBatchTransform(input,3));
velocities.forEach((v,i)=>{v.m_LinearVelocity=v2(-4,i);v.m_AngularVelocity=i*50});
transforms.forEach((x,i)=>{x.m_PhysicsTransform=t(i,i*.5)});
assert.equal(api.PhysicsBody_SetBatchVelocity(list(velocities)),0);
assert.equal(api.PhysicsBody_SetBatchTransform(list([{m_PhysicsBody:{}},...transforms])),1);
assert.equal(api.PhysicsBody_SetUserDataSpanAll(input,data(77)),0);
assert.equal(api.PhysicsBody_SetUserDataSpan(input,list([data(1),data(2)])),6);
assert.equal(api.PhysicsBody_GetUserData(items[0]).m_Int,77);
assert.equal(api.PhysicsBody_SetUserDataSpan(input,list(items.map((b,i)=>data(i+1)))),0);
api.PhysicsBody_SetOwnerUserDataSpanAll(input,data(12),91);
api.PhysicsBody_SetOwnerUserDataSpanAll(input,data(65),92);
for(const [i,b] of items.entries()){
    close(api.PhysicsBody_GetPosition(b).x,i);
    close(api.PhysicsBody_GetLinearVelocity(b).y,i);
    close(api.PhysicsBody_GetAngularVelocity(b),50*i,5e-5);
    assert.equal(api.PhysicsBody_GetUserData(b).m_Int,i+1);
    assert.equal(api.PhysicsBody_GetOwnerUserData(b).m_Int,12);
}
assert.equal(api.PhysicsWorld_Simulate(list([{},more]),1/60),1);
assert.equal(api.PhysicsWorld_Simulate(list([more,{}]),-1),2);
assert.equal(api.PhysicsWorld_GetBodyUpdateUserData(more,false,2).m_Size,items.length);
for(const x of values(api.PhysicsWorld_GetBodyUpdateUserData(more,true,2)))assert.equal(x.m_Int,12);
api.PhysicsBody_SetTotalForce(items[0],v2(9,6));
api.PhysicsBody_SetTotalTorque(items[0],8);
close(api.PhysicsBody_GetTotalForce(items[0]).x,9);
close(api.PhysicsBody_GetTotalTorque(items[0]),8);
api.PhysicsBody_DestroyBatch(input,90);
assert.equal(api.PhysicsWorld_GetBodies(more,2).m_Size,6);
api.PhysicsBody_DestroyBatch(input,91);
assert.equal(api.PhysicsWorld_GetBodies(more,2).m_Size,0);
assert(api.PhysicsWorld_Destroy(more,0));
assert.equal(contact.m_Manifold.m_PointCount,1);
close(Math.abs(contact.m_Manifold.m_Normal.y),1);
close(contact.m_Manifold.m_Points.m_ContactInfo0.m_PointA.y,0,.02);
close(api.PhysicsBody_GetPosition(ball).y,.5,.02);
assert(api.PhysicsWorld_GetCounters(w).m_ContactCount>0);
api.PhysicsBody_SetMassOverride(ball,1);
api.PhysicsBody_SetMass(ball,5);
api.PhysicsShape_SetDensity(f,4,true);
close(api.PhysicsBody_GetMass(ball),5);
api.PhysicsBody_SetMassOverride(ball,0);
close(api.PhysicsBody_GetMass(ball),Math.PI);
api.PhysicsBody_ApplyLinearImpulseToCenter(ball,v2(6,0),true);
assert(api.PhysicsBody_GetLinearVelocity(ball).x>1);
api.PhysicsWorld_SetSimulationType(w,0);
api.$fixed(.02);
assert(api.PhysicsBody_GetPosition(ball).x>.02);
assert.equal(api.PhysicsBody_Destroy(ball,0),true);
assert.equal(api.PhysicsShape_IsValid(f),false);
assert(!api.PhysicsContactId_IsValid(collision));
assert.equal(api.PhysicsBody_IsValid(ball),false);
assert.equal(api.PhysicsBody_Destroy(ball,0),false);
assert.equal(api.PhysicsWorld_GetCallbackTargetCount(w),0);
const next=api.PhysicsBody_Create(w,bodyDef(1,2));
assert(!api.PhysicsBody_IsValid(ball));
assert(api.PhysicsBody_IsValid(next));
assert(api.PhysicsWorld_Destroy(w,0));
assert(!api.PhysicsWorld_IsValid(w));
// Equal positive, equal negative, asymmetric and disjoint layer/group
// rules must agree across contact creation, sensor overlap and explicit tests.
function pair(opts){
    const {both=false,isolate=false,left=0,right=0,accept=1,give=0,sensor=false}=opts;
    const id=api.PhysicsWorld_Create({...d,m_Gravity:v2(),m_ContactFilterModeOverride:both?1:2,
        m_ContactFilterGroupModeOverride:isolate?2:1});
    const a=api.PhysicsBody_Create(id,bodyDef(0,1,2));
    const b=api.PhysicsBody_Create(id,bodyDef(.8,1,0));
    const defs=[shapeDef(),shapeDef()];
    const fc=(def,cats,what,group)=>{const cf=def.contactFilter;
        cf.m_Categories=mask(cats);cf.m_Contacts=mask(what);cf.m_GroupIndex=group;};
    fc(defs[0],1,give,left);fc(defs[1],2,accept,right);defs[0].m_IsTrigger=sensor;
    const sa=api.PhysicsShape_CreateCircleShape(a,circle,defs[0]);
    const sb=api.PhysicsShape_CreateCircleShape(b,circle,defs[1]);
    const test=()=>{
        api.PhysicsWorld_Simulate(list([id]),1/60);
        return sensor?values(api.PhysicsWorld_GetTriggerBeginEvents(id)).length:
            values(api.PhysicsBody_GetContacts(b,2)).length;
    };
    const expect=+(isolate&&left!==right?false:!isolate&&left===right&&left?left>0:
        both?!!((accept&1)&&(give&2)):!!((accept&1)||(give&2)));
    return {id,sa,sb,test,expect,opts};
}
const pairs=[];
for(const sensor of [false,true])for(const isolate of [false,true])for(const both of [false,true]){
    for(const config of [{},{give:2},{left:2,right:3,give:2},
        {give:2,left:-2,right:-2},{left:3,right:3,accept:0},{give:2,accept:0}]){
        pairs.push(pair({sensor,isolate,both,...config}));
    }
}
for(const row of pairs.reverse()){
    assert.equal(row.test(),row.expect,JSON.stringify(row.opts));
    assert(api.PhysicsWorld_Destroy(row.id,0));
}
const change=pair({both:true});
assert.equal(change.test(),0);
api.PhysicsWorld_SetContactFilterModeOverride(change.id,2);
assert.equal(api.PhysicsWorld_GetContactFilterModeOverride(change.id),2);
assert.equal(change.test(),1);
api.PhysicsWorld_SetContactFilterModeOverride(change.id,0);
assert.equal(change.test(),0);
assert(api.PhysicsWorld_Destroy(change.id,0));

{
    const lake=api.PhysicsWorld_Create(d),float=api.PhysicsBody_Create(lake,bodyDef(0,0));
    const circ=api.PhysicsShape_CreateCircleShape(float,{...circle,m_Radius:1},shapeDef());
    let input={m_Mask:mask(-1),m_SurfacePosition:v2(),m_SurfaceNormal:v2(0,2),m_FlowDirection:q(0),
        m_FlowSpeed:0,m_Density:1,m_UseTriggers:false,m_LinearDamping:0,m_AngularDamping:0};
    const dt=1/60,bounds={m_LowerBound:v2(-2,-2),m_UpperBound:v2(2,2)};
    api.PhysicsBody_ApplyBuoyancy(input,list([float]),dt);
    close(api.PhysicsBody_GetTotalForce(float).y,Math.PI*5);
    close(api.PhysicsBody_GetTotalTorque(float),0);
    api.PhysicsBody_ClearForces(float);
    input.m_SurfacePosition=v2(0,.5);
    api.PhysicsShape_ApplyBuoyancy(input,list([circ]),dt);
    close(api.PhysicsBody_GetTotalForce(float).y,25.274078);
    api.PhysicsBody_ClearForces(float);
    input.m_SurfacePosition=v2(0,2);
    api.PhysicsBody_ApplyBuoyancyOverlap(lake,bounds,input,dt);
    close(api.PhysicsBody_GetTotalForce(float).y,Math.PI*10);
    api.PhysicsBody_ClearForces(float);
    input.m_Mask=mask(2);
    api.PhysicsBody_ApplyBuoyancy(input,list([float]),dt);
    assert.equal(api.PhysicsBody_GetTotalForce(float).y,0);
    const wind={m_Force:v2(4,2),m_Drag:.5,m_Lift:.3,m_Mask:mask(1),m_UseTriggers:false};
    api.PhysicsBody_ApplyWind(wind,list([float]));
    close(api.PhysicsBody_GetTotalForce(float).x,1.225*4*Math.sqrt(20));
    api.PhysicsBody_ClearForces(float);
    api.PhysicsShape_SetIsTrigger(circ,true);
    api.PhysicsBody_ApplyWindOverlap(lake,bounds,wind);
    close(api.PhysicsBody_GetTotalForce(float).x,0);
    api.PhysicsShape_ApplyWind({...wind,m_UseTriggers:true},list([circ]));
    close(api.PhysicsBody_GetTotalForce(float).x,1.225*4*Math.sqrt(20));
    assert.equal(api.PhysicsWorld_Simulate(list([lake]),1/60),0);
    assert.equal(api.PhysicsWorld_GetCounters(lake).m_BodyCount,1);
    assert.equal(api.PhysicsWorld_GetCounters(lake).m_ColorCounts.m_Counts.length,24);
    assert(api.PhysicsWorld_GetMaxCapacity(lake).m_DynamicBodyCount>=1);
    assert(api.PhysicsWorld_GetProfile(lake).m_Solving>=0);
    assert(api.PhysicsWorld_GetGlobalProfile().m_SimulationStep>=0);
    assert(api.PhysicsGlobal_GetAllocatedWorldCapacity()>=2);
    assert(api.PhysicsWorld_Destroy(lake,0));
}

{
    const w=api.PhysicsWorld_Create(d);
    const floor=api.PhysicsBody_Create(w,bodyDef(0,-.5,2));
    const slab=api.PhysicsShape_CreatePolygonShape(floor,api.PolygonGeometry_CreateBox(v2(10,1),0,t(0,0),false),shapeDef());
    const input={m_Geometry:{m_Center1:v2(0,-.5),m_Center2:v2(0,.5),m_Radius:.5},
        m_TargetPosition:v2(1,-1),m_Velocity:v2(.3,-1),m_OverlapFilter:filter,m_CastFilter:filter,
        m_MaxIterations:5,m_MoveTolerance:.1,m_CollisionResults:true};
    for(const [name,examples] of Object.entries({"y3":[[0.50125,0.9949999,-1,0.501250744,0,1],[1,0.995,0,0.501250744,0,1,0.501250744,0,1],[1,0.9950001,0,0.501250744,0,1,0.501250744,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0.501250744,0,1,0.501250744,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0.501250744,0,1,0.501250744,0,1,0.9999999,-2.98023224e-8,1]],"y1.1":[[0.0500000119,0.995,-1,0.05000019,0,1],[1,0.995,0,0.05000019,0,1,0.05000019,0,1],[1,0.9950001,0,0.05000019,0,1,0.05000019,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0.05000019,0,1,0.05000019,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0.05000019,0,1,0.05000019,0,1,0.9999999,-2.98023224e-8,1]],"y1.05":[[0.0268292427,0.995,-1,0.0268292427,0,1],[0.0268292427,0.995,-1,0.0268292427,0,1],[0.0268292427,0.995,-1,0.0268292427,0,1],[0.0268292427,0.995,-1,0.0268292427,0,1],[0.0268292427,0.995,-1,0.0268292427,0,1]],"y1.02":[[0.0123762256,0.995,-1,0.0123765469,0,1],[0.0123762256,0.995,-1,0.0123765469,0,1],[0.0123762256,0.995,-1,0.0123765469,0,1],[0.0123762256,0.995,-1,0.0123765469,0,1],[0.0123762256,0.995,-1,0.0123765469,0,1]],"y1.01":[[0.00746267941,0.995,-1,0.007462263,-2.98023224e-8,1],[0.00746267941,0.995,-1,0.007462263,-2.98023224e-8,1],[0.00746267941,0.995,-1,0.007462263,-2.98023224e-8,1],[0.00746267941,0.995,-1,0.007462263,-2.98023224e-8,1],[0.00746267941,0.995,-1,0.007462263,-2.98023224e-8,1]],"y1":[[1,0.995,0,0,0,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1]],"y0.99":[[1,0.995,0,0,0,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.9950001,0,0,0,1,0.9999999,-2.98023224e-8,1]],"y0.95":[[1,0.994999945,0,0,0,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1]],"y0.8":[[1,0.994999945,0,0,0,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1],[1,0.995000064,0,0,0,1,0.9999999,-2.98023224e-8,1]],"y0.5":[[1,-1,-1,0,0,0],[1,-1,-1,0,0,0,1.00000012,-0.95,0],[1,-1,-1,0,0,0,1.00000012,-0.95,0],[1,-1,-1,0,0,0,1.00000012,-0.95,0],[1,-1,-1,0,0,0,1.00000012,-0.95,0]],"y0.1":[[1,-1,-1,1.49011612e-7,-0.399999976,0],[1,-1,-1,1.49011612e-7,-0.399999976,0,1.00000012,-0.95,0],[1,-1,-1,1.49011612e-7,-0.399999976,0,1.00000012,-0.95,0],[1,-1,-1,1.49011612e-7,-0.399999976,0,1.00000012,-0.95,0],[1,-1,-1,1.49011612e-7,-0.399999976,0,1.00000012,-0.95,0]]})){
        const y=Number(name.slice(1));
        for(const [i,expected] of examples.entries()){
            const attempt={...input,m_Transform:t(0,y),m_MaxIterations:i+1};
            const r=api.PhysicsWorld_CastMover(w,attempt);
            const row=[r.transform.position.x,r.transform.position.y,r.velocity.y,...values(r.collisionResults).flatMap(h=>[h.m_Point.x,h.m_Point.y,h.m_Normal.y])];
            assert.equal(row.length,expected.length,name+' #'+i);
            row.forEach((x,index)=>close(x,expected[index]));
            const quiet=api.PhysicsWorld_CastMover(w,{...attempt,m_CollisionResults:false});
            close(quiet.transform.position.x,expected[0]);
            close(quiet.transform.position.y,expected[1]);
            close(quiet.velocity.y,expected[2]);
            assert.equal(values(quiet.collisionResults).length,0);
        }
    }
    const ignore={...filter,m_IgnoreFilter:1};
    const noFloor=api.PhysicsWorld_CastMover(w,{...input,m_CastFilter:ignore,m_OverlapFilter:ignore,m_Transform:t(0,3)});
    assert.equal(values(noFloor.collisionResults).length,0);
    close(noFloor.transform.position.y,-1);
    assert(api.PhysicsWorld_Destroy(w,0));
}

{
    const pts=[v2(0,0),v2(4,0),v2(4,1),v2(1,1),v2(1,4),v2(0,4)];
    const result=api.PolygonGeometry_CreatePolygons(list(pts),t(2,-3),v2(2,3),0,true,2);
    assert(values(result).length>1);
    const cells=values(result);
    close(cells.reduce((total,g)=>total+api.PolygonGeometry_CalculateMassConfiguration(g,1).m_Mass,0),42);
    assert(!cells.some(g=>api.PolygonGeometry_OverlapPoint(g,v2(7,4))));
    assert(cells.some(g=>api.PolygonGeometry_OverlapPoint(g,v2(3,5))));
    const time={time:50},calls=[];
    const gizmoSource=fs.readFileSync(folder+'gizmos.js','utf8');
    const visual=(new Function(gizmoSource+'\nreturn polyGizmos'))()(M,{time,adapter:{
        gizmos:(s,faces,lines)=>calls.push({faces:[...faces],lines:[...lines]})
    }});
    const scene=host({physicsDrawing:visual,time});
    const id=scene.PhysicsWorld_Create({...d,m_DrawOptions:4096,m_DrawThickness:2,m_DrawFillAlpha:.25});
    const color=M.color(1,.2,.4,.8),p=v2(.5,1);
    scene.PhysicsWorld_SetDrawDepth(id,4);
    scene.PhysicsWorld_DrawLine(id,v2(),p,color,0);
    scene.PhysicsWorld_DrawAABB(id,{m_LowerBound:v2(-1,-1),m_UpperBound:v2(1,1)},color,0,3);
    scene.PhysicsWorld_DrawLineStrip(id,t(2,1),list([v2(),p]),false,color,2);
    p.x=90;
    scene.$draw();visual.present();
    assert.equal(calls[0].faces.length,2);
    assert.equal(calls[0].lines.length,6);
    close(calls[0].faces[0].ink.a,.2);
    close(calls[0].lines[0].b.x,.5);
    close(calls[0].lines[0].b.z,4);
    close(calls[0].lines[0].thickness,2);
    time.time++;
    scene.$draw();visual.present();
    assert.equal(calls[1].faces.length,0);
    assert.equal(calls[1].lines.length,1);
    close(calls[1].lines[0].b.x,2.5);
    time.time+=2;
    scene.$draw();visual.present();
    assert.equal(calls[2].lines.length,0);
    scene.PhysicsWorld_SetAutoClearCustom(id,false);
    scene.PhysicsWorld_DrawCircle(id,v2(),3,color,0,1);
    scene.PhysicsWorld_DrawCapsule(id,t(0,0),v2(),v2(1,0),.5,color,0,1);
    scene.PhysicsWorld_DrawPolygonGeometrySpan(id,list(cells),t(1,1),color,0,1);
    scene.PhysicsWorld_DrawPointSpan(id,list(pts),.06,color,0);
    scene.PhysicsWorld_DrawBox(id,t(1,3,.44),v2(2,1),.1,color,0,3);
    scene.PhysicsWorld_DrawQueryCastRaySpan(id,list([ray]),color,0,true);
    scene.PhysicsWorld_DrawQueryCastShapeProxy(id,proxy,v2(2,0),color,0,3,true);
    scene.$draw();visual.present();
    scene.$draw();visual.present();
    assert(calls[3].faces.length>=90&&calls[3].lines.length>25);
    assert.deepEqual(calls[4],calls[3]);
    for(const x of calls[3].lines)assert(Number.isFinite(x.a.x+x.a.y+x.a.z));
    scene.PhysicsWorld_ClearDraw(id);
    scene.$draw();visual.present();
    assert.equal(calls[5].lines.length+calls[5].faces.length,0);
    scene.$close();
}
{
    const makeBuffers=new Function(fs.readFileSync(folder+'buffers.js','utf8')+'\nreturn polyBuffers')();
    const buffers=makeBuffers(M,{array:(length,zero)=>Array(length).fill(zero),exception:m=>new Error(m)});
    const h=host({buffers}),w=h.PhysicsWorld_Create(d),fork=h.PhysicsWorld_Create(d);
    const b=h.PhysicsBody_Create(w,bodyDef(0,2)),a=h.PhysicsBody_Create(w,bodyDef(0,0,2));
    const f=h.PhysicsShape_CreateCircleShape(b,circle,shapeDef());
    const chainVertices=list([v2(3,0),v2(1,0),v2(-1,0),v2(-3,0)]);
    const filterDef=shapeDef();
    const chainDef={m_IsLoop:false,m_SurfaceMaterial:filterDef.surfaceMaterial,m_ContactFilter:filterDef.contactFilter,m_TriggerEvents:true};
    const terrain=h.PhysicsChain_Create(a,chainVertices,chainDef);
    const j=h.DistanceJoint_Create(w,struct('PhysicsDistanceJointDefinition',{...common,...types.Distance,m_BodyA:a,m_BodyB:b}));
    const step=x=>h.PhysicsWorld_Simulate(list([x]),1/60);
    const capture=k=>h.$array(h.PhysicsWorld_CreateSnapshot(w,k),0,1);
    const span=x=>({source:x.block,length:x.size,first:0});
    const restore=(x,p,drop=false)=>h.PhysicsWorld_RestoreSnapshot(x,p,drop);
    for(let i=0;i<5;i++)step(w);
    const snap=capture(4),before=span(snap);
    assert(snap.size>500&&snap.block.live);
    for(let i=0;i<45;i++)step(w);
    const hash=h.PhysicsWorld_GetStateHash(w);
    const key=h.PhysicsWorld_CreateOwnerKey();
    h.PhysicsBody_SetOwner(list([b]),{},key);
    const owned=capture(2);
    assert(!restore(w,before));
    assert(h.PhysicsBody_Destroy(b,key));
    assert(!h.PhysicsShape_IsValid(f));
    assert(restore(w,before));
    assert(h.PhysicsShape_IsValid(f)&&h.PhysicsJoint_IsValid(j.m_JointHandle));
    assert(h.PhysicsChain_IsValid(terrain));
    for(let i=0;i<45;i++)step(w);
    const replay=h.PhysicsWorld_GetStateHash(w);
    assert.equal(replay.lo,hash.lo);assert.equal(replay.hi,hash.hi);
    assert(restore(fork,before));
    const joints=values(h.PhysicsWorld_GetJoints(fork,2)),other=h.PhysicsJoint_GetBodyB(joints[0]);
    assert.deepEqual({...h.PhysicsBody_GetWorld(other)},fork);
    assert(restore(fork,span(owned),true));
    assert(!h.PhysicsBody_IsValid(other));
    assert.equal(h.PhysicsWorld_GetCounters(fork).m_BodyCount,1);
    assert.equal(h.PhysicsWorld_GetCounters(fork).m_JointCount,0);
    const temp=span(owned);
    buffers.endFrame();
    assert(!restore(fork,temp));
    assert(!restore(fork,{...before,length:0}));
    assert(!restore(fork,{...before,source:{...before.source}}));
    assert(h.PhysicsWorld_Destroy(w,0));
    assert(restore(fork,before));
    for(const body of values(h.PhysicsWorld_GetBodies(fork,2)))assert(h.PhysicsBody_Destroy(body,0));
    h.PhysicsWorld_Reset(fork);
    assert(h.PhysicsWorld_IsEmpty(fork));
    assert.deepEqual(h.PhysicsWorld_GetGravity(fork),d.m_Gravity);
    buffers.dispose(snap);
    assert(!restore(fork,before));
    h.$close();
}
{
    const h=host();
    const geo=(space,x,y,r=0)=>({
        m_Transform:space,m_Geometry:h.$input(list([h.PolygonGeometry_CreateBox(v2(x,y),r,t(0,0),false)]),false)
    });
    const parts=items=>values(items).map(g=>{
        const {m_Mass:m,m_Center:p}=h.PolygonGeometry_CalculateMassConfiguration(g,1);
        return [m,p.x,p.y];
    });
    const test=(space,sets,gold)=>{
        const target=geo(space,4,2),carve=geo(space,1,4),miss=geo(t(-40,1),4,2);
        const p=space.position;
        let x=0;
        function compare(actual){
            const row=gold[x++];
            for(let i=3;i<=4;i++){
                assert.equal(actual[i].length,row[i].length);
                const sorted=rows=>rows.slice().sort((a,b)=>Math.round(a[2]*1e4)-Math.round(b[2]*1e4)||a[1]-b[1]);
                const expected=sorted(row[i]);
                sorted(actual[i]).forEach((v,j)=>v.forEach((a,k)=>close(a,expected[j][k],.00002)));
            }
            if(x>1)assert.equal(actual[2],row[2]);
        }
        const cut=h.PhysicsDestructor_Slice(target,v2(p.x+.3,p.y+.6),v2(.1,0),2);
        compare(['slice',cut.transform.position.x,cut.transform.position.y,parts(cut.leftGeometry),parts(cut.rightGeometry)]);
        for(const offsets of sets){
            const points=list(offsets.map(([x,y])=>v2(p.x+x,p.y+y)));
            for(const mask of space.position.x?[null,carve,miss]:[null,carve]){
                const out=mask?h.PhysicsDestructor_FragmentMasked(target,mask,points,2):h.PhysicsDestructor_Fragment(target,points,2);
                compare([0,0,out.unbrokenGeometryIslands.m_Size,parts(out.unbrokenGeometry),parts(out.brokenGeometry)]);
            }
        }
        assert.equal(x,gold.length);
    };
    test(t(4,-2,Math.PI/2),[
        [[0,1],[0,-1]],[[0,1],[0,-1],[0,4]],[[0,0],[0,1],[0,-1]],[[-4,0],[3,0]],
        [[0,0],[1,1],[-1,1],[1,-1],[-1,-1]],[[0,0],[0,0]],[[0,0]]
    ],[["slice",4,-2,[[2.80000019,1.3,0]],[[5.2,-0.6999999,0]]],[0,0,0,[],[[4,-1,0],[4,1,0]]],[0,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[0,2,1,[[8,0,0]],[]],[1,0,0,[],[[4,-1,0],[4,1,0]]],[1,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[1,2,1,[[8,0,0]],[]],[2,0,0,[],[[3,-1.25,0],[2,0,0],[3,1.25,0]]],[2,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[2,2,1,[[8,0,0]],[]],[3,0,0,[[8,0,0]],[]],[3,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[3,2,1,[[8,0,0]],[]],[4,0,0,[],[[1.5,-1.22222233,-0.5555555],[1.5,1.22222209,-0.5555556],[2,0,0],[1.5,-1.22222233,0.5555555],[1.5,1.22222233,0.5555555]]],[4,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[4,2,1,[[8,0,0]],[]],[5,0,0,[],[[8,0,0]]],[5,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[5,2,1,[[8,0,0]],[]],[6,0,0,[],[[8,0,0]]],[6,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[6,2,1,[[8,0,0]],[]]]);
    test(t(0,0),[
        [[-.25,0],[.25,0]],[[-.25,0],[.25,0],[.6,0]],[[0,0],[.6,0]],[[0,0],[2.1,0]],[[0,0],[2,0]],
        [[.2,.3],[-.3,.4],[0,-.7]],[]
    ],[["slice",0,0,[[1.5999999,0,0.8]],[[6.4,2.38418579e-7,-0.199999928]]],[0,0,0,[],[[4,-1,0],[4,1,0]]],[0,1,2,[[3,-1.25,0],[3,1.25,0]],[[1,-0.25,0],[1,0.25,0]]],[1,0,0,[],[[4,-1,0],[0.849999964,0.212499976,1.1920929e-7],[3.15,1.2125,0]]],[1,1,2,[[3,-1.25,0],[3,1.25,0]],[[1,-0.25,0],[1,0.25,0]]],[2,0,0,[],[[4.6,-0.849999964,0],[3.4,1.15,0]]],[2,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[3,0,0,[],[[8,0,0]]],[3,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[4,0,0,[],[[6,-0.5,0],[2,1.5,0]]],[4,1,2,[[3,-1.25,0],[3,1.25,0]],[[2,0,0]]],[5,0,0,[],[[2.47104526,0.0212004185,-0.6761955],[2.80250025,1.03121555,0.297471821],[2.72645473,-1.0791924,0.307081819]]],[5,1,2,[[3,-1.25,0],[3,1.25,0]],[[0.791045368,-0.00703799725,-0.603687763],[0.6575,0.231911272,0.3467148],[0.551454544,-0.2664123,0.452583849]]],[6,0,0,[],[]],[6,1,0,[],[]]]);
    h.$close();
}
{
    const h=host();
    const gold=[[0,0,false,15.000001,-15.000001,0,-1,2,1,2,0.17453301,0.698132,15.000001,0],[0,1,false,43.2319145,-70.59137,-43.2272568,-0.812053263,1.93691516,1,2,-0.318207115,0.698132,70.59137,0],[0,3,false,54.694416,61.7521172,8.88507652,-0.6491352,1.86980617,1,2,-0.518266141,0.698132,-61.7521172,0],[1,0,true,15.000001,-15.000001,0,-1,2,1,2,0.17453301,0.698132,15.000001,0],[1,1,true,15.9999933,60.0000038,0,-0.983333349,2,1,2,0.157079816,0.698132,-60.0000038,0],[1,3,true,17.9999752,60.0000038,0,-0.950000048,2,1,2,0.122173384,0.698132,-60.0000038,0],[2,0,true,15.000001,15.000001,0,-1,2,1,2,0.17453301,0.698132,15.000001,30.0000019],[2,1,true,16.4999943,90,0,-0.983333349,2,1,1.98333335,0.157079816,0.7068587,-60.0000038,30.0000019],[2,3,true,19.4999714,90,0,-0.950000048,2,1,1.95,0.122173384,0.7243123,-60.0000038,30.0000019],[3,0,true,15.000001,15.000001,0,-1,2,1,2,0.17453301,0.698132,15.000001,30.0000019],[3,1,true,16.4999943,90,0,-0.983333349,2,1,1.98333335,0.157079816,0.7068587,-60.0000038,30.0000019],[3,3,false,16.80592,228.447189,-6.286938,-0.949291646,1.96941435,0.9992917,1.98058569,-0.230831563,0.324286669,-125.653008,102.794182],[4,0,true,15.000001,15.000001,0,-1,2,1,2,0.17453301,0.698132,15.000001,30.0000019],[4,1,true,25.8999577,853.55426,0,-0.983333349,2,1,1.98333335,-0.006980785,0.7068587,-823.55426,30.0000019],[4,3,true,52.42577,530.4456,0,-0.950000048,2,1,1.95,-0.452490032,0.7243123,-500.445618,30.0000019],[5,0,true,15.000001,15.000001,0,-1,2,1,2,0.17453301,0.698132,15.000001,30.0000019],[5,1,true,38.1747169,30.00011,0,-0.983333349,2,1,1.98333335,-0.221215919,0.7068587,-0.000109283028,30.0000019],[5,3,true,48.4989,30.00011,0,-0.950000048,2,1,1.95,-0.383953959,0.7243123,-0.000109283028,30.0000019]];
    let n=0;
    for(let mode=0;mode<6;mode++){
        const w=h.PhysicsWorld_Create({...d,m_Gravity:v2()});
        const a=h.PhysicsBody_Create(w,{...bodyDef(-1,2),m_Rotation:q(Math.PI/18),m_LinearVelocity:v2(1,0),m_AngularVelocity:15});
        const b=h.PhysicsBody_Create(w,{...bodyDef(1,2,mode<2?2:0),m_Rotation:q(40*Math.PI/180),m_LinearVelocity:v2(0,-1),m_AngularVelocity:30});
        for(const id of [a,b])h.PhysicsShape_CreateCircleShape(id,{...circle,m_Radius:.3},shapeDef());
        const j=h.HingeJoint_Create(w,struct('PhysicsHingeJointDefinition',{...common,m_BodyA:a,m_BodyB:b,
            m_LocalAnchorA:t(1,0,Math.PI/36),m_LocalAnchorB:t(-1,0,-Math.PI/18),
            m_EnableUnpinned:mode!==0,m_EnableMotor:mode<4,m_MotorSpeed:60,m_MaxMotorTorque:500,
            m_EnableSpring:mode===4,m_SpringFrequency:8,m_SpringDamping:.5,m_SpringTargetAngle:25,
            m_EnableLimit:mode===5,m_LowerAngleLimit:18,m_UpperAngleLimit:45}));
        for(const i of [0,1,3]){
            if(i===3&&mode===3)h.HingeJoint_SetEnableUnpinned(j,false);
            for(let k=0;k<(i===3?2:i);k++)h.PhysicsWorld_Simulate(list([w]),1/60);
            const u=h.PhysicsBody_GetPosition(a),v=h.PhysicsBody_GetPosition(b);
            const vals=[mode,i,h.HingeJoint_GetEnableUnpinned(j),h.HingeJoint_GetAngle(j),h.HingeJoint_GetCurrentSpeed(j),
                h.HingeJoint_GetCurrentMotorTorque(j),u.x,u.y,v.x,v.y,h.PhysicsRotate_GetAngle(h.PhysicsBody_GetRotation(a)),
                h.PhysicsRotate_GetAngle(h.PhysicsBody_GetRotation(b)),h.PhysicsBody_GetAngularVelocity(a),h.PhysicsBody_GetAngularVelocity(b)];
            const diff=vals.map((x,k)=>[k,x,gold[n][k]]).filter(([k,x,y])=>!(Math.abs(x-y)<.0001+.00001*Math.abs(y)));
            assert.deepEqual(diff,[],'hinge '+mode+' frame '+i);
            n++;
        }
        h.PhysicsWorld_Destroy(w,0);
    }
    h.$close();
}
api.$close();other.$close();


{
    const source=fs.readFileSync(folder+'gizmos.js','utf8');
    const objects=[],messages=[],commits=[];
    class Builder{
        getVerticesCount(){return this.n||0}
        getIndicesCount(){return this.m||0}
        eraseVertices(start,n){assert.equal(start,0);assert.equal(n,this.n);this.n=0}
        eraseIndices(start,n){assert.equal(start,0);assert.equal(n,this.m);this.m=0}
        appendVerticesInterleaved(data){
            assert.equal(this.getVerticesCount(),0);this.n=data.length/12;
            assert(Number.isInteger(this.n)&&this.n<=65535&&data.every(Number.isFinite));
        }
        appendIndices(data){
            assert.equal(this.getIndicesCount(),0);this.m=data.length;
            assert.equal(this.m%6,0);
            assert(data.every(x=>Number.isInteger(x)&&x>=0&&x<this.n));
        }
        updateMesh(){commits.push([this.n,this.m/6])}
        getMesh(){return this}
    }
    const child=()=>{const o={createComponent:()=>({setRenderOrder(i){this.order=i}})};objects.push(o);return o};
    const {make,render}=new Function("MeshBuilder","MeshTopology","MeshIndexType","script","BlendMode","vec4",source+
        "\nreturn {make:polyGizmos,render:polyGizmoVisual}")(Builder,{Triangles:1},{UInt16:1},
        {vertex:{clone:()=>({mainPass:{}})}},{Normal:1},function(){});
    const submit=render(M,{},child,{},null,{renderLayer:4});
    const s={doc:{display:false},time:{realtimeSinceStartup:1},
        adapter:{viewer:()=>({eye:M.v(0,0,-3),image:{ortho:true,size:4}}),log:x=>messages.push(x),gizmos:submit}};
    const scene=make(M,s),ink=M.color(.7,.3,.99,.8),count=65536;
    const points=Array.from({length:count},(_,i)=>M.v(Math.cos(i*Math.PI*2/count),Math.sin(i*Math.PI*2/count),0));
    scene.path(points,ink,ink,true,1);
    scene.debug(M.v(1,0,0),M.v(4,0,0),ink,4,false);
    scene.present();
    assert.equal(messages.length,0);
    const batches=objects.length;
    assert(batches>4);
    assert.equal(commits.reduce((x,r)=>x+r[1],0),count-2+count*2+2);
    const all=commits.slice();
    commits.length=0;scene.present();
    assert.equal(commits.length,1);
    assert.equal(objects.filter(o=>o.enabled).length,1);
    commits.length=0;
    scene.path(points,ink,ink,true,1);
    scene.path(points.slice(0,2),ink,null,false,1);
    scene.present();
    assert.equal(messages.length,1);assert.equal(objects.length,batches);
    assert.deepEqual(commits,all);
    s.time.realtimeSinceStartup=9;commits.length=0;scene.present();
    assert.equal(objects.filter(o=>o.enabled).length,0);
    assert.equal(commits.length,0);
}
// The draw event exists in release players independently of presenting
// geometry when Always Draw Worlds is enabled. Its views share storage
// until the callback returns, even when a handler throws.
{
    const buffers=(new Function(fs.readFileSync(folder+'buffers.js','utf8')+'\nreturn polyBuffers'))()(M,{
        exception:(m,t)=>Error(t+' '+m),get:x=>x
    });
    for(const [mode,debug,always,display,event] of [
        [0,false,false,false,false],[0,true,true,false,true],
        [1,false,false,false,false],[1,true,false,true,true],[2,false,false,true,true]
    ]){
        const doc={physicsCore2D:{PhysicsGlobal_GetRenderingMode:mode,PhysicsGlobal_GetAlwaysDrawWorlds:always,
            PhysicsWorld_GetDefaultDefinition:[d],PhysicsGlobal_GetContactFilterMode:0,PhysicsGlobal_GetContactFilterGroupMode:0,
            PhysicsGlobal_GetDisableSimulation:false,$hooks:{InvokeWorldDrawResultsEvent:0}}};
        let lineCount=0,received=0,handle,span,items,breakHandler=false;
        const ink=M.color(1,.2,.25,.4);
        const game=host({doc,buffers,host:{debug},gizmos:{debug(){lineCount++}},run(i,[id,results]){
            assert.equal(i,0);
            if(id.m_Index1!==w.m_Index1)return;
            received++;
            const lines=results.m_LineElements;
            assert.equal(lines.m_Size,1);
            assert.equal(results.m_PointElements.m_Size,1);
            assert.equal(results.m_CircleGeometryElements.m_Size,1);
            assert.equal(results.m_CapsuleGeometryElements.m_Size,0);
            assert.equal(results.m_PolygonGeometryElements.m_Size,0);
            const data=results.m_CircleGeometryElements.m_Buffer.values[0];
            close(data.transform.position.x,2);close(data.transform.position.y,3);
            close(data.radius,.5);close(data.elementDepth,.8);
            close(results.m_PointElements.m_Buffer.values[0].radius,.4);
            handle=lines;
            items=game.$array(lines,{},40);
            span=game.$view(lines,'System.Span`1');
            const l=buffers.get(items,0);
            close(l.transform.position.x,1.5);close(l.transform.position.y,2);
            close(l.length,5);close(l.transform.rotation.direction.x,.6);
            close(l.transform.rotation.direction.y,.8);
            const changed=M.copy(l);changed.length=6;
            buffers.put(items,0,changed);
            close(span.values[0].length,6);
            assert.throws(()=>game.PhysicsWorld_ClearDraw(id),/Cannot write/);
            assert.throws(()=>game.PhysicsWorld_SetDrawDepth(id,5),/Cannot write/);
            assert.throws(()=>game.PhysicsWorld_Destroy(id),/Cannot write/);
            if(breakHandler)throw Error('listener stopped');
        }});
        const w=game.PhysicsWorld_Create({...d,m_DrawOptions:4096,m_DrawTarget:2,m_DrawPointScale:2});
        game.PhysicsWorld_SetAutoClearCustom(w,false);
        game.PhysicsWorld_SetDrawDepth(w,.8);
        assert.equal(game.PhysicsGlobal_IsRenderingAllowed(),display);
        game.PhysicsWorld_DrawCircle(w,v2(2,3),.5,ink,0,2);
        game.PhysicsWorld_DrawPointSpan(w,list([v2(0,1)]),.2,ink,0);
        game.PhysicsWorld_DrawLine(w,v2(),v2(3,4),ink,0);
        game.$draw();
        assert.equal(lineCount>0,display);
        assert.equal(received,event?1:0);
        if(event){
            const expired=()=>{
                assert.throws(()=>buffers.get(items,0),/disposed/);
                assert.throws(()=>span.values[0],/expired/);
                assert.throws(()=>game.$array(handle,{},40),/expired/);
            };
            expired();
            breakHandler=true;
            assert.throws(()=>game.$draw(),/listener stopped/);
            expired();
            assert.equal(received,2);
        }
        game.PhysicsWorld_ClearDraw(w);
        game.PhysicsWorld_Destroy(w);
        game.$close();
    }
}

console.log('Physics Core 2D native, lifecycle, geometry, solver, callbacks, transfers and drawing checks passed');
