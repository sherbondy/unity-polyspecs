// Standalone boundary for UnityEngine.PhysicsCore2DModule. The installed
// assembly executes public and package C# above these engine calls. Each
// translated game owns exactly one native context and its own handle tables.
function polyCore2D(M,S){
    const {begin,value,worldToken}=polyCore2DPackets(M,S),config=S.doc.physicsCore2D;
    const {v2,copy}=M,worlds=new Map(),slots=new Map(),pi=Math.fround(Math.PI);
    const rad=Math.fround(pi/180),deg=Math.fround(180/pi);
    const nullable=(kind='PhysicsBody')=>value(kind,{m_PhysicsHandle:value('PhysicsHandle',{m_Index1:0,m_World0:0,m_Generation:0})});
    const fail=(message,type='InvalidOperationException')=>{throw S.exception('Physics Core 2D: '+message,'System.'+type)};
    const range=message=>fail(message,'ArgumentOutOfRangeException');
    const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
    function normalized(v){const sum=v.x*v.x+v.y*v.y;return sum>.9994&&sum<1.0006}
    function span(src,action){
        const a=S.get(src);
        for(let j=0;j<a.length;j++){
            S.step();
            action(a.values[a.first+j],j);
        }
    }
    const types={PhysicsBody:'bodies',PhysicsShape:'shapes',PhysicsJoint:'joints',PhysicsChain:'chains'};
    function findWorld(v){return worlds.get(worldToken(v))}
    function world(v){return findWorld(v)||fail('Invalid world')}
    function find(type,v){
        if(type==='PhysicsWorld')return findWorld(v);
        const h=v?.m_PhysicsHandle,entry=h&&slots.get(h.m_World0)?.[types[type]]?.get(h.m_Index1);
        if(entry&&entry.generation===h.m_Generation)return entry;
    }
    const get=(type,v)=>find(type,v)||fail('Invalid '+type);
    // Each live Box2D object has a managed counterpart. Check total
    // occupancy before creating the native object, especially for batches.
    // A failed allocation must leave no hidden handles behind.
    const objectLimit=32768;
    function objectCount(w){
        return w.bodies.size+w.shapes.size+w.joints.size+w.chains.size;
    }
    function reserveObjects(n,replace=null){
        if(!Number.isSafeInteger(n)||n<0)range('Invalid physics allocation');
        for(const w of worlds.values())if(w!==replace)n+=objectCount(w);
        if(n>objectLimit)fail('This Lens supports '+objectLimit+' live Physics Core 2D objects across all worlds. Unload unused bodies, joints and shapes before creating more.');
    }
    const savedObjects=image=>image.bodies.length+image.shapes.length+image.joints.length+image.chains.length;
    function track(type,parent,id,definition){
        const h=id.m_PhysicsHandle,table=parent[types[type]];
        const entry={parent,id:copy(id),generation:h.m_Generation,definition:copy(definition),key:0};
        table.set(h.m_Index1,entry);
        return entry;
    }
    const body=id=>get('PhysicsBody',id),shape=id=>get('PhysicsShape',id),joint=id=>get('PhysicsJoint',id);
    function newWorld(d,system=false){
        const x=begin('Open').point(d.m_Gravity).flag(d.m_SleepingAllowed).flag(d.m_ContinuousAllowed)
            .real(d.m_BounceThreshold).word(d.m_BounceIterations).flag(d.m_BouncePropagation)
            .real(d.m_ContactHitEventThreshold).real(d.m_ContactFrequency).real(d.m_ContactDamping)
            .real(d.m_ContactSpeed).real(d.m_MaximumLinearSpeed).real(d.m_ContactRecycleDistance).send(1).world();
        const entry={id:copy(x),definition:copy(d),system,key:0,paused:false,timestamp:0,delta:0,
            bodies:new Map(),shapes:new Map(),joints:new Map(),chains:new Map()};
        worlds.set(worldToken(x),entry);
        slots.set(x.m_Index1-1,entry);
        syncPairRule(entry);
        return x;
    }
    let base,ownerKey=0,group=0;
    function defaultWorld(){
        if(!base)base=newWorld(api.PhysicsWorld_GetDefaultDefinition(true),true);
        return copy(base);
    }
    function closeWorld(w){
        begin('Close').world(w.id).send(0);
        worlds.delete(worldToken(w.id));slots.delete(w.id.m_Index1-1);
        if(w.system)base=null;
    }
    // Only exact binary32 matches are constants. Never quantize a
    // runtime angle, including a small nonzero angle near a quarter turn.
    const rotations=new Map(),triples=config.$rotations||[];
    for(let i=0;i<triples.length;i+=3)
        rotations.set(Math.fround(triples[i]),v2(Math.fround(triples[i+1]),Math.fround(triples[i+2])));
    function fromAngle(angle,operation){
        const known=rotations.get(Math.fround(angle));
        if(known)return value('PhysicsRotate',{direction:v2(known.x,known.y)});
        return begin(operation).real(angle).send(2).rotation();
    }
    const hooks=config.$hooks||{};
    function dispatch(name,args){
        const id=hooks[name];
        if(Number.isInteger(id))return S.run(id,args);
        fail('Unlinked handler '+name);
    }
    function signal(name,w,...args){
        if(Number.isInteger(hooks[name]))dispatch(name,[copy(w.id),...args]);
    }
    function step(w,dt){
        if(w.stepping||w.paused||api.PhysicsGlobal_GetDisableSimulation()||!Number.isFinite(dt)||dt<0)return false;
        w.stepping=true;
        try{
            signal('InvokePreSimulate',w,dt);
            if(findWorld(w.id)!==w)return false;
            solve(w,dt);
            w.timestamp=S.time.time;w.delta=dt;
            w.version=(w.version||0)+1;
            afterStep(w);
            if(findWorld(w.id)===w)signal('InvokePostSimulate',w,dt);
            return true;
        }finally{w.stepping=false}
    }
    function advance(mode,dt){
        if(dt<=0)return;
        // An event can change which worlds exist. Don't step a replacement
        // world in the same tick, or use the old slot with its new generation.
        for(const w of Array.from(worlds.values()))
            if(findWorld(w.id)===w&&w.definition.m_SimulationType===mode)step(w,dt);
    }
    const worldStats=id=>begin('WorldStats').world(id).send(10);
    function counters(id){
        const r=begin('WorldCounters').world(id).send(37);
        const stats=value('PhysicsWorld+WorldCounters',{m_UsedMemory:r.wide(),m_BodyCount:r.word(),m_ShapeCount:r.word(),
            m_ContactCount:r.word(),m_AwakeContactCount:r.word(),m_RecycledContactCount:r.word(),
            m_JointCount:r.word(),m_IslandCount:r.word(),m_StackUsed:r.word(),m_StaticBroadphaseHeight:r.word(),
            m_BroadphaseHeight:r.word(),m_TaskCount:r.word()});
        const colors=[];
        for(let i=0;i<24;i++)colors.push(r.word());
        stats.m_ColorCounts=value('PhysicsWorld+WorldCounters+ColorCounts',{m_Counts:colors});
        return stats;
    }
    const phases2D=['SimulationStep','ContactPairs','ContactUpdates','Solving','PrepareStages','SolveConstraints',
        'PrepareConstraints','IntegrateVelocities','WarmStarting','SolveImpulses','IntegrateTransforms','RelaxImpulses',
        'BounceImpulses','StoreImpulses','SplitIslands','BodyTransforms','FastTriggers','JointEvents','HitEvents',
        'BroadphaseUpdates','SolveContinuous','SleepIslands','UpdateTriggers'];
    function collectProfile(entries){
        const p=value('PhysicsWorld+WorldProfile',{m_WriteTransforms:0});
        for(const key of phases2D)p['m_'+key]=0;
        for(const w of entries){
            const r=begin('WorldTimings').world(w.id).send(23);
            for(const key of phases2D)p['m_'+key]+=r.real();
            p.m_WriteTransforms+=w.writeTime||0;
        }
        return p;
    }
    function peaks(id){
        const r=begin('WorldPeaks').world(id).send(6);
        return value('PhysicsWorld+WorldCapacity',{m_StaticShapeCount:r.word(),m_DynamicShapeCount:r.word(),
            m_StaticBodyCount:r.word(),m_DynamicBodyCount:r.word(),m_ContactCount:r.word(),m_ArenaByteCount:r.word()});
    }
    const api={
        $fixed(dt){watchPhase(2);advance(0,dt)},
        $update(dt){watchPhase(3);advance(1,dt)},
        $close(){for(const block of images.keys())releaseImage(block);destroyAllSpaces();for(const w of worlds.values())closeWorld(w);composers.clear();watched.clear()},
        PhysicsMath_PI:()=>pi,
        PhysicsMath_TAU:()=>2*pi,
        PhysicsMath_ToDegrees:a=>Math.fround(a*deg),
        PhysicsMath_ToRadians:a=>Math.fround(a*rad),
        PhysicsRotate_IsValid:q=>!!finite(q.direction)&&normalized(q.direction),
        PhysicsRotate_IsNormalized:q=>normalized(q.direction),
        PhysicsTransform_IsValid:t=>!!finite(t.position)&&api.PhysicsRotate_IsValid(t.rotation),
        PhysicsMath_Atan2(a,b){return begin('MathAtan2').real(a).real(b).send(1).real()},
        PhysicsMath_CosSin(a,cos,sin){const v=fromAngle(a,'MathCosSin').direction;S.write(cos,v.x);S.write(sin,v.y)},
        PhysicsMath_SpringDamper(a,b,c,d,e){return begin('MathSpringDamper').real(a).real(b).real(c).real(d).real(e).send(1).real()},
        PhysicsRotate_CreateAngle(a){return fromAngle(a,'RotateCreateAngle')},
        PhysicsRotate_GetAngle(a){return begin('RotateGetAngle').rotation(a).send(1).real()},
        PhysicsRotate_GetRelativeAngle(a,b){return begin('RotateGetRelativeAngle').rotation(a).rotation(b).send(1).real()},
        PhysicsRotate_UnwindAngle(a){return begin('RotateUnwindAngle').real(a).send(1).real()},
        PhysicsRotate_IntegrateRotation(a,b){return begin('RotateIntegrateRotation').rotation(a).real(b).send(2).rotation()},
        PhysicsRotate_LerpRotation(a,b,c){return begin('RotateLerpRotation').rotation(a).rotation(b).real(c).send(2).rotation()},
        PhysicsRotate_AngularVelocity(a,b,c){return begin('RotateAngularVelocity').rotation(a).rotation(b).real(c).send(1).real()},
        PhysicsRotate_Normalize(a){return begin('RotateNormalize').point(S.get(a)).send(2).rotation()},
        PhysicsRotate_MultiplyRotation(a,b){return begin('RotateMultiplyRotation').rotation(a).rotation(b).send(2).rotation()},
        PhysicsRotate_InverseMultiplyRotation(a,b){return begin('RotateInverseMultiplyRotation').rotation(a).rotation(b).send(2).rotation()},
        PhysicsRotate_RotateVector(a,b){return begin('RotateRotateVector').rotation(a).point(b).send(2).point()},
        PhysicsRotate_InverseRotateVector(a,b){return begin('RotateInverseRotateVector').rotation(a).point(b).send(2).point()},
        PhysicsRotate_Rotate(a,b){return rotations.has(Math.fround(b))?
            api.PhysicsRotate_MultiplyRotation(a,fromAngle(b,'RotateCreateAngle')):
            begin('RotateRotate').rotation(a).real(b).send(2).rotation()},
        PhysicsTransform_TransformPoint(a,b){return begin('TransformTransformPoint').frame(a).point(b).send(2).point()},
        PhysicsTransform_InverseTransformPoint(a,b){return begin('TransformInverseTransformPoint').frame(a).point(b).send(2).point()},
        PhysicsTransform_MultiplyTransform(a,b){return begin('TransformMultiplyTransform').frame(a).frame(b).send(4).frame()},
        PhysicsTransform_InverseMultiplyTransform(a,b){return begin('TransformInverseMultiplyTransform').frame(a).frame(b).send(4).frame()},
        PhysicsGlobal_GetDefaultWorld:defaultWorld,
        PhysicsWorld_Create(d){defaultWorld();return newWorld(d)},
        PhysicsWorld_Destroy(id,key){
            const w=findWorld(id);
            if(!w||w.system||w.key!==key)return false;
            closeWorld(w);return true;
        },
        PhysicsWorld_IsValid:id=>!!findWorld(id),
        PhysicsWorld_IsDefaultWorld:id=>!!findWorld(id)?.system,
        PhysicsWorld_IsEmpty:id=>world(id).bodies.size===0,
        PhysicsWorld_GetWorldCount(){defaultWorld();return worlds.size},
        PhysicsWorld_GetAwakeBodyCount(id){
            const r=worldStats(id);
            for(let i=0;i<5;i++)r.word();
            return r.word();
        },
        PhysicsWorld_GetCounters:counters,
        PhysicsGlobal_GetAllocatedWorldCapacity:()=>begin('WorldLimit').send(1).word(),
        PhysicsWorld_GetMaxCapacity:peaks,
        PhysicsWorld_GetProfile:id=>collectProfile([world(id)]),
        PhysicsWorld_GetGlobalProfile:()=>collectProfile(worlds.values()),
        // The standalone solver is single threaded. Unity returns the
        // available worker count after clamping the requested count.
        PhysicsWorld_GetSimulationWorkers:id=>{world(id);return 1},
        PhysicsWorld_SetSimulationWorkers(id,count){world(id).definition.m_SimulationWorkers=1},
        PhysicsWorld_GetWarmStartingAllowed:id=>world(id).warm!==false,
        PhysicsWorld_SetWarmStartingAllowed(id,x){begin('WarmStart').world(id).flag(x).send(0);world(id).warm=!!x},
        PhysicsWorld_SetPaused(id,x){world(id).paused=!!x},
        PhysicsWorld_GetPaused:id=>world(id).paused,
        PhysicsWorld_ReadDefinition:id=>copy(world(id).definition),
        PhysicsWorld_CreateOwnerKey:()=>++ownerKey,
        PhysicsWorld_CreateGroup:()=>value('PhysicsWorld+PhysicsGroup',{m_GroupIndex:++group}),
        PhysicsWorld_GetName:id=>world(id).name??'',
        PhysicsWorld_SetName(id,name,key){const w=world(id);if(w.key===key)w.name=name},
        PhysicsWorld_GetLastSimulationTimestamp:id=>world(id).timestamp,
        PhysicsWorld_GetLastSimulationDeltaTime:id=>world(id).delta,
        PhysicsWorld_Simulate(list,dt){
            let n=0;
            const set=new Set();
            span(list,id=>{
                const w=findWorld(id);
                if(w&&!set.has(w)){set.add(w);if(step(w,dt))n++}
            });
            return S.get(list).length-n;
        },
    };
    // Recreate values on demand. A definition can be edited by a game
    // without changing any later constructor or the shipped settings.
    for(const key of Object.keys(config)){
        if(key.startsWith('$'))continue;
        const src=config[key];
        api[key]=settings=>S.decode(Array.isArray(src)?src[settings&&src.length>1?1:0]:src);
    }
    const filterKeys=['ContactFilterMode','ContactFilterGroupMode'];
    function syncPairRule(w,field,next){
        let rule=0;
        for(let bit=0;bit<2;bit++){
            const name=filterKeys[bit],key='m_'+name+'Override';
            const own=field===key?next:w.definition[key];
            const mode=own?own-1:api['PhysicsGlobal_Get'+name]();
            rule|=mode<<bit;
        }
        if((w.pairRule||0)!==rule)begin('PairRule').world(w.id).word(rule).send(0);
        w.pairRule=rule;
    }
    for(const name of filterKeys){
        const key='m_'+name+'Override';
        api['PhysicsWorld_Get'+name+'Override']=id=>world(id).definition[key];
        api['PhysicsWorld_Set'+name+'Override']=(id,mode)=>{
            if(mode<0||mode>2)range(name);
            const w=world(id);
            syncPairRule(w,key,mode);
            w.definition[key]=mode;
        };
    }
    const writeConfig={
        Gravity:['Gravity','point'],SleepingAllowed:['Sleep','flag'],ContinuousAllowed:['Continuous','flag'],
        BounceThreshold:['RestitutionThreshold','real'],BounceIterations:['RestitutionSteps','word'],
        BouncePropagation:['Propagate','flag'],ContactHitEventThreshold:['HitThreshold','real'],
        MaximumLinearSpeed:['SpeedLimit','real'],ContactRecycleDistance:['RecycleDistance','real']
    };
    for(const name of [...Object.keys(writeConfig),'ContactFrequency','ContactDamping','ContactSpeed','SimulationType','SimulationSubSteps']){
        const key='m_'+name;
        api['PhysicsWorld_Get'+name]=id=>copy(world(id).definition[key]);
        api['PhysicsWorld_Set'+name]=(id,x)=>{
            const d=world(id).definition,pair=writeConfig[name];
            if(pair)begin(pair[0]).world(id)[pair[1]](x).send(0);
            else if(name.startsWith('Contact')){
                const v=t=>key===t?x:d[t];
                begin('Tune').world(id).real(v('m_ContactFrequency')).real(v('m_ContactDamping')).real(v('m_ContactSpeed')).send(0);
            }else if(name==='SimulationSubSteps'&&(x<1||x>1024))range(name);
            else if(name==='SimulationType'&&(x<0||x>2))range(name);
            d[key]=copy(x);
        };
    }
    for(const type of ['PhysicsWorld','PhysicsBody','PhysicsShape','PhysicsJoint','PhysicsChain']){
        const read=id=>get(type,id);
        const prefix=type+'_';
        api[prefix+'SetOwner']=(ids,owner,key)=>span(ids,id=>{
            const item=read(id);
            if(item.key&&key!==item.key)return;
            item.owner=owner;item.key=owner?key:0;
        });
        api[prefix+'GetOwner']=id=>read(id).owner||null;
        api[prefix+'IsOwned']=id=>!!read(id).key;
        api[prefix+'GetUserData']=id=>copy(read(id).user||S.zero('Unity.U2D.Physics.PhysicsUserData'));
        api[prefix+'SetUserData']=(id,x)=>{read(id).user=copy(x)};
        api[prefix+'GetOwnerUserData']=id=>copy(read(id).ownerData||S.zero('Unity.U2D.Physics.PhysicsUserData'));
        api[prefix+'SetOwnerUserData']=(id,x,key)=>{const item=read(id);if(key===item.key)item.ownerData=copy(x)};
        if(type==='PhysicsWorld')continue;
        api[prefix+'GetWorld']=id=>copy(read(id).parent.id);
        api[prefix+'IsValid']=id=>!!find(type,id);
    }
    const massNames=['Mass','RotationalInertia','Center'];
    function readMass(r){
        return value('PhysicsBody+MassConfiguration',{m_Mass:r.real(),m_Center:r.point(),m_RotationalInertia:r.real()});
    }
    function readBox(r){
        return value('PhysicsAABB',{m_LowerBound:r.point(),m_UpperBound:r.point()});
    }
    function pose(id){
        const r=begin('BodyPose').id(id).send(9);
        return {m_Transform:r.frame(),m_LinearVelocity:r.point(),m_AngularVelocity:Math.fround(deg*r.real()),m_Awake:r.flag(),m_Enabled:r.flag()};
    }
    function bodyInfo(id){
        const r=begin('BodyInfo').id(id).send(12);
        return {m_BodyType:2-r.word(),m_BodyConstraints:r.word(),m_GravityScale:r.real(),m_LinearDamping:r.real(),
            m_AngularDamping:r.real(),m_SleepThreshold:r.real(),m_CollisionThreshold:r.real(),m_SleepingAllowed:r.flag(),
            m_FastCollisionsAllowed:r.flag(),m_ContactRecyclingAllowed:r.flag(),m_ShapeCount:r.word(),m_JointCount:r.word()};
    }
    const readBodyMass=id=>begin('BodyMass').id(id).send(9);
    function writeMass(id,m){
        begin('SetMass').id(id).real(m.m_Mass).point(m.m_Center).real(m.m_RotationalInertia).send(0);
    }
    function updateMass(b){
        const d=b.definition;
        if(!d.m_MassOverride||d.m_BodyType!==0)return;
        const actual=readMass(readBodyMass(b.id));
        for(let i=0;i<3;i++)if(d.m_MassOverride&(1<<i)){
            const k='m_'+massNames[i];
            actual[k]=d.m_MassConfiguration[k];
        }
        writeMass(b.id,actual);
    }
    function override(id,m,bits){
        const d=body(id).definition;
        if(d.m_BodyType!==0)return;
        writeMass(id,m);
        for(let i=0;i<3;i++)if(d.m_MassOverride&bits&(1<<i)){
            const k='m_'+massNames[i];
            d.m_MassConfiguration[k]=copy(m[k]);
        }
    }
    function readBody(id){
        const d=copy(body(id).definition),p=pose(id);
        d.m_Position=p.m_Transform.position;d.m_Rotation=p.m_Transform.rotation;
        d.m_LinearVelocity=p.m_LinearVelocity;d.m_AngularVelocity=p.m_AngularVelocity;
        d.m_Awake=p.m_Awake;d.m_Enabled=p.m_Enabled;
        return d;
    }
    function newBody(parent,d){
        const w=world(parent);
        reserveObjects(1);
        const id=begin('CreateBody').world(parent).word(2-d.m_BodyType)
            .point(d.m_Position).rotation(d.m_Rotation).point(d.m_LinearVelocity).real(d.m_AngularVelocity*rad)
            .real(d.m_LinearDamping).real(d.m_AngularDamping).real(d.m_GravityScale)
            .real(d.m_SleepThreshold).real(d.m_CollisionThreshold).word(d.m_BodyConstraints)
            .flag(d.m_SleepingAllowed).flag(d.m_Awake).flag(d.m_FastCollisionsAllowed)
            .flag(d.m_Enabled).flag(d.m_FastRotationAllowed).flag(d.m_ContactRecyclingAllowed)
            .send(2).id('PhysicsBody');
        const b=track('PhysicsBody',w,id,d);
        b.fixtures=new Set();b.constraints=new Set();
        try{updateMass(b)}catch(error){removeBody(id,0);throw error}
        return id;
    }
    function dropJoint(c){
        c.parent.joints.delete(c.id.m_PhysicsHandle.m_Index1);
        c.a.constraints.delete(c);c.b.constraints.delete(c);
    }
    function removeBody(id,key){
        const b=find('PhysicsBody',id);
        if(!b||b.key!==key)return false;
        begin('DestroyBody').id(id).send(0);
        attach(b,null);
        if(b.chains)for(const c of b.chains)b.parent.chains.delete(c.id.m_PhysicsHandle.m_Index1);
        for(const f of b.fixtures)removeFixture(f);
        for(const c of b.constraints)dropJoint(c);
        b.parent.bodies.delete(id.m_PhysicsHandle.m_Index1);
        return true;
    }
    Object.assign(api,{
        PhysicsBody_Create:newBody,
        PhysicsBody_Destroy:removeBody,
        PhysicsBody_DestroyBatch:(ids,key)=>span(ids,id=>removeBody(id,key)),
        PhysicsBody_ReadDefinition:readBody,
        PhysicsBody_GetPosition:id=>pose(id).m_Transform.position,
        PhysicsBody_GetRotation:id=>pose(id).m_Transform.rotation,
        PhysicsBody_GetTransform:id=>pose(id).m_Transform,
        PhysicsBody_SetPosition(id,p){
            const q=pose(id).m_Transform.rotation;
            begin('BodyTransform').id(id).point(p).rotation(q).send(0);
        },
        PhysicsBody_SetRotation(id,q){
            const p=pose(id).m_Transform.position;
            begin('BodyTransform').id(id).point(p).rotation(q).send(0);
        },
        PhysicsBody_SetTransform(id,t){begin('BodyTransform').id(id).frame(t).send(0)},
        PhysicsBody_SetTransformTarget(id,t,dt){begin('TargetPose').id(id).frame(t).real(dt).flag(true).send(0)},
        PhysicsBody_GetMassConfiguration:id=>readMass(readBodyMass(id)),
        PhysicsBody_GetWorldCenterOfMass(id){
            const r=readBodyMass(id);
            readMass(r);return r.point();
        },
        PhysicsBody_GetMassOverride:id=>body(id).definition.m_MassOverride,
        PhysicsBody_SetMassOverride(id,x){
            const b=body(id),d=b.definition;
            if(x&~7)range('massOverride');
            const m=readMass(readBodyMass(id));
            for(let i=0;i<3;i++)if((x&~d.m_MassOverride)&(1<<i)){
                const k='m_'+massNames[i];
                d.m_MassConfiguration[k]=m[k];
            }
            d.m_MassOverride=x;
            api.PhysicsBody_ApplyMassFromShapes(id);
        },
        PhysicsBody_SetMassConfiguration:(id,m)=>override(id,m,7),
        PhysicsBody_ApplyMassFromShapes(id){
            begin('RefreshMass').id(id).send(0);updateMass(body(id));
        },
        PhysicsBody_GetFastRotationAllowed:id=>body(id).definition.m_FastRotationAllowed,
        PhysicsBody_GetTotalForce:id=>begin('ReadForces').id(id).send(3).point(),
        PhysicsBody_GetTotalTorque(id){const r=begin('ReadForces').id(id).send(3);r.point();return r.real()},
        PhysicsBody_ClearForces(id){begin('ClearForces').id(id).send(0)},
        PhysicsBody_WakeTouching(id){begin('WakeContacts').id(id).send(0)},
        PhysicsBody_CalculateAABB:id=>readBox(begin('BodyBox').id(id).send(4)),
        PhysicsBody_GetShapeCount:id=>bodyInfo(id).m_ShapeCount,
        PhysicsBody_GetJointCount:id=>bodyInfo(id).m_JointCount
    });
    for(let i=0;i<3;i++){
        const name=i===2?'LocalCenterOfMass':massNames[i],k='m_'+massNames[i];
        api['PhysicsBody_Get'+name]=id=>readMass(readBodyMass(id))[k];
        api['PhysicsBody_Set'+name]=(id,x)=>{
            const m=readMass(readBodyMass(id));
            m[k]=x;override(id,m,1<<i);
        };
    }
    const setters={
        LinearVelocity:['Velocity','point'],AngularVelocity:['Spin','real'],Awake:['Awake','flag'],
        Enabled:['EnableBody','flag'],SleepingAllowed:['AllowSleep','flag'],BodyType:['BodyType','word'],
        BodyConstraints:['MotionLocks','word'],GravityScale:['BodyGravity','real'],LinearDamping:['Drag','real'],
        AngularDamping:['SpinDrag','real'],SleepThreshold:['SleepThreshold','real'],CollisionThreshold:['SafetyFactor','real'],
        FastCollisionsAllowed:['Bullet','flag'],FastRotationAllowed:['FastRotation','flag'],ContactRecyclingAllowed:['ContactRecycling','flag']
    };
    for(const [name,[op,field]] of Object.entries(setters)){
        const key='m_'+name;
        if(name!=='FastRotationAllowed'){
            const read=['LinearVelocity','AngularVelocity','Awake','Enabled'].includes(name)?pose:bodyInfo;
            api['PhysicsBody_Get'+name]=id=>read(id)[key];
        }
        api['PhysicsBody_Set'+name]=(id,x)=>{
            const item=body(id);
            begin(op).id(id)[field](op==='Spin'?x*rad:op==='BodyType'?2-x:x).send(0);
            item.definition[key]=copy(x);
            if(op==='BodyType')updateMass(item);
        };
    }
    for(const name of ['LocalPoint','WorldPoint','LocalVector','WorldVector','LocalPointVelocity','WorldPointVelocity'])
        api['PhysicsBody_Get'+name]=(id,v)=>begin(name.replace('PointVelocity','Velocity')).id(id).point(v).send(2).point();
    for(const [name,op] of Object.entries({Force:'ApplyForce',LinearImpulse:'Impulse',ForceToCenter:'CenterForce',
        LinearImpulseToCenter:'CenterImpulse',Torque:'Torque',AngularImpulse:'AngularImpulse'})){
        api['PhysicsBody_Apply'+name]=(id,x,y,wake)=>{
            const p=begin(op).id(id);
            if(op==='Impulse'||op==='ApplyForce')p.point(x).point(y).flag(wake);
            else if(op==='Torque'||op==='AngularImpulse')p.real(x).flag(y);
            else p.point(x).flag(y);
            p.send(0);
        };
    }
    for(const name of ['Velocity','Transform','Force','Impulse']){
        api['PhysicsBody_SetBatch'+name]=batch=>{
            let count=0;
            span(batch,b=>{
                const id=b.m_PhysicsBody;
                if(!find('PhysicsBody',id))return;
                if(name==='Transform'){
                    if(b.m_UsePosition&&b.m_UseRotation)api.PhysicsBody_SetTransform(id,b.m_PhysicsTransform);
                    else if(b.m_UsePosition)api.PhysicsBody_SetPosition(id,b.m_PhysicsTransform.position);
                    else if(b.m_UseRotation)api.PhysicsBody_SetRotation(id,b.m_PhysicsTransform.rotation);
                }else if(name==='Velocity'){
                    if(b.m_UseLinearVelocity)api.PhysicsBody_SetLinearVelocity(id,b.m_LinearVelocity);
                    if(b.m_UseAngularVelocity)api.PhysicsBody_SetAngularVelocity(id,b.m_AngularVelocity);
                }else{
                    const linear=name==='Impulse'?'LinearImpulse':'Force',angular=name==='Impulse'?'AngularImpulse':'Torque';
                    const key='m_Linear'+name;
                    if(b['m_UseLinear'+name]){
                        if(b['m_UseLinear'+name+'Position'])api['PhysicsBody_Apply'+linear](id,b[key],b[key+'Position'],b.m_WakeBody);
                        else api['PhysicsBody_Apply'+linear+'ToCenter'](id,b[key],b.m_WakeBody);
                    }
                    if(b['m_Use'+angular])api['PhysicsBody_Apply'+angular](id,b['m_'+angular],b.m_WakeBody);
                }
                count++;
            });
            return S.get(batch).length-count;
        };
    }

    const kindNames=['Circle','Capsule','Segment','Polygon'];
    function rawPoints(points){
        const result=value('PhysicsShape+ShapeArray',{});
        for(let i=0;i<8;i++)result['m_Vertex'+i]=points[i]||v2();
        return result;
    }
    function pointsOf(vertices,n){
        if(n<0||n>8)range('vertexCount');
        const list=[];
        for(let i=0;i<n;i++)list.push(vertices['m_Vertex'+i]);
        return list;
    }
    function readPolygon(reply){
        const n=reply.word(),r=reply.real(),center=reply.point(),points=[],normals=[];
        if(n>8)fail('Invalid polygon');
        for(let i=0;i<n;i++)points.push(reply.point());
        for(let i=0;i<n;i++)normals.push(reply.point());
        return value('PolygonGeometry',{vertices:rawPoints(points),normals:rawPoints(normals),m_Centroid:center,m_Radius:r,m_Count:n});
    }
    // A failed hull is observable as default(PolygonGeometry), including
    // its centroid. Leave it at zero even when Create supplied a transform.
    function polygon(points,radius){
        if(points.length<3||points.length>8||!Number.isFinite(radius)||!points.every(finite))return emptyPolygon();
        const p=begin('CheckedHull').word(points.length).real(Math.max(0,radius));
        for(const v of points)p.point(v);
        const packet=p.send(null);
        if(!packet.remaining())return emptyPolygon();
        const g=readPolygon(packet);
        g.m_Radius=radius;
        return g;
    }
    function geometry(p,t,g,closing=false){
        p.word(closing&&t===4?0x104:t);
        if(t===0)return p.point(g.m_Center).real(g.m_Radius);
        if(t===1)return p.point(g.m_Center1).point(g.m_Center2).real(g.m_Radius);
        if(t===2)return p.point(g.m_Point1).point(g.m_Point2);
        if(t===4)return p.point(g.m_Ghost1).point(g.m_Segment.m_Point1).point(g.m_Segment.m_Point2).point(g.m_Ghost2);
        if(t!==3)fail('Unsupported shape kind','NotSupportedException');
        return writeProxy(p,g,g.vertices);
    }
    function writeProxy(p,g,vertices=g.m_Vertices){
        p.word(g.m_Count).real(g.m_Radius);
        for(const v of pointsOf(vertices,g.m_Count))p.point(v);
        return p;
    }
    function rawCast(r){
        return value('PhysicsQuery+CastResult',{m_Normal:r.point(),m_Point:r.point(),
            m_Fraction:r.real(),m_Iterations:r.word(),m_IsValid:r.flag()});
    }
    function ray(p,input){
        return p.point(input.m_Origin).point(input.m_Translation).real(input.m_MaxFraction);
    }
    function cast(p,input){
        return writeProxy(p,input.m_ShapeProxy).point(input.m_Translation).real(input.m_MaxFraction).flag(input.m_CanEncroach);
    }
    function boxValid(v){
        const a=v.m_LowerBound,b=v.m_UpperBound;
        return !!finite(a)&&!!finite(b)&&a.x<=b.x&&a.y<=b.y;
    }
    function includes(v,p){
        const a=v.m_LowerBound,b=v.m_UpperBound;
        return a.x<=p.x&&a.y<=p.y&&p.x<=b.x&&p.y<=b.y;
    }
    function shiftPolygon(g,t,back){
        const p=back?api.PhysicsTransform_InverseTransformPoint:api.PhysicsTransform_TransformPoint;
        const n=back?api.PhysicsRotate_InverseRotateVector:api.PhysicsRotate_RotateVector;
        return value('PolygonGeometry',{vertices:rawPoints(pointsOf(g.vertices,g.m_Count).map(x=>p(t,x))),
            normals:rawPoints(pointsOf(g.normals,g.m_Count).map(x=>n(t.rotation,x))),
            m_Centroid:p(t,g.m_Centroid),m_Count:g.m_Count,m_Radius:g.m_Radius});
    }
    function line(a,b){
        if(!finite(a)||!finite(b))return false;
        const x=a.x-b.x,y=a.y-b.y,slop=api.PhysicsWorld_GetLinearSlop();
        return x*x+y*y>slop*slop;
    }
    function validRadius(r){return Number.isFinite(r)&&r>=0}
    function validPolygon(g){
        if(!validRadius(g.m_Radius)||g.m_Count<3||g.m_Count>8)return false;
        const list=pointsOf(g.vertices,g.m_Count);
        if(!list.every(finite))return false;
        for(let i=0;i<list.length;i++){
            const a=list[i],b=list[(i+1)%list.length];
            if(!line(a,b))return false;
            for(const c of list)if(c!==a&&c!==b&&(b.x-a.x)*(c.y-a.y)<=(b.y-a.y)*(c.x-a.x))return false;
        }
        return true;
    }
    Object.assign(api,{
        PhysicsAABB_IsValid:boxValid,
        PhysicsAABB_OverlapPoint:includes,
        PhysicsAABB_Contains:(a,b)=>includes(a,b.m_LowerBound)&&includes(a,b.m_UpperBound),
        PhysicsAABB_Overlap:(a,b)=>a.m_LowerBound.x<=b.m_UpperBound.x&&a.m_LowerBound.y<=b.m_UpperBound.y&&
            b.m_LowerBound.x<=a.m_UpperBound.x&&b.m_LowerBound.y<=a.m_UpperBound.y,
        PhysicsAABB_Center:a=>v2(.5*(a.m_LowerBound.x+a.m_UpperBound.x),.5*(a.m_LowerBound.y+a.m_UpperBound.y)),
        PhysicsAABB_Extents:a=>v2(.5*(a.m_UpperBound.x-a.m_LowerBound.x),.5*(a.m_UpperBound.y-a.m_LowerBound.y)),
        PhysicsAABB_Perimeter:a=>2*((a.m_UpperBound.x-a.m_LowerBound.x)+(a.m_UpperBound.y-a.m_LowerBound.y)),
        PhysicsAABB_Union:(a,b)=>value('PhysicsAABB',{
            m_LowerBound:v2(Math.min(a.m_LowerBound.x,b.m_LowerBound.x),Math.min(a.m_LowerBound.y,b.m_LowerBound.y)),
            m_UpperBound:v2(Math.max(a.m_UpperBound.x,b.m_UpperBound.x),Math.max(a.m_UpperBound.y,b.m_UpperBound.y))}),
        PhysicsAABB_CastRay:(a,input)=>rawCast(ray(begin('BoxRay').point(a.m_LowerBound).point(a.m_UpperBound),input).send(7)),
        CircleGeometry_IsValid:g=>!!finite(g.m_Center)&&validRadius(g.m_Radius),
        CapsuleGeometry_Validate(g){
            const a=copy(g);
            if(!line(a.m_Center1,a.m_Center2)){
                const y=Math.fround(api.PhysicsWorld_GetLinearSlop()*.52);
                a.m_Center1=v2(0,y);a.m_Center2=v2(0,-y);
            }
            if(!validRadius(a.m_Radius))a.m_Radius=0;
            return a;
        },
        CapsuleGeometry_IsValid:g=>line(g.m_Center1,g.m_Center2)&&validRadius(g.m_Radius),
        SegmentGeometry_IsValid:g=>line(g.m_Point1,g.m_Point2),
        PolygonGeometry_IsValid:validPolygon,
        PolygonGeometry_Validate:g=>polygon(pointsOf(g.vertices,g.m_Count),Math.max(0,g.m_Radius)),
        PolygonGeometry_CreateBox(size,radius,t,inscribe){
            const x=size.x*.5-(inscribe?radius:0),y=size.y*.5-(inscribe?radius:0);
            if(!(x>0&&y>0))range('Invalid box size');
            const vertices=[v2(-x,-y),v2(x,-y),v2(x,y),v2(-x,y)];
            return shiftPolygon(value('PolygonGeometry',{vertices:rawPoints(vertices),
                normals:rawPoints([v2(0,-1),v2(1,0),v2(0,1),v2(-1,0)]),m_Centroid:v2(),m_Count:4,m_Radius:radius}),t,false);
        },
        PolygonGeometry_Create_WithPhysicsTransform(verts,r,t){
            const list=[];
            span(verts,v=>list.push(v));
            const hull=polygon(list,r);
            return hull.m_Count?shiftPolygon(hull,t,false):hull;
        },
        PolygonGeometry_Transform_WithPhysicsTransform:(g,t)=>shiftPolygon(g,t,false),
        PolygonGeometry_InverseTransform_WithPhysicsTransform:(g,t)=>shiftPolygon(g,t,true),
    });
    for(const inverse of [false,true]){
        const name='PolygonGeometry_'+(inverse?'InverseTransform':'Transform')+'Span_WithPhysicsTransform';
        api[name]=(verts,t)=>span(verts,(g,i)=>S.put(verts.values,i+verts.first,shiftPolygon(g,t,inverse)));
    }
    for(let i=0;i<kindNames.length;i++){
        const prefix=kindNames[i]+'Geometry_';
        if(i!==2){
            api[prefix+'CalculateMassConfiguration']=(g,d)=>readMass(geometry(begin('GeometryMass'),i,g).real(d).send(4));
            api[prefix+'OverlapPoint']=(g,p)=>geometry(begin('GeometryPoint'),i,g).point(p).send(1).flag();
        }
        api[prefix+'CalculateAABB']=(g,t)=>readBox(geometry(begin('GeometryBox'),i,g).frame(t).send(4));
        api[prefix+'ClosestPoint']=(g,p)=>geometry(begin('GeometryNear'),i,g).point(p).send(2).point();
        api[prefix+'CastRay']=(g,input,oneSided=false)=>rawCast(ray(geometry(begin('GeometryRay'),i,g),input).flag(oneSided).send(7));
        api[prefix+'CastShape']=(g,input)=>rawCast(cast(geometry(begin('GeometryCast'),i,g),input).send(7));
    }

    function filter(p,f){
        return p.wide(f.m_Categories.bitMask).wide(f.m_Contacts.bitMask).word(f.m_GroupIndex);
    }
    function material(p,m){
        const f=(m.m_FrictionPriority<<3)|m.m_FrictionMixing;
        const b=(m.m_BouncinessPriority<<3)|m.m_BouncinessMixing;
        const c=m.m_CustomColor;
        return p.real(m.m_Friction).real(m.m_Bounciness).real(m.m_RollingResistance)
            .real(m.m_TangentSpeed).word(b).word(f).word((c.r<<16)|(c.g<<8)|c.b);
    }
    function addShape(id,t,g,d,closing=false){
        const b=body(id);
        reserveObjects(1);
        const p=filter(begin('CreateShape').id(id),d.contactFilter);
        material(p,d.surfaceMaterial).real(d.m_Density).flag(d.m_IsTrigger).flag(d.m_TriggerEvents)
            .flag(d.m_ContactEvents).flag(d.m_HitEvents).flag(d.m_ContactFilterCallbacks).flag(d.m_PreContactCallbacks)
            .flag(d.m_StartStaticContacts).flag(d.m_StartMassUpdate);
        const result=geometry(p,t,g,closing).send(2).id('PhysicsShape');
        const f=track('PhysicsShape',b.parent,result,d);
        f.body=b;f.kind=t;b.fixtures.add(f);
        if(d.m_StartMassUpdate)updateMass(b);
        return result;
    }
    function removeFixture(f){
        const w=f.parent;
        if(f.group?.m_GroupIndex){
            if(!--w.groupCount)w.groupPairs?.clear();
        }
        w.shapes.delete(f.id.m_PhysicsHandle.m_Index1);
    }
    function removeShape(id,refresh,key){
        const f=find('PhysicsShape',id);
        if(!f||key!==f.key||f.chain)return false;
        begin('DestroyShape').id(id).flag(refresh).send(0);
        f.body.fixtures.delete(f);removeFixture(f);
        if(refresh)updateMass(f.body);
        return true;
    }
    function shapeGeometry(id,expected){
        const r=begin('ShapeGeometry').id(id).send(null),t=r.word();
        if(expected!==undefined&&t!==expected)fail('Geometry type mismatch');
        if(t===0)return value('CircleGeometry',{m_Center:r.point(),m_Radius:r.real()});
        if(t===1)return value('CapsuleGeometry',{m_Center1:r.point(),m_Center2:r.point(),m_Radius:r.real()});
        if(t===2)return value('SegmentGeometry',{m_Point1:r.point(),m_Point2:r.point()});
        if(t===4){
            const g1=r.point(),a=r.point(),b=r.point(),g2=r.point();
            return edgeGeometry(g1,a,b,g2,shape(id).chain?.id.m_PhysicsHandle.m_Index1??-1);
        }
        return readPolygon(r);
    }
    function shapeCast(id,input,isRay){
        const t=api.PhysicsShape_GetShapeType(id),f=shape(id);
        const frame=api.PhysicsBody_GetTransform(f.body.id);
        const from=p=>api.PhysicsTransform_InverseTransformPoint(frame,p);
        const moved={...input};
        if(isRay)moved.m_Origin=from(input.m_Origin);
        else{
            const proxy=moved.m_ShapeProxy={...input.m_ShapeProxy};
            proxy.m_Vertices=rawPoints(pointsOf(proxy.m_Vertices,proxy.m_Count).map(from));
        }
        moved.m_Translation=api.PhysicsRotate_InverseRotateVector(frame.rotation,input.m_Translation);
        const query=api[shapeKinds[t]+'Geometry_'+(isRay?'CastRay':'CastShape')];
        const hit=query(shapeGeometry(id,t),moved,t===4);
        if(hit.m_IsValid){
            hit.m_Point=api.PhysicsTransform_TransformPoint(frame,hit.m_Point);
            hit.m_Normal=api.PhysicsRotate_RotateVector(frame.rotation,hit.m_Normal);
        }
        return hit;
    }
    function assignSpan(targets,updates,apply,all=false){
        return updateRows('PhysicsShape',targets,updates,(id,x)=>apply(id,x),all);
    }
    function setMaterial(id,m){
        material(begin('SetMaterial').id(id),m).send(0);
        shape(id).definition.surfaceMaterial=copy(m);
    }
    function setFilter(id,f){
        filter(begin('SetFilter').id(id),f).send(0);
        shape(id).definition.contactFilter=copy(f);
    }
    function canContact(a,b,mode,groups){
        if(groups===1&&a.m_GroupIndex!==b.m_GroupIndex)return false;
        if(groups===0&&a.m_GroupIndex&&a.m_GroupIndex===b.m_GroupIndex)return a.m_GroupIndex>0;
        const accepts=(x,y)=>S.i64.op('and',x.m_Contacts.bitMask,y.m_Categories.bitMask)!==0;
        return mode===1?accepts(a,b)||accepts(b,a):accepts(a,b)&&accepts(b,a);
    }
    const shapeKinds=[...kindNames,'ChainSegment'];
    for(let i=0;i<shapeKinds.length;i++){
        const name=shapeKinds[i],key='PhysicsShape_Set'+name+'Geometry';
        api['PhysicsShape_Create'+name+'Shape']=(id,g,d)=>addShape(id,i,g,d);
        api['PhysicsShape_Get'+name+'Geometry']=id=>shapeGeometry(id,i);
        api[key]=(id,g)=>{geometry(begin('SetGeometry').id(id),i,g).send(0);shape(id).kind=i};
        api['PhysicsShape_SetBatch'+name+'Geometry']=(ids,values)=>assignSpan(ids,values,api[key]);
    }
    for(const name of ['Friction','Bounciness','FrictionMixing','BouncinessMixing','FrictionPriority',
        'BouncinessPriority','RollingResistance','TangentSpeed','CustomColor']){
        const key='m_'+name;
        api['PhysicsShape_Get'+name]=id=>copy(shape(id).definition.surfaceMaterial[key]);
        api['PhysicsShape_Set'+name]=(id,x)=>setMaterial(id,{...shape(id).definition.surfaceMaterial,[key]:x});
    }
    for(const name of ['TriggerEvents','ContactEvents','HitEvents']){
        const key='m_'+name;
        api['PhysicsShape_Get'+name]=id=>shape(id).definition[key];
        api['PhysicsShape_Set'+name]=(id,x)=>{
            begin(name==='TriggerEvents'?'SensorEvents':name).id(id).flag(x).send(0);
            shape(id).definition[key]=!!x;
        };
    }
    Object.assign(api,{
        PhysicsShape_Destroy:removeShape,
        PhysicsShape_DestroyBatch:(ids,refresh,key)=>span(ids,id=>removeShape(id,refresh,key)),
        PhysicsShape_ReadDefinition:id=>copy(shape(id).definition),
        PhysicsShape_GetBody:id=>copy(shape(id).body.id),
        PhysicsShape_GetShapeType:id=>begin('ShapeInfo').id(id).send(20).word(),
        PhysicsShape_GetIsTrigger:id=>shape(id).definition.m_IsTrigger,
        PhysicsShape_SetIsTrigger(id,x){
            const f=shape(id);
            begin('ToggleSensor').id(id).flag(x).send(0);
            f.definition.m_IsTrigger=!!x;
        },
        PhysicsShape_GetStartMassUpdate:id=>shape(id).definition.m_StartMassUpdate,
        PhysicsShape_GetStartStaticContacts:id=>shape(id).definition.m_StartStaticContacts,
        PhysicsShape_GetSurfaceMaterial:id=>copy(shape(id).definition.surfaceMaterial),
        PhysicsShape_SetSurfaceMaterial:setMaterial,
        PhysicsShape_SetSurfaceMaterialSpan:(ids,a)=>assignSpan(ids,a,setMaterial),
        PhysicsShape_SetSurfaceMaterialSpanAll:(ids,a)=>assignSpan(ids,a,setMaterial,true),
        PhysicsShape_GetContactFilter:id=>copy(shape(id).definition.contactFilter),
        PhysicsShape_SetContactFilter:setFilter,
        PhysicsShape_SetContactFilterSpan:(ids,a)=>assignSpan(ids,a,setFilter),
        PhysicsShape_SetContactFilterSpanAll:(ids,a)=>assignSpan(ids,a,setFilter,true),
        PhysicsShape_ContactFilter_CanContact:(a,b)=>canContact(a,b,api.PhysicsGlobal_GetContactFilterMode(),api.PhysicsGlobal_GetContactFilterGroupMode()),
        PhysicsShape_GetDensity:id=>shape(id).definition.m_Density,
        PhysicsShape_SetDensity(id,x,refresh){
            const f=shape(id);
            begin('SetDensity').id(id).real(x).flag(refresh).send(0);
            f.definition.m_Density=x;
            if(refresh)updateMass(f.body);
        },
        PhysicsShape_GetMassConfiguration:id=>readMass(begin('ShapeMass').id(id).send(4)),
        PhysicsShape_GetLocalCenter:id=>begin('ShapeMeasures').id(id).send(3).point(),
        PhysicsShape_GetPerimeter(id){const r=begin('ShapeMeasures').id(id).send(3);r.point();return r.real()},
        PhysicsShape_GetPerimeterProjected:(id,v)=>begin('ShapeProjection').id(id).point(v).send(1).real(),
        PhysicsShape_CalculateAABB:id=>readBox(begin('ShapeBounds').id(id).send(4)),
        PhysicsShape_OverlapPoint:(id,pt)=>begin('TestPoint').id(id).point(pt).send(1).flag(),
        PhysicsShape_ClosestPoint:(id,pt)=>begin('ClosestPoint').id(id).point(pt).send(2).point(),
        PhysicsShape_CastRay:(id,input)=>shapeCast(id,input,true),
        PhysicsShape_CastShape:(id,input)=>shapeCast(id,input,false)
    });

    // Joint IDs are shared across typed wrappers. Read from the live solver
    // after clamping, and preserve the other limit when updating one endpoint.
    const definitions={
        Distance:[0,[["real","Distance"],["flag","EnableSpring"],["real","SpringFrequency"],["real","SpringDamping"],["real","SpringLowerForce","SpringUpperForce"],["flag","EnableMotor"],["real","MotorSpeed"],["real","MaxMotorForce"],["flag","EnableLimit"],["real","MinDistanceLimit","MaxDistanceLimit"]],[["real","CurrentDistance"],["real","CurrentMotorForce"]]],
        Ignore:[1,[],[]],
        Relative:[2,[["point","LinearVelocity"],["angle","AngularVelocity"],["real","MaxForce"],["real","MaxTorque"],["real","SpringLinearFrequency"],["real","SpringLinearDamping"],["real","SpringAngularFrequency"],["real","SpringAngularDamping"],["real","SpringMaxForce"],["real","SpringMaxTorque"]],[]],
        Slider:[3,[["flag","EnableSpring"],["real","SpringFrequency"],["real","SpringDamping"],["real","SpringTargetTranslation"],["flag","EnableMotor"],["real","MotorSpeed"],["real","MaxMotorForce"],["flag","EnableLimit"],["real","LowerTranslationLimit","UpperTranslationLimit"]],[["real","CurrentTranslation"],["real","CurrentSpeed"],["real","CurrentMotorForce"]]],
        Hinge:[4,[["flag","EnableSpring"],["real","SpringFrequency"],["real","SpringDamping"],["angle","SpringTargetAngle"],["flag","EnableMotor"],["angle","MotorSpeed"],["real","MaxMotorTorque"],["flag","EnableLimit"],["angle","LowerAngleLimit","UpperAngleLimit"],["flag","EnableUnpinned"]],[["angle","CurrentAngle"],["angle","CurrentSpeed"],["real","CurrentMotorTorque"]]],
        Fixed:[5,[["real","LinearFrequency"],["real","LinearDamping"],["real","AngularFrequency"],["real","AngularDamping"]],[]],
        Wheel:[6,[["flag","EnableSpring"],["real","SpringFrequency"],["real","SpringDamping"],["flag","EnableMotor"],["angle","MotorSpeed"],["real","MaxMotorTorque"],["flag","EnableLimit"],["real","LowerTranslationLimit","UpperTranslationLimit"]],[["real","CurrentMotorTorque"]]]
    };
    const ident=()=>value('PhysicsTransform',{position:v2(),rotation:value('PhysicsRotate',{direction:v2(1,0)})});
    const bodyTransform=wrapper=>pose(wrapper.id).m_Transform;
    const mulFrame=api.PhysicsTransform_MultiplyTransform,invFrame=api.PhysicsTransform_InverseMultiplyTransform;
    const writeValue=(p,type,x)=>type==='angle'?p.real(x*rad):p[type](x);
    const readValue=(r,type)=>type==='angle'?Math.fround(r.real()*deg):r[type]();
    function resolveAnchors(a,b,d,i){
        if(i===1)return;
        const A=bodyTransform(a),B=bodyTransform(b);
        // Both auto anchors are solved from the original world frames.
        // Selecting both exchanges the anchors. Resolving sequentially
        // would collapse them onto the same point and lose the slide axis.
        const left=mulFrame(A,d.m_LocalAnchorA),right=mulFrame(B,d.m_LocalAnchorB);
        if(d.m_AutoAnchorA)d.m_LocalAnchorA=invFrame(A,right);
        if(d.m_AutoAnchorB)d.m_LocalAnchorB=invFrame(B,left);
        if(d.m_AutoDistance||d.m_AutoAxis){
            const x=d.m_AutoAnchorA?right:left,y=d.m_AutoAnchorB?left:right;
            const dx=y.position.x-x.position.x,dy=y.position.y-x.position.y;
            const length=Math.sqrt(dx*dx+dy*dy);
            if(d.m_AutoDistance)d.m_Distance=Math.max(api.PhysicsWorld_GetLinearSlop(),length);
            if(d.m_AutoAxis){
                // At less than one linear slop Unity uses world +X, even
                // with a rotated parent. Do not amplify rounding noise here.
                const q=value('PhysicsRotate',{direction:length>=api.PhysicsWorld_GetLinearSlop()?v2(dx/length,dy/length):v2(1,0)});
                d.m_LocalAnchorA.rotation=api.PhysicsRotate_InverseMultiplyRotation(A.rotation,q);
                if(i===3)d.m_LocalAnchorB.rotation=api.PhysicsRotate_InverseMultiplyRotation(B.rotation,q);
            }
        }
    }
    function createConstraint(id,data,name){
        const [i,spec]=definitions[name],w=world(id),a=body(data.m_BodyA),b=body(data.m_BodyB);
        if(a===b||a.parent!==w||b.parent!==w)fail('Expected two distinct bodies in the same world','ArgumentException');
        const d=copy(data);
        resolveAnchors(a,b,d,i);
        reserveObjects(1);
        const p=begin('CreateJoint').world(id).word(i).id(a.id).id(b.id)
            .frame(d.m_LocalAnchorA||ident()).frame(d.m_LocalAnchorB||ident())
            .real(d.m_ForceThreshold??3.4028234663852886e38).real(d.m_TorqueThreshold??3.4028234663852886e38)
            .real(d.m_TuningFrequency??60).real(d.m_TuningDamping??2).flag(d.m_CollideConnected);
        for(const [type,...fields] of spec)for(const key of fields)writeValue(p,type,d['m_'+key]);
        const raw=p.send(2).id('PhysicsJoint'),c=track('PhysicsJoint',w,raw,d);
        c.a=a;c.b=b;c.kind=i;c.name=name;a.constraints.add(c);b.constraints.add(c);
        return value('Physics'+name+'Joint',{m_JointHandle:raw});
    }
    function destroyConstraint(id,key){
        const c=find('PhysicsJoint',id);
        if(!c||c.key!==key)return false;
        begin('DestroyJoint').id(id).send(0);dropJoint(c);
        return true;
    }
    function readConstraint(id){
        const c=joint(id),d=copy(c.definition);
        // These construction options are not retained by a live joint.
        // Reading a definition returns their type defaults.
        if(c.kind!==1){
            d.m_AutoAnchorA=d.m_AutoAnchorB=false;
            if(c.kind===0)d.m_AutoDistance=true;
            if(c.kind===3||c.kind===6)d.m_AutoAxis=true;
            const reply=begin('JointData').id(id).send(18);
            if(reply.word()!==c.kind)fail('Joint type changed');
            reply.id();reply.id();
            d.m_LocalAnchorA=reply.frame();d.m_LocalAnchorB=reply.frame();
            d.m_ForceThreshold=reply.real();d.m_TorqueThreshold=reply.real();
            d.m_TuningFrequency=reply.real();d.m_TuningDamping=reply.real();d.m_CollideConnected=reply.flag();
        }
        return d;
    }
    function readSettings(id,name){
        const c=joint(id),[i,spec,metrics]=definitions[name];
        if(c.name!==name)fail('Wrong joint type','ArgumentException');
        const r=begin('JointSettings').id(id).send(null);
        if(r.word()!==i)fail('Unexpected joint tag');
        const props={};
        for(const [type,...fields] of spec)for(const key of fields)props[key]=readValue(r,type);
        for(const [type,key] of metrics)props[key]=readValue(r,type);
        r.finish();return props;
    }
    function updateJoint(id,name,n,key,x){
        const c=joint(id);
        if(c.name!==name)fail('Wrong joint type','ArgumentException');
        const [type,...fields]=definitions[name][1][n];
        const prior=fields.length>1?readSettings(id,name):null;
        const p=begin('ConfigureJoint').id(id).word(n);
        for(const k of fields)writeValue(p,type,k===key?x:prior[k]);
        p.send(0);c.definition['m_'+key]=copy(x);
    }
    function forces(id){
        const r=begin('JointPose').id(id).send(5);
        return {ConstraintForce:r.point(),ConstraintTorque:r.real(),LinearSeparation:r.real(),AngularSeparation:r.real()*deg};
    }
    Object.assign(api,{
        PhysicsJoint_Destroy:destroyConstraint,
        PhysicsJoint_DestroyBatch:(ids,key)=>span(ids,id=>destroyConstraint(id,key)),
        PhysicsJoint_GetJointType:id=>joint(id).kind,
        PhysicsJoint_GetBodyA:id=>copy(joint(id).a.id),
        PhysicsJoint_GetBodyB:id=>copy(joint(id).b.id),
        PhysicsJoint_WakeBodies(id){begin('JointWake').id(id).send(0)}
    });
    for(const k of ['ConstraintForce','ConstraintTorque','LinearSeparation','AngularSeparation'])
        api['PhysicsJoint_GetCurrent'+k]=id=>forces(id)[k];
    const shared={LocalAnchorA:['JointAnchorA','frame'],LocalAnchorB:['JointAnchorB','frame'],
        ForceThreshold:['JointForceLimit','real'],TorqueThreshold:['JointTorqueLimit','real'],
        CollideConnected:['JointCollision','flag'],TuningFrequency:null,TuningDamping:null};
    for(const key of Object.keys(shared)){
        api['PhysicsJoint_Get'+key]=id=>readConstraint(id)['m_'+key];
        api['PhysicsJoint_Set'+key]=(id,x)=>{
            const c=joint(id),v=shared[key];
            if(v)begin(v[0]).id(id)[v[1]](x).send(0);
            else{
                const d=readConstraint(id);
                d['m_'+key]=x;
                begin('JointTuning').id(id).real(d.m_TuningFrequency).real(d.m_TuningDamping).send(0);
            }
            c.definition['m_'+key]=copy(x);
        };
    }
    for(const [name,[i,spec,metrics]] of Object.entries(definitions)){
        const prefix=name==='Ignore'?'IgnorePhysicsJoint_':name+'Joint_';
        const property=k=>k==='CurrentAngle'?'Angle':k.replace('AngleLimit','Limit');
        api[prefix+'Create']=(id,d)=>createConstraint(id,d,name);
        api[prefix+'ReadDefinition']=v=>{
            const id=v.m_JointHandle,d=readConstraint(id),current=readSettings(id,name);
            for(const [key,x] of Object.entries(current))if('m_'+key in d)d['m_'+key]=x;
            return d;
        };
        for(const [n,[, ...fields]] of spec.entries())for(const key of fields){
            api[prefix+'Get'+property(key)]=v=>readSettings(v.m_JointHandle,name)[key];
            api[prefix+'Set'+property(key)]=(v,x)=>updateJoint(v.m_JointHandle,name,n,key,x);
        }
        for(const [,key] of metrics)api[prefix+'Get'+property(key)]=v=>readSettings(v.m_JointHandle,name)[key];
        if(i===0||i===3||i===4||i===6)
            api[prefix+'GetCurrentSpring'+(i===4?'Torque':'Force')]=v=>begin('JointSpringReaction').id(v.m_JointHandle).send(1).real();
    }

    function result(values,allocator=1){
        const storage={$type:'$core2dData',values};
        return value('Scripting2D+PhysicsBuffer',{m_Buffer:storage,m_Size:values.length,m_Allocator:allocator});
    }
    function bufferItems(r,type,allocator){
        const values=[];
        while(r.remaining()){
            S.step();
            values.push(r.id(type));
        }
        return result(values,allocator);
    }
    function contactId(r){
        return value('PhysicsShape+ContactId',{m_IndexId:r.word()|0,m_WorldId:r.word(),m_GenerationId:r.word()|0,m_Padding:0});
    }
    function manifold(r){
        const normal=r.point(),rolling=r.real(),count=r.word(),points=value('PhysicsShape+ContactManifold+ManifoldPointArray',{});
        for(let i=0;i<2;i++){
            points['m_ContactInfo'+i]=i<count?value('PhysicsShape+ContactManifold+ManifoldPoint',{
                m_AnchorA:r.point(),m_AnchorB:r.point(),m_PointA:r.point(),m_PointB:r.point(),
                m_Separation:r.real(),m_NormalImpulse:r.real(),m_TangentImpulse:r.real(),m_TotalNormalImpulse:r.real(),
                m_NormalVelocity:r.real(),m_BaseSeparation:r.real(),m_Id:r.word(),m_Persisted:r.flag()
            }):S.zero('Unity.U2D.Physics.PhysicsShape+ContactManifold+ManifoldPoint');
        }
        return value('PhysicsShape+ContactManifold',{m_Normal:normal,m_RollingImpulse:rolling,m_PointCount:count,m_Points:points});
    }
    function contacts(r,allocator){
        const list=[];
        while(r.remaining()){
            S.step();
            list.push(value('PhysicsShape+Contact',{m_ContactId:contactId(r),m_ShapeA:r.id('PhysicsShape'),
                m_ShapeB:r.id('PhysicsShape'),m_Manifold:manifold(r)}));
        }
        return result(list,allocator);
    }
    function toIds(table,allocator){return result(Array.from(table.values(),x=>copy(x.id)),allocator)}
    Object.assign(api,{
        DisposeResultArray(ref){
            const a=S.get(ref);
            if(!a?.block)return;
            S.buffers.dispose(a);
            S.write(ref,a);
        },
        $array(ref,zero,stride){
            const b=S.get(ref),name='Unity.Collections.NativeArray`1';
            if(!b.m_Size)return S.zero(name);
            const lease=b.m_Buffer?.lease;
            if(lease){
                if(!lease.open)fail('DrawResults expired at the end of the callback','ObjectDisposedException');
                const x=S.buffers.borrow(b.m_Buffer.values,stride);
                lease.views.push(x.block);
                return x;
            }
            if(b.m_Buffer.$type==='$core2dSnapshot')return snapshotArray(b.m_Buffer,b.m_Allocator);
            let src=b.m_Buffer.values;
            // ToNativeArray<T> reinterprets a raw handle buffer in place.
            // Object values need the same single-field layout as T on read.
            if(stride===8&&src[0]?.$type==='Unity.U2D.Physics.PhysicsHandle'&&zero?.$type){
                const kind=zero.$type.slice('Unity.U2D.Physics.'.length);
                if(Object.prototype.hasOwnProperty.call(types,kind))src=src.map(h=>value(kind,{m_PhysicsHandle:copy(h)}));
            }
            return S.buffers.fromValues(name,b.m_Size,b.m_Allocator,zero,stride,src);
        },
        $view(ref,type){
            const b=S.get(ref),values=b.m_Buffer?.values||null;
            return {$type:type,$struct:true,values,first:0,length:b.m_Size,source:values};
        },
        PhysicsBody_GetShapes:(id,a)=>bufferItems(begin('BodyShapes').id(id).send(null),'PhysicsShape',a),
        PhysicsBody_GetJoints:(id,a)=>bufferItems(begin('BodyJoints').id(id).send(null),'PhysicsJoint',a),
        PhysicsShape_GetTriggerVisitors:(id,a)=>bufferItems(begin('SensorOverlaps').id(id).send(null),'PhysicsShape',a),
        PhysicsBody_GetContacts:(id,a)=>contacts(begin('BodyContacts').id(id).send(null),a),
        PhysicsShape_GetContacts:(id,a)=>contacts(begin('ShapeContacts').id(id).send(null),a),
        PhysicsWorld_GetWorlds(a){defaultWorld();return toIds(worlds,a)},
        PhysicsWorld_GetBodies:(id,a)=>toIds(world(id).bodies,a),
        PhysicsWorld_GetJoints:(id,a)=>toIds(world(id).joints,a)
    });

    const kindFlag=[32,64,256,128,512];
    const same=(a,b)=>a&&b&&a.m_Index1===b.m_Index1&&a.m_World0===b.m_World0&&a.m_Generation===b.m_Generation;
    function accepted(id,filter,ignore){
        if(ignore&&same(ignore.m_PhysicsHandle,id.m_PhysicsHandle))return false;
        const bits=filter.m_IgnoreFilter;
        if(!bits)return true;
        const f=shape(id);
        if(bits&(1<<(2-f.body.definition.m_BodyType)))return false;
        if(bits&(f.definition.m_IsTrigger?8:16))return false;
        return !(bits&kindFlag[f.kind]);
    }
    function startQuery(op,w,f,origin){
        return begin(op).world(w).wide(f.m_Categories.bitMask).wide(f.m_HitCategories.bitMask).point(origin);
    }
    function writePrimitive(p,name,g){
        if(name==='ShapeProxy')return writeProxy(p,g);
        if(name==='PolygonGeometry')return writeProxy(p,g,g.vertices);
        if(name==='Point')return p.word(1).real(0).point(v2());
        if(name==='CircleGeometry')return p.word(1).real(g.m_Radius).point(g.m_Center);
        if(name==='CapsuleGeometry')return p.word(2).real(g.m_Radius).point(g.m_Center1).point(g.m_Center2);
        if(name==='ChainSegmentGeometry')g=g.m_Segment;
        return p.word(2).real(0).point(g.m_Point1).point(g.m_Point2);
    }
    function overlap(w,name,x,origin,f,ignore,a,test){
        const list=[],seen=new Set(),arr=S.get(x);
        for(let i=0;i<arr.length;i++){
            const item=arr.values[arr.first+i];
            const p=startQuery(name==='AABB'?'OverlapBox':'OverlapProxy',w,f,name==='Point'?item:origin);
            if(name==='AABB')p.point(item.m_LowerBound).point(item.m_UpperBound);
            else writePrimitive(p,name,item);
            const r=p.send(null);
            while(r.remaining()){
                S.step();
                const shape=r.id('PhysicsShape'),index=shape.m_PhysicsHandle.m_Index1;
                if(seen.has(index)||!accepted(shape,f,ignore))continue;
                if(test)return true;
                seen.add(index);list.push(value('PhysicsQuery+WorldOverlapResult',{m_Shape:shape}));
            }
        }
        return test?false:result(list,a);
    }
    function hits(r,f,mode,ignore,a,scale=1){
        const list=[];
        while(r.remaining()){
            S.step();
            const id=r.id('PhysicsShape'),p=r.point(),normal=r.point(),fraction=r.real()*scale;
            if(!accepted(id,f,ignore))continue;
            const hit=value('PhysicsQuery+WorldCastResult',{m_Shape:id,m_Normal:normal,m_Point:p,m_Fraction:fraction});
            if(mode===0){
                if(!list.length||fraction<list[0].m_Fraction)list[0]=hit;
            }else list.push(hit);
        }
        if(mode===2)list.sort((a,b)=>a.m_Fraction-b.m_Fraction);
        return result(list,a);
    }
    for(const type of ['AABB','Point','ShapeProxy','CircleGeometry','CapsuleGeometry','PolygonGeometry','SegmentGeometry','ChainSegmentGeometry']){
        for(const test of [false,true]){
            const name='PhysicsWorld_'+(test?'Test':'')+'Overlap'+type;
            if(type==='AABB'||type==='Point')api[name]=(w,x,f,a)=>overlap(w,type,x,v2(),f,null,a,test);
            else if(type==='ShapeProxy')api[name]=(w,x,p,f,ignore,a)=>overlap(w,type,x,p,f,ignore,a,test);
            else api[name]=(w,x,p,f,a)=>overlap(w,type,x,p,f,null,a,test);
        }
    }
    Object.assign(api,{
        PhysicsWorld_CastRay(w,input,filter,mode,allocator){
            const d=input.m_Translation,k=input.m_MaxFraction;
            if(k<=0)return result([],allocator);
            const r=startQuery('CastRay',w,filter,input.m_Origin).point(v2(k*d.x,k*d.y)).send(null);
            return hits(r,filter,mode,null,allocator,k);
        },
        PhysicsWorld_CastShape(w,proxy,origin,delta,filter,mode,ignore,allocator){
            const p=startQuery('CastShape',w,filter,origin);
            return hits(writeProxy(p,proxy).point(delta).send(null),filter,mode,ignore,allocator);
        },
        PhysicsWorld_Explode(w,d){
            begin('Explosion').world(w).wide(d.m_HitCategories.bitMask).point(d.m_Position).real(d.m_Radius)
                .real(d.m_Falloff).real(d.m_ImpulsePerLength).send(0);
        }
    });

    api.PhysicsWorld_CastMover=(worldId,x)=>{
        const g=x.m_Geometry,t=x.m_Transform;
        const p=begin('MoveCharacter').world(worldId).frame(t).point(g.m_Center1).point(g.m_Center2)
            .real(g.m_Radius).point(x.m_TargetPosition).point(x.m_Velocity);
        for(const q of [x.m_OverlapFilter,x.m_CastFilter])
            p.wide(q.m_Categories.bitMask).wide(q.m_HitCategories.bitMask).word(q.m_IgnoreFilter);
        const r=p.word(x.m_MaxIterations).real(x.m_MoveTolerance).flag(x.m_CollisionResults).send(null);
        const transform=value('PhysicsTransform',{position:r.point(),rotation:copy(t.rotation)});
        const velocity=r.point(),collisions=[];
        while(r.remaining()){
            S.step();
            collisions.push(value('PhysicsShape+MoverCollision',{
                m_Shape:r.id('PhysicsShape'),m_Point:r.point(),m_Normal:r.point()
            }));
        }
        return value('PhysicsQuery+InternalWorldMoverResult',{transform,velocity,collisionResults:result(collisions,2)});
    };
    function afterStep(w){
        w.events=null;
        if(w.definition.m_EventGroupingAllowed&&w.groupCount){
            eventData(w,'Contacts');eventData(w,'Sensors');
        }
        const d=w.definition;
        w.writeTime=0;w.tweens=null;
        if(w.transformCount&&d.m_TransformWriteMode){
            const now=S.adapter.loadNow||Date.now,start=now();
            writeTransforms(w);
            w.writeTime=Math.max(0,now()-start);
        }
        if(d.m_AutoBodyUpdateCallbacks)callback(w,'BodyUpdate',true);
        if(d.m_AutoJointThresholdCallbacks&&findWorld(w.id)===w)callback(w,'JointThreshold',true);
    }
    function markGroup(w,a,b,start,isTrigger){
        if(!w.definition.m_EventGroupingAllowed||!w.groupCount)return true;
        const x=find('PhysicsShape',a)?.group?.m_GroupIndex,y=find('PhysicsShape',b)?.group?.m_GroupIndex;
        if(!x||!y)return true;
        if(!w.groupPairs)w.groupPairs=new Map();
        const key=(isTrigger?'t':'c')+(x>y?y+','+x:x+','+y);
        const count=w.groupPairs.get(key)||0;
        if(start)w.groupPairs.set(key,count+1);
        else if(count>1)w.groupPairs.set(key,count-1);
        else w.groupPairs.delete(key);
        return start?count===0:count<=1;
    }
    function eventData(w,op,end=false){
        const cache=w.events||(w.events={});
        if(cache[op])return cache[op][end?1:0];
        const batch=[[],[]],r=begin(op).world(w.id).send(null);
        while(r.remaining()){
            S.step();
            if(op==='BodyMoves')batch[0].push(value('PhysicsEvents+BodyUpdateEvent',{
                m_Body:r.id('PhysicsBody'),m_Transform:r.frame(),m_FellAsleep:r.flag(),m_UserData:0
            }));
            else if(op==='Impacts')batch[0].push(value('PhysicsEvents+ContactHitEvent',{
                m_ContactId:contactId(r),m_ShapeA:r.id('PhysicsShape'),m_ShapeB:r.id('PhysicsShape'),
                m_Point:r.point(),m_Normal:r.point(),m_ApproachSpeed:r.real()
            }));
            else if(op==='Thresholds')batch[0].push(value('PhysicsEvents+JointThresholdEvent',{m_Joint:r.id('PhysicsJoint'),m_UserData:0}));
            else{
                const sensor=op==='Sensors',start=r.flag(),c=sensor?null:contactId(r);
                const a=r.id('PhysicsShape'),b=r.id('PhysicsShape');
                const fields=sensor?{m_TriggerShape:a,m_VisitorShape:b}:{m_ShapeA:a,m_ShapeB:b,m_ContactId:c};
                fields[start?'m_FirstGroup':'m_LastGroup']=markGroup(w,a,b,start,sensor);
                const name=(sensor?'Trigger':'Contact')+(start?'Begin':'End');
                batch[start?0:1].push(value('PhysicsEvents+'+name+'Event',fields));
            }
        }
        cache[op]=batch;
        return batch[end?1:0];
    }
    function setGroup(id,group){
        const f=shape(id),w=f.parent;
        if(!group.m_GroupIndex||f.group?.m_GroupIndex)return false;
        w.groupCount=(w.groupCount||0)+1;
        f.group=copy(group);
    }
    Object.assign(api,{
        PhysicsWorld_GetEventGroupingAllowed:id=>world(id).definition.m_EventGroupingAllowed,
        PhysicsWorld_SetEventGroupingAllowed(id,x){const w=world(id);w.definition.m_EventGroupingAllowed=!!x;w.groupPairs?.clear()},
        PhysicsShape_SetPhysicsGroup:(id,g)=>{setGroup(id,g)},
        PhysicsShape_SetPhysicsGroupSpan:(ids,g)=>assignSpan(ids,g,setGroup,true),
        PhysicsShape_GetPhysicsGroup:id=>copy(shape(id).group||value('PhysicsWorld+PhysicsGroup',{m_GroupIndex:0}))
    });
    for(const [name,op] of Object.entries({BodyUpdate:'BodyMoves',TriggerBegin:'Sensors',TriggerEnd:'Sensors',
        ContactBegin:'Contacts',ContactEnd:'Contacts',ContactHit:'Impacts',JointThreshold:'Thresholds'})){
        api['PhysicsWorld_Get'+name+'Events']=id=>result(eventData(world(id),op,name.endsWith('End')));
    }

    const callbackTypes={
        BodyUpdate:{type:'PhysicsBody',fields:['m_Body'],op:'BodyMoves',single:true},
        JointThreshold:{type:'PhysicsJoint',fields:['m_Joint'],op:'Thresholds',single:true},
        Contact:{type:'PhysicsShape',fields:['m_ShapeA','m_ShapeB'],op:'Contacts'},
        Trigger:{type:'PhysicsShape',fields:['m_TriggerShape','m_VisitorShape'],op:'Sensors'}
    };
    function target(x){return x?.target?.$node?.dead?null:x?.target??null}
    function callback(w,name,deliver,allocator){
        const {type,fields,op,single}=callbackTypes[name],buffers={};
        for(const suffix of single?['']:['Begin','End']){
            const list=eventData(w,op,suffix==='End');
            const entries=[],kind=single?name:suffix;
            for(const event of list){
                S.step();
                if(findWorld(w.id)!==w)return;
                let matched=false;
                for(const field of fields){
                    // Re-check validity before each delivery. The first
                    // recipient can destroy the second body or its target.
                    const entry=find(type,event[field]);
                    const obj=target(entry)||target(entry?.chain);
                    if(!obj)continue;
                    if(deliver)dispatch('Send'+name+suffix+'Callback',[obj,S.ref([copy(event)],0)]);
                    else{matched=true;break}
                }
                if(matched)entries.push(value('PhysicsCallbacks+'+name+'CallbackTargets+'+name+suffix+'Target',
                    {['m_'+kind+'Event']:copy(event)}));
            }
            if(!deliver)buffers[kind[0].toLowerCase()+kind.slice(1)+'CallbackTargets']=result(entries,allocator);
            if(findWorld(w.id)!==w)return;
        }
        if(!deliver)return value('PhysicsCallbacks+Internal'+name+'CallbackTargets',buffers);
    }
    for(const name of Object.keys(callbackTypes)){
        api['PhysicsWorld_Send'+name+'Callbacks']=id=>callback(world(id),name,true);
        api['PhysicsWorld_Get'+name+'CallbackTargets']=(id,allocator)=>callback(world(id),name,false,allocator);
    }
    for(const type of Object.keys(types)){
        const set=(id,obj)=>{get(type,id).target=obj};
        api[type+'_SetCallbackTarget']=set;
        api[type+'_GetCallbackTarget']=id=>target(get(type,id));
        if(type==='PhysicsChain')continue;
        api[type+'_SetCallbackTargetSpan']=(ids,obj)=>updateRows(type,ids,obj,set,true);
    }
    api.PhysicsWorld_GetCallbackTargetCount=id=>{
        const seen=new Set(),w=world(id);
        if(target(w.writer))seen.add(target(w.writer));
        for(const type of Object.values(types))for(const x of w[type].values()){
            const obj=target(x);
            if(obj)seen.add(obj);
        }
        return seen.size;
    };
    for(const name of ['AutoBodyUpdateCallbacks','AutoJointThresholdCallbacks','TransformPlane','TransformPlaneCustom',
        'TransformWriteMode','TransformTweenMode','SyncInterpolation']){
        const key='m_'+name;
        api['PhysicsWorld_Get'+name]=id=>copy(world(id).definition[key]);
        api['PhysicsWorld_Set'+name]=(id,x)=>{
            const w=world(id),old=w.definition[key];
            w.definition[key]=copy(x);
            if(name==='TransformPlane'&&x!==old)signal('InvokeWorldTransformPlaneChangeEvent',w,old,x);
        };
    }
    function associated(b){
        return b?.transform?.$node&&!b.transform.$node.dead?b.transform:null;
    }
    function attach(b,t){
        if(!t&&!b.transform)return;
        const w=b.parent;
        w.transformCount=(w.transformCount||0)+Number(!!t)-Number(!!b.transform);
        b.transform=t;
    }
    function batchTransforms(batch,indices,array){
        const map=S.get(indices),used=new Set(),items=[];
        let parent,ok=true;
        span(batch,(row,index)=>{
            const b=find('PhysicsBody',row.m_PhysicsBody);
            if(!b||!ok)return;
            const t=associated(b);
            if(!t||used.has(t.$node)||(parent&&parent!==b.parent)){ok=false;return}
            parent=b.parent;
            used.add(t.$node);
            items.push([index,t]);
        });
        // Validate the whole batch first. No job or pose write is allowed
        // after a missing, repeated or foreign transform in a valid row.
        if(!ok||items.length>map.length)return -1;
        for(let i=0;i<items.length;i++){
            S.put(map.values,map.first+i,items[i][0]);
            S.transformJobs.array('Add',array,[items[i][1]]);
        }
        return items.length;
    }
    const tweenKind='PhysicsBody+TransformWriteTween';
    function tweenPose(w,row,mode,elapsed=0){
        const d=w.definition,plane=d.m_TransformPlane;
        const custom=S.ref([d.m_TransformPlaneCustom],0),fast=d.m_TransformWriteMode===1;
        const frame=row.m_PhysicsTransform;
        if(mode===0){
            const angle=api.PhysicsRotate_GetAngle(frame.rotation);
            const p=dispatch('ToPosition3D',[frame.position,row.m_PositionFrom,plane,custom]);
            const q=fast?dispatch('ToRotationFast3D',[angle,plane,custom]):
                dispatch('ToRotationSlow3D',[angle,row.m_RotationFrom,plane,custom]);
            return {p,q};
        }
        // Keep interpolation, swizzles, non-planar rotation and extrapolation
        // in the installed module's managed TransformWriteTween methods.
        const box=[null,null],args=[S.ref([row],0),plane,custom];
        if(mode===1)args.push(fast);
        args.push(elapsed,S.ref(box,0),S.ref(box,1));
        dispatch(mode===1?'GetInterpolatedPose':'GetExtrapolatedPose',args);
        return {p:box[0],q:box[1]};
    }
    function tweenRows(w){
        const rows=[];
        for(const update of eventData(w,'BodyMoves')){
            const b=find('PhysicsBody',update.m_Body),t=associated(b);
            if(!t||b.definition.m_TransformWriteMode===3)continue;
            const f=update.m_Transform;
            if(!finite(f.position)||!api.PhysicsRotate_IsValid(f.rotation))continue;
            const mode=b.definition.m_TransformWriteMode||0;
            const current=S.unityWorld(t.$node,false);
            let depth=0;
            for(let n=t.$node;n.parent&&S.map[n.parent];n=S.map[n.parent])depth++;
            const state=mode===2?pose(b.id):null;
            const row=value(tweenKind,{
                m_Body:copy(b.id),m_TransformWriteMode:mode,m_PhysicsTransform:copy(f),
                m_TransformId:S.entityId(t),m_TransformDepth:depth,
                m_LinearVelocity:state?.m_LinearVelocity||v2(),m_AngularVelocity:state?.m_AngularVelocity||0,
                m_PositionFrom:copy(current.p),m_RotationFrom:copy(current.q)
            });
            rows.push(row);
        }
        // Moving a parent first preserves the child's absolute body pose.
        if(w.definition.m_TransformTweenMode===2)rows.sort((a,b)=>a.m_TransformDepth-b.m_TransformDepth);
        return rows;
    }
    function writeRows(w,rows,render,alpha=1,dt=0,sync=false){
        const writes=[];
        for(const row of rows){
            const b=find('PhysicsBody',row.m_Body),t=associated(b);
            if(!t||!row.m_PhysicsTransform||row.m_TransformWriteMode===3)continue;
            const kind=row.m_TransformWriteMode;
            if(render&&(kind===0||sync&&kind!==1))continue;
            const {p,q}=tweenPose(w,row,render?kind:0,kind===1?alpha:dt);
            if(!finite(p)||!Number.isFinite(p.z??0)||!q)continue;
            if(!render&&kind===2){
                row.m_PositionFrom=copy(p);row.m_RotationFrom=copy(q);
            }
            writes.push({node:t.$node,depth:row.m_TransformDepth,p,q});
        }
        if(w.definition.m_TransformTweenMode!==2)writes.sort((a,b)=>a.depth-b.depth);
        for(const {node,p,q} of writes)if(!node.dead)poseWrite(node,p,q,false);
    }
    function customWriter(w,rows,render,alpha=1,dt=0){
        const receiver=target(w.writer),contract='Unity.U2D.Physics.PhysicsCallbacks+ITransformWriteCallback';
        const key=render?'OnTransformTweenWrite':'OnTransformWrite';
        const method=receiver&&S.doc.types?.$callbacks?.[receiver.$type]?.[contract]?.[key];
        if(!Number.isInteger(method)||!rows.length)return;
        const data=S.buffers.fromValues('Unity.Collections.NativeArray`1',rows.length,2,
            S.zero('Unity.U2D.Physics.'+tweenKind),hooks.TweenSize,rows);
        try{
            const d=w.definition,event=value('PhysicsEvents+'+(render?'TransformTweenWriteEvent':'TransformWriteEvent'),{
                m_World:copy(w.id),m_TransformPlane:d.m_TransformPlane,
                m_TransfomPlaneCustom:copy(d.m_TransformPlaneCustom),m_TransformWriteTweens:data
            });
            if(render){
                event.m_InterpolationTime=alpha;event.m_ExtrapolationTime=dt;
            }else{
                event.m_SimulationType=d.m_SimulationType;event.m_TransformTweenMode=d.m_TransformTweenMode;
            }
            S.run(method,[receiver,event]);
            for(let i=0;i<rows.length;i++)rows[i]=S.buffers.get(data,i);
        }finally{S.buffers.dispose(data)}
    }
    function writeTransforms(w){
        const d=w.definition,rows=tweenRows(w);
        if(d.m_TransformWriteMode===3)customWriter(w,rows,false);
        else writeRows(w,rows,false);
        w.tweens=d.m_SimulationType===0&&d.m_TransformTweenMode?rows:[];
    }
    function tickTweens(accumulator,period,sync){
        const alpha=sync||!period?1:Math.min(1,accumulator/period);
        for(const w of Array.from(worlds.values())){
            const rows=w.tweens,d=w.definition;
            if(!rows?.length||!d.m_TransformWriteMode||!d.m_TransformTweenMode||d.m_SimulationType===1||
                (sync&&!d.m_SyncInterpolation)||findWorld(w.id)!==w)continue;
            if(d.m_TransformTweenMode===3)customWriter(w,rows,true,alpha,accumulator);
            else writeRows(w,rows,true,alpha,accumulator,sync);
        }
    }
    Object.assign(api,{
        $beforeFixed:()=>tickTweens(0,0,true),
        $tween:(left,period)=>tickTweens(left,period,false),
        PhysicsWorld_SetTransformWriteCallbackTarget(id,obj){world(id).writer={target:obj}},
        PhysicsWorld_GetTransformWriteCallbackTarget:id=>target(world(id).writer),
        PhysicsWorld_SetTransformWriteTweens(id,items){
            const rows=[];span(items,row=>rows.push(copy(row)));
            world(id).tweens=rows;
        },
        PhysicsWorld_ClearTransformWriteTweens(id){world(id).tweens=[]},
        PhysicsWorld_GetTransformWriteTweens:id=>result((world(id).tweens||[]).map(x=>copy(x)),2)
    });
    Object.assign(api,{
        PhysicsBody_SetTransformObject:(id,t)=>attach(body(id),t),
        PhysicsBody_GetTransformObject:id=>associated(body(id)),
        PhysicsBody_SetTransformWriteMode(id,mode){body(id).definition.m_TransformWriteMode=mode},
        PhysicsBody_GetTransformWriteMode:id=>body(id).definition.m_TransformWriteMode,
        PhysicsBody_GetBatchTransformObjects:batchTransforms,
        PhysicsWorld_SetTransform:(t,p,q,notify)=>poseWrite(t.$node,S.get(p),S.get(q),notify),
        PhysicsWorld_SetTransformAccess(access,p,q,notify){
            S.transformJobs.access('SetPositionAndRotation',access,[S.get(p),S.get(q)]);
            if(!notify)rememberWrite(S.get(access).view.value.$node);
        }
    });
    // Unity reports rejected rows. Never partially apply two parallel
    // spans with different lengths, including spans sliced at nonzero offsets.
    function updateRows(type,ids,values,visit,broadcast=false){
        const a=S.get(ids),b=S.get(values);
        if(!broadcast&&a.length!==b.length)return a.length;
        let ignored=0;
        span(a,(id,i)=>{
            const item=find(type,id);
            if(!item||visit(id,broadcast?b:b.values[b.first+i],item)===false)ignored++;
        });
        return ignored;
    }
    function countAllowed(count){
        if(!Number.isInteger(count)||count<0||count>1000000)range('Invalid batch size');
    }
    const handleSlots=[],unused=[];
    function nextHandle(){
        const index=unused.length?unused.pop():handleSlots.length;
        const generation=((handleSlots[index]?.generation||0)%65535)+1;
        handleSlots[index]={generation,live:true};
        return value('PhysicsHandle',{m_Index1:index+1,m_World0:65535,m_Generation:generation});
    }
    function validHandle(h){
        const slot=handleSlots[h?.m_Index1-1];
        return !!slot&&slot.live&&h.m_World0===65535&&slot.generation===h.m_Generation;
    }
    function createBodies(worldId,definitions,count,owner,key,allocator){
        countAllowed(count);
        reserveObjects(count);
        const src=S.get(definitions),ids=[];
        if(src.length!==1&&src.length!==count)fail('Expected one definition per body','ArgumentException');
        if(owner&&!key)fail('Owned bodies require a key','ArgumentException');
        try{
            for(let i=0;i<count;i++){
                S.step();
                const id=newBody(worldId,src.values[src.first+(src.length===1?0:i)]);
                ids.push(id);
                if(owner){
                    const b=body(id);b.owner=owner;b.key=key;
                }
            }
        }catch(error){
            for(const id of ids)removeBody(id,owner?key:0);
            throw error;
        }
        return result(ids,allocator);
    }
    function snapshots(ids,allocator,velocities){
        const out=[];
        span(ids,id=>{
            const b=find('PhysicsBody',id);
            const name=velocities?'PhysicsBody+BatchVelocity':'PhysicsBody+BatchTransform';
            if(!b){out.push(S.zero('Unity.U2D.Physics.'+name));return}
            const state=pose(id);
            const data=velocities?{m_LinearVelocity:state.m_LinearVelocity,m_AngularVelocity:state.m_AngularVelocity,
                m_UseLinearVelocity:true,m_UseAngularVelocity:true}:
                {m_PhysicsTransform:state.m_Transform,m_UsePosition:true,m_UseRotation:true};
            out.push(value(name,{m_PhysicsBody:copy(id),...data}));
        });
        return result(out,allocator);
    }
    function setEvents(id,kind,flag){
        const b=body(id);
        begin('Body'+kind).id(id).flag(flag).send(0);
        for(const f of b.fixtures)f.definition['m_'+kind]=!!flag;
    }
    function currentContact(name,x){
        return begin(name).word(x.m_IndexId).word(x.m_WorldId).word(x.m_GenerationId);
    }
    function totals(){
        defaultWorld();
        const all={};
        for(const w of worlds.values()){
            const v=counters(w.id);
            for(const k of Object.keys(v))if(k.startsWith('m_'))all[k]=(all[k]||0)+v[k];
        }
        return value('PhysicsWorld+WorldCounters',all);
    }
    function owners(id,array){
        const w=world(id),seen=new Set();
        for(const kind of Object.values(types))for(const entry of w[kind].values()){
            const obj=entry.owner,n=obj?.$node;
            if(n&&!n.dead&&obj.$type!=='GameObject'&&!seen.has(n)){
                S.transformJobs.array('Add',array,[S.component(n,'Transform')]);seen.add(n);
            }
        }
    }
    Object.assign(api,{
        PhysicsHandle_Create:nextHandle,
        PhysicsHandle_CreateBatch(count,allocator){
            countAllowed(count);
            const list=[];
            for(let i=0;i<count;i++){S.step();list.push(nextHandle())}
            return result(list,allocator);
        },
        PhysicsHandle_DestroyBatch:list=>span(list,h=>{
            if(!validHandle(h))return;
            const index=h.m_Index1-1;
            handleSlots[index].live=false;unused.push(index);
        }),
        PhysicsHandle_IsValid:validHandle,
        PhysicsBody_CreateBatch:createBodies,
        PhysicsBody_GetBatchVelocity:(ids,a)=>snapshots(ids,a,true),
        PhysicsBody_GetBatchTransform:(ids,a)=>snapshots(ids,a,false),
        PhysicsBody_SetContactEvents:(id,x)=>setEvents(id,'ContactEvents',x),
        PhysicsBody_SetHitEvents:(id,x)=>setEvents(id,'HitEvents',x),
        PhysicsBody_SetTotalForce:(id,x)=>{begin('SetTotalForce').id(id).point(x).send(0)},
        PhysicsBody_SetTotalTorque:(id,x)=>{begin('SetTotalTorque').id(id).real(x).send(0)},
        PhysicsContactId_IsValid:x=>currentContact('HasContact',x).send(1).flag(),
        PhysicsContactId_GetContact:x=>contacts(currentContact('ContactData',x).send(null),1).m_Buffer.values[0],
        PhysicsWorld_GetBounds:id=>readBox(begin('WorldBounds').world(id).send(4)),
        PhysicsWorld_GetStateHash:id=>begin('WorldChecksum').world(id).send(2).wide(),
        PhysicsWorld_GetGlobalCounters:totals,
        PhysicsWorld_GetOwnedTransforms:owners,
        PhysicsWorld_GetBodyUpdateUserData(id,owner,allocator){
            const rows=eventData(world(id),'BodyMoves').map(event=>{
                const current=find('PhysicsBody',event.m_Body);
                return copy(current?.[owner?'ownerData':'user']||S.zero('Unity.U2D.Physics.PhysicsUserData'));
            });
            return result(rows,allocator);
        }
    });
    for(const type of Object.keys(types))for(const all of [false,true]){
        if(type==='PhysicsChain')continue;
        const suffix=all?'SpanAll':'Span';
        api[type+'_SetUserData'+suffix]=(ids,data)=>
            updateRows(type,ids,data,(id,x,item)=>{item.user=copy(x)},all);
        api[type+'_SetOwnerUserData'+suffix]=(ids,data,key)=>{
            updateRows(type,ids,data,(id,x,item)=>{if(item.key===key)item.ownerData=copy(x)},all);
        };
    }
    function pairGeom(p,kind,g,t){
        p.frame(t).flag(kind===4);
        if(kind===4)return p.point(g.m_Ghost1).point(g.m_Segment.m_Point1).point(g.m_Segment.m_Point2).point(g.m_Ghost2);
        return geometry(p,kind,g);
    }
    function compareGeometry(ka,a,x,kb,b,y){
        const p=begin('PairManifold');
        pairGeom(p,ka,a,x);pairGeom(p,kb,b,y);
        return manifold(p.send(null));
    }
    const pairTypes=[...kindNames,'ChainSegment'];
    for(let i=0;i<5;i++)for(let j=0;j<4;j++){
        if((i===2||i===4)&&j===2)continue;
        api['PhysicsQuery_'+pairTypes[i]+'And'+pairTypes[j]]=(a,x,b,y)=>compareGeometry(i,a,x,j,b,y);
    }
    function pairProxies(op,v){
        const p=begin(op);
        writeProxy(p,v.m_ShapeProxyA);
        return writeProxy(p,v.m_ShapeProxyB);
    }
    function writeSweep(p,s){
        return p.point(s.m_LocalCOM).point(s.m_PositionStart).point(s.m_PositionEnd)
            .rotation(s.m_RotationStart).rotation(s.m_RotationEnd);
    }
    Object.assign(api,{
        PhysicsPlane_IsValid:p=>finite(p.normal)&&normalized(p.normal)&&Number.isFinite(p.offset),
        PhysicsPlane_GetSeparation:(p,v)=>Math.fround(Math.fround(Math.fround(p.normal.x*v.x)+Math.fround(p.normal.y*v.y))-p.offset),
        PhysicsQuery_ShapeAndShape(a,x,b,y){
            return compareGeometry(shape(a).kind,shapeGeometry(a),x,shape(b).kind,shapeGeometry(b),y);
        },
        PhysicsQuery_CastShapes(v){
            const p=pairProxies('PairCast',v).frame(v.m_TransformA).frame(v.m_TransformB);
            return rawCast(p.point(v.m_TranslationB).real(v.m_MaxFraction).flag(v.m_CanEncroach).send(7));
        },
        PhysicsQuery_SegmentDistance(a,x,b,y){
            const r=begin('LineDistance').frame(x).frame(y).point(a.m_Point1).point(a.m_Point2).point(b.m_Point1).point(b.m_Point2).send(7);
            return value('PhysicsQuery+SegmentDistanceResult',{m_Closest1:r.point(),m_Closest2:r.point(),
                m_Fraction1:r.real(),m_Fraction2:r.real(),m_SqrDistance:r.real()});
        },
        PhysicsQuery_ShapeDistance(v){
            const r=pairProxies('ProxyDistance',v).frame(v.m_TransformA).frame(v.m_TransformB).flag(v.m_UseRadii).send(9);
            return value('PhysicsQuery+DistanceResult',{m_PointA:r.point(),m_PointB:r.point(),m_Normal:r.point(),
                m_Distance:r.real(),m_Iterations:r.word(),m_SimplexCount:r.word()});
        },
        PhysicsQuery_ShapeTimeOfImpact(v){
            const p=pairProxies('TimeOfImpact',v);
            writeSweep(p,v.m_ShapeSweepA);
            const r=writeSweep(p,v.m_ShapeSweepB).real(v.m_MaxFraction).send(6);
            return value('PhysicsQuery+TimeOfImpactResult',{m_ImpactState:r.word(),m_Point:r.point(),
                m_Normal:r.point(),m_Fraction:r.real()});
        }
    });
    // A translated program has a single VM thread. Preserve the requested
    // setting for managed readers. Native process-wide allocation and solver
    // reentry guards are independent of Unity's worker-thread preference.
    const initialLocks=api.PhysicsGlobal_GetSafetyLocksEnabled;
    let safetyLocks;
    api.PhysicsGlobal_GetSafetyLocksEnabled=()=>safetyLocks??!!initialLocks?.();
    api.PhysicsGlobal_SetSafetyLocksEnabled=enabled=>{safetyLocks=!!enabled};
    let coreSettings;
    function settingsObject(){
        if(coreSettings!==undefined)return coreSettings;
        if(!config.$project)return coreSettings=null;
        const settings=S.decode(config.$project);
        coreSettings=settings;
        settings.$asset=true;
        settings.name='PhysicsCoreSettings2D';
        const names=settings.m_PhysicsLayerNames;
        if(names)dispatch('LayerNames',[names]);
        return settings;
    }
    function setInput(a,native){
        const src=S.get(a);
        const values=native?S.buffers.toArray(src):src.values?.slice(src.first,src.first+src.length)||[];
        return result(values);
    }
    Object.assign(api,{
        $input:setInput,
        $dispose(ref){
            const b=S.get(ref);
            b.m_Buffer=null;b.m_Size=0;b.m_Allocator=1;
        },
        $item(ref,index,type){
            const b=S.get(ref);
            if(index<0||index>=b.m_Size)range('Physics buffer index');
            const item=b.m_Buffer.values[index];
            if(!type)return copy(item);
            const target=S.resources.call('EntityIdToObject',item);
            return target&&S.matches(target,type)?target:null;
        },
        PhysicsGlobal_GetPhysicsCoreSettings:settingsObject,
        PhysicsGlobal_GetObject:id=>S.resources.call('EntityIdToObject',id),

    });
    function createShapes(id,buffer,kind,d,owner,key,allocator){
        const ids=[];
        if(owner&&!key)fail('Owned shapes require a key','ArgumentException');
        const b=body(id);
        const data=buffer.m_Buffer?.values;
        if(!data&&buffer.m_Size!==0)fail('Invalid geometry buffer');
        reserveObjects(buffer.m_Size);
        try{
            for(let i=0;i<buffer.m_Size;i++){
                S.step();
                const handle=addShape(id,kind,data[i],d);
                ids.push(handle);
                if(owner){
                    const item=shape(handle);item.owner=owner;item.key=key;
                }
            }
        }catch(error){
            for(const handle of ids)removeShape(handle,false,owner?key:0);
            if(d.m_StartMassUpdate)api.PhysicsBody_ApplyMassFromShapes(b.id);
            throw error;
        }
        return result(ids,allocator);
    }
    api.PhysicsShape_CreateShapeBatch=createShapes;
    function emptyPolygon(){
        return value('PolygonGeometry',{vertices:rawPoints([]),normals:rawPoints([]),m_Centroid:v2(),m_Radius:0,m_Count:0});
    }
    function mapHull(verts,radius,matrix){
        if(!validRadius(radius))return emptyPolygon();
        return polygon(verts.map(v=>S.values.call('Matrix4x4','MultiplyPoint3x4',matrix,[{x:v.x,y:v.y,z:0}])),radius);
    }
    function matrixPolygon(g,matrix,scaleRadius,back){
        const m=back?S.values.call('Matrix4x4','get_inverse',matrix,[]):matrix;
        let radius=g.m_Radius;
        if(scaleRadius&&radius!==0){
            const scale=S.values.call('Matrix4x4','get_lossyScale',matrix,[]);
            const max=Math.max(Math.abs(scale.x),Math.abs(scale.y));
            if(!max)return emptyPolygon();
            radius=back?radius/max:radius*max;
        }
        return mapHull(pointsOf(g.vertices,g.m_Count),radius,m);
    }
    api.PolygonGeometry_Create_WithMatrix=(verts,r,t)=>{
        const points=[];
        span(verts,p=>points.push(p));
        return mapHull(points,r,t);
    };
    for(const inverse of [false,true]){
        const name='PolygonGeometry_'+(inverse?'InverseTransform':'Transform');
        api[name+'_WithMatrix']=(g,m,scale)=>matrixPolygon(g,m,scale,inverse);
        api[name+'Span_WithMatrix']=(src,m,scale)=>{
            const vals=S.get(src);
            span(vals,(g,i)=>S.put(vals.values,vals.first+i,matrixPolygon(g,m,scale,inverse)));
        };
    }
    function edgeGeometry(p,a,b,q,chainId=-1){
        return value('ChainSegmentGeometry',{m_Ghost1:copy(p),m_Ghost2:copy(q),m_ChainId:chainId,
            m_Segment:value('SegmentGeometry',{m_Point1:copy(a),m_Point2:copy(b)})});
    }
    function chainPoints(source,t){
        const points=[];
        span(source,p=>points.push(t?api.PhysicsTransform_TransformPoint(t,p):copy(p)));
        return points;
    }
    function validChain(points,loop){
        if(points.length<4)return false;
        for(let i=1;i<points.length;i++)if(!line(points[i-1],points[i]))return false;
        // The final wrap may be short or duplicate the first point.
        // Unity still exposes that segment, its index and both ghosts.
        return true;
    }
    function segments(vertices,t,loop){
        const p=chainPoints(vertices,t),n=p.length;
        if(!validChain(p,loop))fail('Expected four or more separated chain vertices','ArgumentException');
        const list=[];
        // The ends of an open chain only determine adjacent normals.
        for(let i=loop?0:1;i<(loop?n:n-2);i++){
            list.push(edgeGeometry(p[(i+n-1)%n],p[i],p[(i+1)%n],p[(i+2)%n]));
        }
        return list;
    }
    function chainBox(points){
        const lo=v2(Infinity,Infinity),hi=v2(-Infinity,-Infinity);
        for(const v of points){
            lo.x=Math.min(lo.x,v.x);lo.y=Math.min(lo.y,v.y);
            hi.x=Math.max(hi.x,v.x);hi.y=Math.max(hi.y,v.y);
        }
        if(!points.length)return value('PhysicsAABB',{m_LowerBound:v2(),m_UpperBound:v2()});
        return value('PhysicsAABB',{m_LowerBound:lo,m_UpperBound:hi});
    }
    function paths(source){
        const p=chainPoints(source),values=[];
        for(let i=1;i<p.length;i++)values.push(value('SegmentGeometry',{m_Point1:p[i-1],m_Point2:p[i]}));
        return values;
    }
    function closestPath(parts,point,fn,outRef){
        let best=Infinity,found=null,answer=point;
        for(const entry of parts){
            const p=fn(entry,point),dx=p.x-point.x,dy=p.y-point.y,d=dx*dx+dy*dy;
            if(d<best){best=d;found=entry;answer=p}
        }
        if(outRef)S.write(outRef,found?copy(found.id):nullable('PhysicsShape'));
        return copy(answer);
    }
    function castPath(parts,input,fn,outRef){
        let result=null,found=null;
        for(const entry of parts){
            const hit=fn(entry,input);
            if(hit.m_IsValid&&(!result||hit.m_Fraction<result.m_Fraction)){result=hit;found=entry}
        }
        if(outRef)S.write(outRef,found?copy(found.id):nullable('PhysicsShape'));
        return result||value('PhysicsQuery+CastResult',{m_Point:v2(),m_Normal:v2(),m_IsValid:false,m_Fraction:0,m_Iterations:0});
    }
    let nextChain=0;
    const chain=id=>get('PhysicsChain',id);
    function createChain(id,v,d){
        const b=body(id),w=b.parent,rows=segments(v,null,d.m_IsLoop);
        reserveObjects(rows.length+1);
        const handle=value('PhysicsChain',{m_PhysicsHandle:value('PhysicsHandle',{
            m_Index1:++nextChain,m_World0:id.m_PhysicsHandle.m_World0,m_Generation:w.id.m_Generation
        })});
        const c=track('PhysicsChain',w,handle,d);
        c.body=b;c.edges=[];
        if(!b.chains)b.chains=new Set();
        b.chains.add(c);
        const def={...api.PhysicsShape_GetDefaultDefinition(true),surfaceMaterial:d.m_SurfaceMaterial,contactFilter:d.m_ContactFilter,
            m_IsTrigger:false,m_Density:0,m_StartMassUpdate:false,m_TriggerEvents:d.m_TriggerEvents};
        try{
            for(const row of rows){
                const closing=d.m_IsLoop&&c.edges.length===rows.length-1;
                const entry=shape(addShape(id,4,row,def,closing));
                entry.chain=c;
                c.edges.push(entry);
            }
        }catch(error){
            destroyChain(handle,0);
            throw error;
        }
        return handle;
    }
    function destroyChain(id,key){
        const c=find('PhysicsChain',id);
        if(!c||c.key!==key)return false;
        for(const entry of c.edges){
            entry.chain=null;
            removeShape(entry.id,false,entry.key);
        }
        c.body.chains.delete(c);
        c.parent.chains.delete(id.m_PhysicsHandle.m_Index1);
        return true;
    }
    Object.assign(api,{
        ChainSegmentGeometry_CreateSegments:(v,t,loop,a)=>result(segments(v,t,loop),a),
        ChainSegmentGeometry_UpdateSegments(output,v,t,loop){
            const rows=segments(v,t,loop),target=S.get(output);
            if(rows.length!==target.length)fail('Chain segment count mismatch','ArgumentException');
            for(let i=0;i<rows.length;i++)S.put(target.values,target.first+i,rows[i]);
        },
        ChainSegmentGeometry_IsValid:g=>finite(g.m_Ghost1)&&finite(g.m_Ghost2)&&api.SegmentGeometry_IsValid(g.m_Segment),
        ChainSegmentGeometry_CalculateAABB:(g,t)=>api.SegmentGeometry_CalculateAABB(g.m_Segment,t),
        ChainSegmentGeometry_ClosestPoint:(g,p)=>api.SegmentGeometry_ClosestPoint(g.m_Segment,p),
        ChainSegmentGeometry_CastRay:(g,r,side)=>api.SegmentGeometry_CastRay(g.m_Segment,r,side),
        ChainSegmentGeometry_CastShape:(g,r)=>api.SegmentGeometry_CastShape(g.m_Segment,r),
        ChainGeometry_IsValid:v=>validChain(chainPoints(v),false),
        ChainGeometry_CalculateAABB:(v,t)=>chainBox(chainPoints(v,t)),
        ChainGeometry_ClosestPoint:(v,p)=>closestPath(paths(v),p,api.SegmentGeometry_ClosestPoint),
        ChainGeometry_CastRay:(v,r,side)=>castPath(paths(v),r,(g,x)=>api.SegmentGeometry_CastRay(g,x,side)),
        ChainGeometry_CastShape:(v,r)=>castPath(paths(v),r,api.SegmentGeometry_CastShape),
        PhysicsShape_IsChainSegmentShape:id=>shape(id).kind===4,
        PhysicsShape_GetChain:id=>copy(shape(id).chain?.id||nullable('PhysicsChain')),
        PhysicsChain_Create:createChain,
        PhysicsChain_Destroy:destroyChain,
        PhysicsChain_UpdateVertices(id,v,loop){
            const c=chain(id),rows=segments(v,null,loop);
            if(rows.length!==c.edges.length||!!loop!==!!c.definition.m_IsLoop)return;
            rows.forEach((row,i)=>geometry(begin('SetGeometry').id(c.edges[i].id),4,row,loop&&i===rows.length-1).send(0));
        },
        PhysicsChain_GetBody:id=>copy(chain(id).body.id),
        PhysicsChain_GetSegmentCount:id=>chain(id).edges.length,
        PhysicsChain_GetSegments:(id,a)=>result(chain(id).edges.map(x=>copy(x.id)),a),
        PhysicsChain_GetSegmentIndex(id,s){
            const c=chain(id),f=find('PhysicsShape',s);
            return f?c.edges.indexOf(f):-1;
        },
        PhysicsChain_CalculateAABB(id){
            const points=[];
            for(const entry of chain(id).edges){
                const box=api.PhysicsShape_CalculateAABB(entry.id);
                points.push(box.m_LowerBound,box.m_UpperBound);
            }
            return chainBox(points);
        },
        PhysicsChain_ClosestPoint:(id,p,ref)=>closestPath(chain(id).edges,p,(f,x)=>api.PhysicsShape_ClosestPoint(f.id,x),ref),
        PhysicsChain_CastRay:(id,input,ref)=>castPath(chain(id).edges,input,(f,x)=>shapeCast(f.id,x,true),ref),
        PhysicsChain_CastShape:(id,input,ref)=>castPath(chain(id).edges,input,(f,x)=>shapeCast(f.id,x,false),ref)
    });
    for(const name of ['Friction','Bounciness','FrictionMixing','BouncinessMixing']){
        const key='m_'+name;
        api['PhysicsChain_Get'+name]=id=>chain(id).definition.m_SurfaceMaterial[key];
        api['PhysicsChain_Set'+name]=(id,x)=>{
            const c=chain(id);
            for(const f of c.edges)setMaterial(f.id,{...f.definition.surfaceMaterial,[key]:x});
            c.definition.m_SurfaceMaterial[key]=x;
        };
    }
    const composers=new Map();
    let composerId=0;
    function composition(x){
        const c=composers.get(x?.m_Index1);
        return c&&c.id.m_Generation===x.m_Generation?c:null;
    }
    const composer=x=>composition(x)||fail('Invalid physics composer');
    const rangeInt=(start,length)=>({$type:'RangeInt',$struct:true,start,length});
    function composeContour(type,g,stride){
        if(type===3)return pointsOf(g.vertices,g.m_Count);
        if(type!==0&&type!==1)return [];
        const count=Math.max(4,Math.ceil(1/Math.max(.01,Math.min(1,stride||.06))));
        const list=[],r=g.m_Radius;
        function arc(p,angle,step,n){
            for(let i=0;i<n;i++){
                const a=angle+i*step;
                list.push(v2(p.x+r*Math.cos(a),p.y+r*Math.sin(a)));
            }
        }
        if(type===0)arc(g.m_Center,0,2*pi/count,count);
        else{
            const a=g.m_Center1,b=g.m_Center2;
            const direction=Math.atan2(b.y-a.y,b.x-a.x),half=Math.ceil(count/2);
            arc(a,direction+pi*.5,pi/half,half+1);
            arc(b,direction-pi*.5,pi/half,half+1);
        }
        return list;
    }
    function composerLayer(id,layer){
        const c=composer(id),buffer=layer.m_DataBuffer,src=buffer.m_Buffer?.values||[];
        if(buffer.m_Size!==src.length)fail('Invalid layer data');
        if(layer.m_Operation<0||layer.m_Operation>3)range('Composer operation');
        const paths=[],frame=layer.m_Transform;
        function append(points){
            if(points.length<3)return;
            const path=points.map(p=>api.PhysicsTransform_TransformPoint(frame,p));
            if(layer.m_ReverseWinding)path.reverse();
            paths.push(path);
        }
        if(layer.m_LayerType===2)append(src);
        else for(const g of src){
            S.step();
            if(layer.m_LayerType===1){
                const item=find('PhysicsShape',g);
                if(item&&item.kind!==2&&item.kind!==4)
                    append(composeContour(item.kind,shapeGeometry(g,item.kind),layer.m_CurveStride));
            }else append(composeContour(layer.m_GeometryType,g,layer.m_CurveStride));
        }
        if(!paths.length)return value('PhysicsComposer+LayerHandle',{m_Composer:0,m_IndexId:0,m_Revision:0});
        const h=value('PhysicsComposer+LayerHandle',{m_Composer:id.m_Index1,m_IndexId:++c.cursor,m_Revision:id.m_Generation});
        c.layers.set(h.m_IndexId,{id:copy(h),order:layer.m_Order,op:layer.m_Operation,paths});
        return h;
    }
    function compose(id,scale,radius,allocator,kind){
        return tessellate(composer(id),scale,radius,allocator,kind);
    }
    function tessellate(c,scale,radius,allocator,kind){
        const chains=kind==='chains',hulls=kind==='hulls';
        const layers=Array.from(c.layers.values()).sort((a,b)=>a.order-b.order||a.id.m_IndexId-b.id.m_IndexId);
        const p=begin('Compose').flag(chains).flag(c.delaunay).word(c.maxVertices).real(radius).word(layers.length);
        for(const layer of layers){
            p.word(layer.op).word(layer.paths.length);
            for(const path of layer.paths){
                p.word(path.length);
                for(const point of path){
                    S.step();
                    p.real(point.x*scale.x).real(point.y*scale.y);
                }
            }
        }
        const r=p.send(null),rejected=r.word(),groups=r.word(),ranges=[],items=[];
        for(let i=0;i<groups;i++){
            const count=r.word();
            ranges.push(rangeInt(items.length,count));
            for(let j=0;j<count;j++){
                S.step();
                if(chains)items.push(r.point());
                else{
                    const poly=readPolygon(r);
                    items.push(hulls?value('PolygonGeometry+ConvexHull',{vertices:poly.vertices,m_Count:poly.m_Count}):poly);
                }
            }
        }
        if(r.remaining())fail('Unexpected composer results');
        c.rejected=rejected;
        if(chains)return value('Scripting2D+PhysicsBufferPair',{buffer1:result(items,allocator),buffer2:result(ranges,allocator)});
        c.islands=ranges;
        return result(items,allocator);
    }
    Object.assign(api,{
        PolygonGeometry_CreatePolygons(vertices,t,scale,r,delaunay,allocator){
            const path=[];
            span(vertices,p=>path.push(pointIn(t,v2(p.x*scale.x,p.y*scale.y))));
            if(path.length<3)return result([],allocator);
            const layers=[{op:0,paths:[path]}];
            return tessellate({layers,delaunay,maxVertices:8},v2(1,1),r,allocator,'polygon');
        },
        PhysicsComposer_Create(allocator){
            const id=value('PhysicsComposer',{m_Index1:++composerId,m_Generation:1});
            composers.set(id.m_Index1,{id:copy(id),layers:new Map(),cursor:0,allocator,delaunay:true,maxVertices:8,islands:[],rejected:0});
            return id;
        },
        PhysicsComposer_Destroy:id=>!!composition(id)&&composers.delete(id.m_Index1),
        PhysicsComposer_DestroyAll:()=>composers.clear(),
        Composer_IsValid:id=>!!composition(id),
        PhysicsComposer_GetComposers:a=>toIds(composers,a),
        PhysicsComposer_AddLayer:composerLayer,
        PhysicsComposer_RemoveLayer(id,h){
            const c=composer(id);
            if(h.m_Composer===id.m_Index1&&h.m_Revision===id.m_Generation)c.layers.delete(h.m_IndexId);
        },
        PhysicsComposer_ClearLayers:id=>composer(id).layers.clear(),
        PhysicsComposer_GetLayerCount:id=>composer(id).layers.size,
        PhysicsComposer_GetRejectedGeometryCount:id=>composer(id).rejected,
        PhysicsComposer_GetLayerHandles:id=>toIds(composer(id).layers,1),
        PhysicsComposer_SetUseDelaunay(id,x){composer(id).delaunay=!!x},
        PhysicsComposer_GetUseDelaunay:id=>composer(id).delaunay,
        PhysicsComposer_SetMaxPolygonVertices(id,n){composer(id).maxVertices=Math.max(3,Math.min(n,8))},
        PhysicsComposer_GetMaxPolygonVertices:id=>composer(id).maxVertices,
        PhysicsComposer_CreatePolygonGeometry:(id,scale,r,a)=>compose(id,scale,r,a,'polygon'),
        PhysicsComposer_CreateConvexHulls:(id,scale,a)=>compose(id,scale,0,a,'hulls'),
        PhysicsComposer_CreateChainGeometry:(id,scale,a)=>compose(id,scale,0,a,'chains'),
        PhysicsComposer_GetGeometryIslands:(id,a)=>result(composer(id).islands.map(x=>copy(x)),a)
    });
    function writeDefinition(id,d,extended){
        const w=world(id),prev=w.definition;
        const changed=[];
        if(!extended){
            for(const name of [...Object.keys(writeConfig),'ContactFrequency','ContactDamping','ContactSpeed','SimulationSubSteps',
                'SimulationType','EventGroupingAllowed','TransformPlane','TransformPlaneCustom','ContactFilterModeOverride',
                'ContactFilterGroupModeOverride']){
                const key='m_'+name;
                if(d[key]!==undefined&&prev[key]!==d[key])changed.push(name);
            }
            // Use the same validation and native commands as the property
            // writers, including refiltering when a world changes policy.
            for(const name of changed)api['PhysicsWorld_Set'+name](id,copy(d['m_'+name]));
            w.definition=copy(d);
        }else{
            for(const name of ['TransformWriteMode','TransformTweenMode','SyncInterpolation','AutoBodyUpdateCallbacks','AutoJointThresholdCallbacks'])
                prev['m_'+name]=d['m_'+name];
        }
        signal('InvokeWorldDefinitionChangeEvent',w);
    }
    function writeBody(id,d,extended){
        const b=body(id),old=b.definition;
        if(extended){
            for(const k of ['TransformWriteMode','DrawTarget','DrawDepth','WorldDrawing'])old['m_'+k]=d['m_'+k];
            return;
        }
        if(old.m_BodyType!==d.m_BodyType)api.PhysicsBody_SetBodyType(id,d.m_BodyType);
        if(!old.m_Enabled&&d.m_Enabled)api.PhysicsBody_SetEnabled(id,true);
        for(const name of Object.keys(setters)){
            if(['BodyType','Enabled','Awake','LinearVelocity','AngularVelocity'].includes(name))continue;
            if(d['m_'+name]!==old['m_'+name])api['PhysicsBody_Set'+name](id,d['m_'+name]);
        }
        api.PhysicsBody_SetTransform(id,{position:d.m_Position,rotation:d.m_Rotation});
        b.definition=copy(d);
        api.PhysicsBody_ApplyMassFromShapes(id);
        if(d.m_BodyType!==2){
            api.PhysicsBody_SetLinearVelocity(id,d.m_LinearVelocity);
            api.PhysicsBody_SetAngularVelocity(id,d.m_AngularVelocity);
            api.PhysicsBody_SetAwake(id,d.m_Awake);
        }
        if(!d.m_Enabled&&old.m_Enabled)api.PhysicsBody_SetEnabled(id,false);
    }
    function writeFixture(id,d,extended){
        const f=shape(id),x=f.definition;
        x.m_WorldDrawing=d.m_WorldDrawing;
        setShapeCallbacks(f,d.m_ContactFilterCallbacks,d.m_PreContactCallbacks);
        x.moverData=copy(d.moverData);
        if(extended)return;
        setFilter(id,d.contactFilter);
        setMaterial(id,d.surfaceMaterial);
        if(x.m_IsTrigger!==d.m_IsTrigger)api.PhysicsShape_SetIsTrigger(id,d.m_IsTrigger);
        for(const name of ['TriggerEvents','ContactEvents','HitEvents']){
            if(x['m_'+name]!==d['m_'+name])api['PhysicsShape_Set'+name](id,d['m_'+name]);
        }
        if(x.m_Density!==d.m_Density)api.PhysicsShape_SetDensity(id,d.m_Density,true);
        f.definition=copy(d);
    }
    function writeConstraint(raw,d,kind){
        const c=joint(raw);
        if(c.name!==kind)fail('Joint type mismatch','ArgumentException');
        // Definition writes update a live constraint. Unity ignores both
        // requested endpoints and resolves anchors against the current pair.
        const next=copy(d);
        next.m_BodyA=copy(c.a.id);next.m_BodyB=copy(c.b.id);
        if(c.kind!==1){
            for(const key of Object.keys(shared)){
                const x=next['m_'+key];
                if(x!==undefined)api['PhysicsJoint_Set'+key](raw,x);
            }
            for(const [slot,[type,...names]] of definitions[kind][1].entries()){
                const p=begin('ConfigureJoint').id(raw).word(slot);
                for(const key of names)writeValue(p,type,next['m_'+key]);
                p.send(0);
            }
        }
        c.definition=next;
    }
    Object.assign(api,{
        PhysicsWorld_WriteDefinition:writeDefinition,
        PhysicsBody_WriteDefinition:writeBody,
        PhysicsShape_WriteDefinition:writeFixture,
        PhysicsShape_WriteDefinitionSpan:(ids,d)=>assignSpan(ids,d,(id,x)=>writeFixture(id,x,false),true),
        PhysicsShape_SetMoverData:(id,x)=>{shape(id).definition.moverData=copy(x)},
        PhysicsShape_GetMoverData:id=>copy(shape(id).definition.moverData)
    });
    for(const name of Object.keys(definitions)){
        const prefix=name==='Ignore'?'IgnorePhysicsJoint_':name+'Joint_';
        api[prefix+'WriteDefinition']=(v,d)=>writeConstraint(v.m_JointHandle,d,name);
    }
    function debugPoint(w,p,depth){
        const d=w.definition;
        if(d.m_TransformPlane===1)return {x:p.x,y:depth,z:p.y};
        if(d.m_TransformPlane===2)return {x:depth,y:p.y,z:p.x};
        const v={x:p.x,y:p.y,z:depth};
        if(d.m_TransformPlane===3)
            return S.values.call('Matrix4x4','MultiplyPoint3x4',d.m_TransformPlaneCustom.m_ToCustom,[v]);
        return v;
    }
    // Coordinates in the draw queue are in the world's simulation plane.
    // Resolve them on presentation so plane and depth changes apply even
    // to retained items. All worlds share the same two view-space batches.
    // DrawResults exposes borrowed views of the same five typed buffers.
    // A listener may inspect them during this dispatch only. No native
    // pointer or writable backing allocation escapes the event.
    const drawKinds=['CircleGeometry','CapsuleGeometry','Line','PolygonGeometry','Point'];
    const hasDrawListener=Number.isInteger(hooks.InvokeWorldDrawResultsEvent);
    const mayRender=()=>{
        const mode=config.PhysicsGlobal_GetRenderingMode;
        return mode===undefined||mode===2||mode===1&&!!S.host?.debug;
    };
    const collectDraw=()=>hasDrawListener&&(mayRender()||!!config.PhysicsGlobal_GetAlwaysDrawWorlds);
    let captured=null,activeDraw=false;
    function publishDraw(w,groups){
        const lease={$type:'$drawLease',open:true,views:[]};
        const current=()=>{
            if(!lease.open)fail('DrawResults expired at the end of the callback','ObjectDisposedException');
        };
        const guard={
            get(data,key){current();return data[key]},
            set(data,key,v){current();data[key]=v;return true}
        };
        const packet=value('PhysicsWorld+DrawResults',{});
        for(let i=0;i<drawKinds.length;i++){
            const records=groups[i];
            const buffer=result(records.length?new Proxy(records,guard):[]);
            buffer.m_Buffer.lease=lease;
            packet['m_'+drawKinds[i]+'Elements']=buffer;
        }
        activeDraw=w.readingDraw=true;
        try{
            signal('InvokeWorldDrawResultsEvent',w,S.ref([packet],0));
        }finally{
            activeDraw=w.readingDraw=false;
            lease.open=false;
            for(const b of lease.views)b.live=false;
            for(const list of groups)list.length=0;
        }
    }
    function recordTransform(position,direction){
        return value('PhysicsTransform',{position:copy(position),rotation:value('PhysicsRotate',{direction:copy(direction)})});
    }
    function recordDraw(kind,props){
        S.step();
        captured[kind].push(value('PhysicsWorld+DrawResults+'+drawKinds[kind]+'Element',props));
    }
    function recordEdge(kind,a,b,props){
        const x=b.x-a.x,y=b.y-a.y,length=Math.hypot(x,y);
        const center=v2((a.x+b.x)*.5,(a.y+b.y)*.5);
        const dir=length>0?v2(x/length,y/length):v2(1,0);
        recordDraw(kind,{...props,transform:recordTransform(center,dir),length});
    }
    // Preserve analytical data independently of the camera-dependent
    // tessellation used to present it. Line strips remain individual edges.
    function recordPath(points,shade,loop,z,flags,item){
        if(item===false)return;
        const common={elementDepth:z,color:copy(shade)};
        const kind=item?.kind,g=item?.g,t=item?.t;
        if(kind===4){
            recordDraw(kind,{...common,position:copy(g.p),radius:g.r});
        }else if(kind===1){
            recordEdge(kind,pointIn(t,g.m_Center1),pointIn(t,g.m_Center2),{
                ...common,radius:g.m_Radius,drawFillOptions:flags});
        }else if(kind===0||kind===3){
            const props={...common,drawFillOptions:flags,
                radius:g.m_Radius,transform:t?copy(t):recordTransform(v2(),v2(1,0))};
            if(kind===0)props.transform.position=copy(pointIn(t,g.m_Center));
            else{
                props.count=g.m_Count;
                for(let i=0;i<8;i++)props['p'+i]=i<props.count?copy(g.vertices['m_Vertex'+i]):v2();
            }
            recordDraw(kind,props);
        }else{
            for(let i=1;i<points.length;i++)recordEdge(2,points[i-1],points[i],common);
            if(loop)recordEdge(2,points[points.length-1],points[0],common);
        }
    }
    const sourceShape=(kind,g,t)=>hasDrawListener&&kind!==4?{kind,g:copy(g),t:copy(t)}:null;
    const pointSource=(p,r)=>hasDrawListener?{kind:4,g:{p:copy(p),r}}:null;
    const drawing=()=>mayRender()&&(S.physicsDrawing||S.gizmos);
    const onGame=x=>x.definition.m_DrawTarget!==1;
    const plus=(a,b,t=1)=>v2(a.x+t*b.x,a.y+t*b.y);
    function pointIn(frame,p){
        if(!frame)return p;
        const dir=frame.rotation.direction;
        return v2(p.x*dir.x-p.y*dir.y+frame.position.x,p.x*dir.y+p.y*dir.x+frame.position.y);
    }
    function drawTransform(b){
        const d=b.parent.definition,t=associated(b);
        if(!t||!d.m_DrawAtTransform||!d.m_TransformWriteMode||b.definition.m_TransformWriteMode===3)return bodyTransform(b);
        const current=S.unityWorld(t.$node,false),custom=S.ref([d.m_TransformPlaneCustom],0);
        const position=dispatch('ToPosition2D',[current.p,d.m_TransformPlane,custom]);
        const angle=dispatch('ToRotation2D',[current.q,d.m_TransformPlane,custom]);
        return value('PhysicsTransform',{position,rotation:api.PhysicsRotate_CreateAngle(angle)});
    }
    function paint(w,points,shade,loop=true,z=w.depth||0,flags=2,item=null){
        const out=drawing();
        if(points.length<2)return;
        const d=w.definition,col=shade||M.color(0,1,1,1);
        if(captured)recordPath(points,col,loop,z,flags,item);
        if(!out)return;
        const path=points.map(p=>debugPoint(w,p,z));
        const line=flags&2?col:null;
        const fill=loop&&(flags&1)?M.color(col.r,col.g,col.b,col.a*(d.m_DrawFillAlpha??.1)):null;
        const width=d.m_DrawThickness??1;
        if(out.path){out.path(path,line,fill,loop,width);return}
        if(line&&width>0)for(let i=loop?0:1;i<path.length;i++)
            out.debug(path[i===0?path.length-1:i-1],path[i],line,0,true);
    }
    // On an orthographic game surface a tiny circle can be represented
    // with fewer edges than a foreground one. Bound chord error against
    // the active camera's pixel grid. Never alter the simulated contour.
    let pixelScale=0;
    function displayPoints(type,g,t){
        if(type===4){type=2;g=g.m_Segment}
        const projected=g.m_Radius*pixelScale;
        const sides=projected>0?Math.min(64,Math.max(8,Math.ceil(pi/Math.acos(Math.max(-1,1-.25/projected))))):20;
        let pts;
        if(type===2)pts=[g.m_Point1,g.m_Point2];
        else if(type===3&&g.m_Radius>0&&g.m_Count>2){
            // Round convex corners without changing the physics geometry.
            const vertices=pointsOf(g.vertices,g.m_Count);
            pts=[];
            const angle=(a,b)=>Math.atan2(a.x-b.x,b.y-a.y);
            for(let i=0;i<vertices.length;i++){
                const p=vertices[i];
                const start=angle(vertices[i?i-1:vertices.length-1],p);
                let length=angle(p,vertices[(i+1)%vertices.length])-start;
                if(length<0)length+=Math.PI*2;
                const count=Math.max(1,Math.ceil(length*sides/(2*pi)-1e-6));
                for(let n=0;n<=count;n++){
                    const a=start+length*n/count;
                    pts.push(plus(p,v2(Math.cos(a),Math.sin(a)),g.m_Radius));
                }
            }
        }else pts=composeContour(type,g,1/sides);
        return t?pts.map(p=>pointIn(t,p)):pts;
    }
    function proxyPath(g,t){
        const vertices=g.m_Vertices,n=g.m_Count,r=g.m_Radius;
        if(!n)return [];
        if(n===1)return displayPoints(0,{m_Center:vertices.m_Vertex0,m_Radius:r},t);
        if(n===2){
            const a=vertices.m_Vertex0,b=vertices.m_Vertex1;
            if(!r)return [pointIn(t,a),pointIn(t,b)];
            return displayPoints(1,{m_Center1:a,m_Center2:b,m_Radius:r},t);
        }
        return displayPoints(3,{vertices,m_Radius:r,m_Count:n},t);
    }
    const boxPath=(a,b)=>[a,v2(b.x,a.y),b,v2(a.x,b.y)];
    function dotPath(p,r){
        const points=[];
        for(let i=0;i<10;i++)points.push(v2(p.x+r*Math.cos(i*pi*.2),p.y+r*Math.sin(i*pi*.2)));
        return points;
    }
    function storePath(w,points,color,lifetime,options=2,loop=false,item=null){
        if((!drawing()&&!collectDraw())||points.length<2)return;
        const queue=w.drawing||(w.drawing=[]);
        if((w.vertices||0)+points.length>65536){
            if(!w.drawWarning)S.adapter.log?.('PhysicsWorld custom drawing exceeds 65536 vertices');
            w.drawWarning=true;
            return;
        }
        const until=lifetime>0?S.time.time+lifetime:null;
        queue.push({points:points.map(p=>v2(p.x,p.y)),color:copy(color),until,options,loop,item});
        w.vertices=(w.vertices||0)+points.length;
    }
    function drawQueue(w,visible){
        if(!w.drawing?.length)return;
        const q=w.drawing;
        let count=0,n=0;
        for(const item of q){
            if(item.until!==null&&item.until<=S.time.time)continue;
            if(visible)paint(w,item.points,item.color,item.loop,w.depth||0,item.options,item.item);
            if(item.until!==null||w.autoClear===false){
                q[n++]=item;count+=item.points.length;
            }
        }
        q.length=n;w.vertices=count;
    }
    function customAxes(w,frame,scale,life){
        const c=w.definition.m_DrawColors||{},a=frame.position;
        storePath(w,[a,pointIn(frame,v2(scale,0))],c.transformAxisX,life);
        storePath(w,[a,pointIn(frame,v2(0,scale))],c.transformAxisY,life);
    }
    function customCast(w,path,delta,col,life,flags,end){
        storePath(w,path,col,life,flags,path.length>2);
        if(!path.length)return;
        let lo=0,hi=0;
        const side=p=>p.y*delta.x-p.x*delta.y;
        for(let i=1;i<path.length;i++){
            if(side(path[i])<side(path[lo]))lo=i;
            if(side(path[i])>side(path[hi]))hi=i;
        }
        for(const p of [path[lo],path[hi]])storePath(w,[p,plus(p,delta)],col,life);
        if(end)storePath(w,path.map(p=>plus(p,delta)),col,life,flags,path.length>2);
    }
    function customResults(id,rows,col,life,point,normal){
        const w=world(id);
        span(rows,h=>{
            if(h.m_IsValid===false||h.m_IsValid===0)return;
            const p=h.m_Point;
            if(point){
                const r=.05*(w.definition.m_DrawPointScale??1);
                storePath(w,dotPath(p,r),col,life,3,true,pointSource(p,r));
            }
            if(normal)storePath(w,[p,plus(p,h.m_Normal,w.definition.m_DrawNormalScale??.1)],col,life);
        });
    }
    for(const [type,name] of ['Circle','Capsule','Segment','Polygon'].entries())
        api['PhysicsWorld_Draw'+name+'GeometrySpan']=(id,items,t,c,life,flags)=>{
            const w=world(id);
            span(items,g=>{
                storePath(w,displayPoints(type,g,t),c,life,flags,type!==2,sourceShape(type,g,t));
                if(type===0&&(flags&4))storePath(w,[pointIn(t,g.m_Center),pointIn(t,plus(g.m_Center,v2(g.m_Radius,0)))],c,life,2,false,false);
            });
        };
    Object.assign(api,{
        PhysicsWorld_ClearDraw(id){const w=world(id);w.drawing=[];w.vertices=0},
        PhysicsWorld_SetAutoClearCustom(id,v){world(id).autoClear=!!v},
        PhysicsWorld_GetAutoClearCustom:id=>world(id).autoClear!==false,
        PhysicsWorld_DrawShapeProxySpan(id,items,t,c,life,flags){
            const w=world(id);
            span(items,g=>{const pts=proxyPath(g,t);storePath(w,pts,c,life,flags,pts.length>2)});
        },
        PhysicsWorld_DrawAABB:(id,b,c,life,flags)=>storePath(world(id),boxPath(b.m_LowerBound,b.m_UpperBound),c,life,flags,true),
        PhysicsWorld_DrawBox(id,t,size,r,c,life,flags){
            const g=api.PolygonGeometry_CreateBox(size,r,t,false);
            storePath(world(id),displayPoints(3,g),c,life,flags,true,sourceShape(3,g));
        },
        PhysicsWorld_DrawCircle:(id,p,r,c,life,flags)=>storePath(world(id),displayPoints(0,{m_Center:p,m_Radius:r}),c,life,flags,true,
            sourceShape(0,{m_Center:p,m_Radius:r})),
        PhysicsWorld_DrawCapsule(id,t,a,b,r,c,life,flags){
            storePath(world(id),displayPoints(1,{m_Center1:a,m_Center2:b,m_Radius:r},t),c,life,flags,true,
                sourceShape(1,{m_Center1:a,m_Center2:b,m_Radius:r},t));
        },
        PhysicsWorld_DrawPointSpan(id,pts,r,c,life){
            const w=world(id);
            const radius=r*(w.definition.m_DrawPointScale??1);
            span(pts,p=>storePath(w,dotPath(p,radius),c,life,3,true,pointSource(p,radius)));
        },
        PhysicsWorld_DrawLine:(id,a,b,c,life)=>storePath(world(id),[a,b],c,life),
        PhysicsWorld_DrawLineStrip(id,t,vertices,loop,c,life){
            const points=[];
            span(vertices,p=>points.push(pointIn(t,p)));
            storePath(world(id),points,c,life,2,loop);
        },
        PhysicsWorld_DrawTransformAxis:(id,t,scale,life)=>customAxes(world(id),t,scale,life),
        PhysicsWorld_DrawQueryCastRaySpan(id,inputs,c,life,end){
            const w=world(id);
            span(inputs,x=>{
                const a=x.m_Origin,b=plus(a,x.m_Translation,x.m_MaxFraction);
                storePath(w,[a,b],c,life);
                if(end){
                    const r=.04*(w.definition.m_DrawPointScale??1);
                    storePath(w,dotPath(b,r),c,life,3,true,pointSource(b,r));
                }
            });
        },
        PhysicsWorld_DrawQueryCastShapeProxy:(id,g,delta,c,life,flags,end)=>customCast(world(id),proxyPath(g),delta,c,life,flags,end),
        PhysicsWorld_DrawQueryCastResult:customResults,
        PhysicsWorld_DrawQueryWorldCastResult:customResults
    });
    function drawFixture(f,bounds=false){
        if((!drawing()&&!captured)||!onGame(f))return;
        const b=f.body,w=f.parent,d=w.definition,palette=d.m_DrawColors||{};
        if(d.m_DrawFilter&&!accepted(f.id,{m_IgnoreFilter:d.m_DrawFilter}))return;
        const z=b.definition.m_DrawDepth||0;
        if(bounds){
            const box=bounds===true?api.PhysicsShape_CalculateAABB(f.id):bounds;
            const p=boxPath(box.m_LowerBound,box.m_UpperBound);
            // Unity's first edge runs down the left side.
            p.unshift(p.pop());
            paint(w,p,palette.shapeBounds,true,z);
            return;
        }
        const t=drawTransform(b),g=shapeGeometry(f.id);
        const path=displayPoints(f.kind,g,t);
        const ink=f.definition.surfaceMaterial?.m_CustomColor;
        const shade=ink?.a?M.color(ink.r/255,ink.g/255,ink.b/255,ink.a/255):f.definition.m_IsTrigger?palette.shapeTrigger:!b.definition.m_Enabled?palette.bodyDisabled:
            b.definition.m_BodyType===2?palette.bodyStatic:b.definition.m_BodyType===1?palette.bodyKinematic:palette.bodyAwake;
        const flags=d.m_DrawFillOptions??2;
        paint(w,path,shade,path.length>2,z,flags,sourceShape(f.kind,g,t));
        if(f.kind===0&&(flags&4))paint(w,[pointIn(t,g.m_Center),pointIn(t,plus(g.m_Center,v2(g.m_Radius,0)))],shade,false,z,2,false);
    }
    function drawBody(b){
        if((!drawing()&&!captured)||!onGame(b))return;
        const w=b.parent,palette=w.definition.m_DrawColors||{},t=drawTransform(b);
        const z=b.definition.m_DrawDepth||0;
        paint(w,[t.position,pointIn(t,v2(.2,0))],palette.transformAxisX,false,z);
        paint(w,[t.position,pointIn(t,v2(0,.2))],palette.transformAxisY,false,z);
    }
    function drawJoint(c){
        if((!drawing()&&!captured)||!onGame(c))return;
        const w=c.parent,a=drawTransform(c.a),b=drawTransform(c.b);
        const d=readConstraint(c.id),palette=w.definition.m_DrawColors||{};
        const x=d.m_LocalAnchorA?pointIn(a,d.m_LocalAnchorA.position):a.position;
        const y=d.m_LocalAnchorB?pointIn(b,d.m_LocalAnchorB.position):b.position;
        paint(w,[a.position,x,y,b.position],palette.jointLine,false);
        const radius=.025*(d.m_DrawScale??1);
        if(radius>0)for(const p of [x,y])paint(w,dotPath(p,radius),palette.jointAnchor,true,w.depth||0,3,pointSource(p,radius));
    }
    function drawContacts(w,flags){
        const d=w.definition,colors=d.m_DrawColors||{},seen=new Set();
        for(const b of w.bodies.values()){
            if(b.definition.m_BodyType===2)continue;
            for(const entry of api.PhysicsBody_GetContacts(b.id,2).m_Buffer.values){
                const k=entry.m_ContactId.m_IndexId;
                if(seen.has(k))continue;
                seen.add(k);
                const m=entry.m_Manifold,normal=m.m_Normal;
                for(let i=0;i<m.m_PointCount;i++){
                    const p=m.m_Points['m_ContactInfo'+i],a=p.m_PointA,c=p.m_PointB;
                    const at=d.m_DrawContactType===2?a:d.m_DrawContactType===3?c:v2((a.x+c.x)/2,(a.y+c.y)/2);
                    if(flags&256){
                        const col=p.m_Separation>0?colors.contactSpeculative:p.m_Persisted?colors.contactPersisted:colors.contactAdded;
                        const radius=.05*(d.m_DrawPointScale??1);
                        paint(w,dotPath(at,radius),col,true,w.depth||0,3,pointSource(at,radius));
                    }
                    if(flags&512)paint(w,[at,plus(at,normal,d.m_DrawNormalScale??.1)],colors.contactNormal,false);
                    const magnify=(d.m_DrawForceScale??.01)/(w.delta||1);
                    if(flags&1024)paint(w,[at,plus(at,normal,p.m_TotalNormalImpulse*magnify)],colors.contactImpulse,false);
                    if(flags&2048)paint(w,[at,plus(at,v2(normal.y,-normal.x),p.m_TangentImpulse*magnify)],colors.contactFriction,false);
                }
            }
        }
    }
    function drawObjects(w,mask){
        const include=(x,flag)=>!!((mask&flag)&&x.selected||(mask&(16*flag))&&x.definition.m_WorldDrawing);
        if(mask&102){
            // The solver returns bodies in broad-phase order. Read all IDs
            // before drawing any shape, since geometry calls reuse the wire.
            const bounds=!!(mask&68);
            const r=begin('DrawList').world(w.id).flag(bounds).send(null),list=[];
            while(r.remaining()){
                const f=w.shapes.get(r.word());
                const box=bounds?readBox(r):null;
                if(f&&f.chain?.definition.m_WorldDrawing!==false)list.push({f,box});
            }
            for(const {f,box} of list){
                if(include(f,2))drawFixture(f);
                if(include(f,4))drawFixture(f,box);
            }
        }
        if(mask&17)for(const b of w.bodies.values())if(include(b,1))drawBody(b);
        if(mask&136)for(const c of w.joints.values())if(include(c,8))drawJoint(c);
        if(mask&3840)drawContacts(w,mask);
        drawQueue(w,mask&4096);
    }
    function drawFrame(){
        if(!drawing()&&!collectDraw())return;
        const projection=S.doc?.display&&S.map[S.doc.camera]?.projection;
        pixelScale=projection?.ortho&&projection.size>0&&S.cameras?.pixels?
            S.cameras.pixels(projection).height/(2*projection.size):0;
        for(const w of Array.from(worlds.values()).sort((a,b)=>a.definition.m_DrawOrder-b.definition.m_DrawOrder)){
            if(findWorld(w.id)!==w)continue;
            const frame=collectDraw()?drawKinds.map(()=>[]):null;
            captured=frame;
            try{
                if(onGame(w))drawObjects(w,w.definition.m_DrawOptions);
                else drawQueue(w,false);
            }finally{captured=null}
            if(frame)publishDraw(w,frame);
        }
        pixelScale=0;
    }
    Object.assign(api,{
        $draw:drawFrame,
        PhysicsShape_Draw:id=>drawFixture(shape(id)),
        PhysicsJoint_Draw:id=>drawJoint(joint(id)),
        PhysicsBody_Draw(id){
            const b=body(id);drawBody(b);
            for(const f of b.fixtures)drawFixture(f);
        },
        PhysicsWorld_ClearDrawSelected(id){
            const w=world(id);
            for(const list of [w.bodies,w.shapes,w.joints])for(const item of list.values())item.selected=false;
        },
        PhysicsWorld_DrawShapes:ids=>updateRows('PhysicsShape',ids,null,(id,x,f)=>drawFixture(f),true),
        PhysicsWorld_GetDrawDepth:id=>world(id).depth||0,
        PhysicsWorld_SetDrawDepth:(id,d)=>{world(id).depth=d},
        PhysicsGlobal_IsRenderingAllowed:mayRender,
        PhysicsWorld_GetDisableDrawOverride:id=>!!world(id).disableDrawOverride,
        PhysicsWorld_SetDisableDrawOverride:(id,v)=>{world(id).disableDrawOverride=!!v}
    });
    for(const type of Object.keys(types)){
        api[type+'_GetWorldDrawing']=id=>!!get(type,id).definition.m_WorldDrawing;
        api[type+'_SetWorldDrawing']=(id,x)=>{get(type,id).definition.m_WorldDrawing=!!x};
        if(type==='PhysicsChain')continue;
        api[type+'_GetSelectedDrawing']=id=>!!get(type,id).selected;
        api[type+'_SetSelectedDrawing']=(ids,v)=>updateRows(type,ids,v,(id,x,item)=>{item.selected=!!x},true);
    }
    for(const [type,keys] of Object.entries({PhysicsWorld:['DrawTarget','DrawOptions','DrawOrder','DrawColors',
        'DrawAtTransform','DrawFillOptions','DrawFilter','DrawThickness','DrawFillAlpha','DrawPointScale',
        'DrawNormalScale','DrawForceScale','DrawContactType'],
        PhysicsBody:['DrawTarget','DrawDepth'],PhysicsShape:['DrawTarget'],PhysicsJoint:['DrawTarget','DrawScale']})){
        for(const key of keys){
            api[type+'_Get'+key]=id=>copy(get(type,id).definition['m_'+key]??0);
            api[type+'_Set'+key]=(id,x)=>{get(type,id).definition['m_'+key]=copy(x)};
        }
    }
    const watched=new Map();
    let sendingChanges=false;
    function snapshot(t){
        const n=t.$node,pose=S.unityWorld(n,false);
        const parents=[];
        for(let current=n.parent;current&&S.map[current];current=S.map[current].parent)parents.push(current);
        return {t,parents,values:[pose.p,pose.q,pose.s,n.p,n.q,n.s].map(x=>copy(x))};
    }
    function sameVector(a,b){
        return a.x===b.x&&a.y===b.y&&a.z===b.z&&a.w===b.w;
    }
    function checkChanges(){
        if(!watched.size||sendingChanges)return 0;
        const updates=[],parents=[];
        for(const [node,before] of watched){
            if(node.dead){watched.delete(node);continue}
            const next=snapshot(before.t);
            let bits=0;
            for(let i=0;i<6;i++)if(!sameVector(before.values[i],next.values[i]))bits|=1<<i;
            if(before.parents.length!==next.parents.length||before.parents.some((x,i)=>next.parents[i]!==x))bits|=128;
            if(!bits)continue;
            watched.set(node,next);
            const data=value('PhysicsEvents+TransformChangeEvent',{m_TransformId:S.entityId(next.t),m_ChangeReason:bits});
            (bits&128?parents:updates).push(data);
        }
        sendingChanges=true;
        try{
            if(parents.length)dispatch('TransformParentHierarchyChangedCallback',[result(parents,2)]);
            if(updates.length)dispatch('TransformChangedCallback',[result(updates,2)]);
        }finally{sendingChanges=false}
        return parents.length+updates.length;
    }
    function watchPhase(mode){
        if(watched.size&&api.PhysicsGlobal_GetTransformChangeMode()===mode)checkChanges();
    }
    function rememberWrite(node){
        const prior=watched.get(node);
        if(prior&&!node.dead)watched.set(node,snapshot(prior.t));
    }
    function poseWrite(node,p,q,notify){
        S.writePose(node,p,q);
        if(!notify)rememberWrite(node);
    }
    Object.assign(api,{
        $frame:()=>watchPhase(1),
        PhysicsCore2D_RegisterTransformWatcher(t){
            if(t?.$node&&!t.$node.dead&&!watched.has(t.$node))watched.set(t.$node,snapshot(t));
        },
        PhysicsCore2D_UnregisterTransformWatcher(t){if(t?.$node)watched.delete(t.$node)},
        PhysicsGlobal_CheckTransformChanges:checkChanges
    });
    // The dynamic tree owns broad-phase traversal and filtering. Generations
    // stay in this game's handle table so clearing or reusing a tree cannot
    // retarget an old proxy. Detached spaces may hold arbitrary user handles.
    const spaces=new Map(),spaceSlots=[],freeSpaces=[];
    const emptySource=value('PhysicsWorld',{m_Index1:0,m_Generation:0});
    function findSpace(id){
        const t=spaces.get(id?.m_Index1);
        if(t&&id.m_Generation===t.id.m_Generation)return t;
    }
    const space=id=>findSpace(id)||fail('Invalid space');
    const treePacket=(op,t)=>begin(op).word(t.id.m_Index1);
    function openSpace(source){
        if(source)world(source);
        if(!freeSpaces.length&&spaceSlots.length>=65536)range('Space capacity');
        const index=freeSpaces.pop()||spaceSlots.length+1;
        const slot=spaceSlots[index-1]||{generation:0,serial:0};
        const id=value('PhysicsSpace',{m_Index1:index,m_Generation:slot.generation=(slot.generation+1)&65535});
        begin('TreeOpen').word(index).send(0);
        spaceSlots[index-1]=slot;
        spaces.set(index,{id,source:copy(source||emptySource),leaves:new Map(),next:1,free:[],slot});
        return copy(id);
    }
    function closeSpace(id){
        const t=findSpace(id);
        if(!t)return false;
        treePacket('TreeClose',t).send(0);
        spaces.delete(id.m_Index1);
        freeSpaces.push(id.m_Index1);
        return true;
    }
    function destroyAllSpaces(){for(const t of spaces.values())closeSpace(t.id)}
    function clearSpace(t){
        treePacket('TreeClear',t).send(0);
        t.leaves.clear();t.free.length=0;t.next=1;
        return true;
    }
    function leaf(t,h){
        if(!h||h.m_Space0!==t.id.m_Index1-1)return;
        const p=t.leaves.get(h.m_Index1);
        if(p&&h.m_Generation===p.handle.m_Generation)return p;
    }
    const requireLeaf=(t,h)=>leaf(t,h)||fail('Invalid proxy');
    function leafShape(t,user){
        const f=find('PhysicsShape',{m_PhysicsHandle:user});
        if(f&&worldToken(f.parent.id)===worldToken(t.source))return f;
    }
    function checkUser(t,user){
        if(t.source.m_Index1&&!leafShape(t,user))fail('Expected a live shape in the bound world','ArgumentException');
    }
    function addProxy(t,bounds,categories,user){
        if(!boxValid(bounds))range('Invalid proxy bounds');
        const index=t.free.pop()||t.next++;
        treePacket('TreeInsert',t).word(index).point(bounds.m_LowerBound).point(bounds.m_UpperBound).wide(categories.bitMask).send(0);
        const handle=value('PhysicsSpace+ProxyHandle',{m_Index1:index,m_Space0:t.id.m_Index1-1,m_Generation:++t.slot.serial&65535});
        t.leaves.set(index,{handle,bounds:copy(bounds),categories:copy(categories),user:copy(user)});
        return copy(handle);
    }
    function insertFixture(t,f){
        return addProxy(t,api.PhysicsShape_CalculateAABB(f.id),f.definition.contactFilter.m_Categories,f.id.m_PhysicsHandle);
    }
    function adjustProxy(t,p,v,key){
        const index=p.handle.m_Index1;
        if(key==='bounds'){
            if(!boxValid(v))range('Invalid proxy bounds');
            treePacket('TreeMove',t).word(index).point(v.m_LowerBound).point(v.m_UpperBound).send(0);
        }else treePacket('TreeFilter',t).word(index).wide(v.bitMask).send(0);
        p[key]=copy(v);
    }
    function syncProxies(t,proxies){
        let updated=0,skipped=0;
        function sync(p){
            const f=p&&leafShape(t,p.user);
            if(!f){skipped++;return}
            adjustProxy(t,p,api.PhysicsShape_CalculateAABB(f.id),'bounds');
            adjustProxy(t,p,f.definition.contactFilter.m_Categories,'categories');
            ++updated;
        }
        if(proxies)span(proxies,h=>sync(leaf(t,h)));
        else for(const p of t.leaves.values()){S.step();sync(p)}
        if(skipped)S.adapter.log?.('PhysicsSpace.SyncShapes skipped '+skipped+' invalid proxies or destroyed shapes');
        return updated;
    }
    function setLeaves(id,proxies,values,key){
        const t=findSpace(id),parts=S.get(values),total=S.get(proxies).length;
        if(!t||parts.length!==total)return total;
        let ignored=0;
        span(proxies,(h,j)=>{
            const p=leaf(t,h);
            const x=parts.values[parts.first+j];
            if(p&&(key!=='bounds'||boxValid(x)))adjustProxy(t,p,x,key);
            else ++ignored;
        });
        if(ignored)S.adapter.log?.('PhysicsSpace ignored '+ignored+' invalid proxies or bounds');
        return ignored;
    }
    function proxyHits(t,p,a){
        const r=p.send(null),matches=[];
        while(r.remaining()){
            S.step();
            const leaf=t.leaves.get(r.word());
            if(!leaf)fail('Unexpected native proxy');
            matches.push(value('PhysicsSpace+ProxyResult',{m_ProxyHandle:copy(leaf.handle),m_UserHandle:copy(leaf.user)}));
        }
        return result(matches,a);
    }
    function proxyBounds(g){
        const n=g.m_Count,r=g.m_Radius;
        if(n<1||n>8||r<0||!Number.isFinite(r))range('Invalid shape proxy');
        let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
        for(const point of pointsOf(g.m_Vertices,n)){
            x=Math.min(x,point.x);y=Math.min(y,point.y);u=Math.max(u,point.x);v=Math.max(v,point.y);
        }
        return [v2(x-r,y-r),v2(u+r,v+r)];
    }
    for(const [name,key] of [['AABB','bounds'],['Categories','categories'],['UserHandle','user']]){
        api['PhysicsSpace_GetProxy'+name]=(id,h)=>copy(requireLeaf(space(id),h)[key]);
        api['PhysicsSpace_GetBatchProxy'+name]=(id,proxies,a)=>{
            const t=space(id),items=[];
            span(proxies,h=>{const p=leaf(t,h);if(p)items.push(copy(p[key]))});
            return result(items.length===S.get(proxies).length?items:[],a);
        };
    }
    Object.assign(api,{
        PhysicsSpace_Create:()=>openSpace(),
        PhysicsSpace_CreateWithWorld:w=>openSpace(w),
        PhysicsSpace_GetSourceWorld:id=>copy(space(id).source),
        PhysicsSpace_Destroy:closeSpace,
        PhysicsSpace_DestroyAll:destroyAllSpaces,
        Space_IsValid:id=>!!findSpace(id),
        PhysicsSpace_GetSpaces:a=>result(Array.from(spaces.values(),t=>copy(t.id)),a),
        PhysicsSpace_Clone(id,w,f,box,limit,clear){
            const t=space(id),src=world(w);
            if(t.source.m_Index1&&worldToken(w)!==worldToken(t.source))fail('Different source world','ArgumentException');
            if(clear)clearSpace(t);
            let created=0;
            if(limit){
                if(!boxValid(box))range('Invalid clone bounds');
                const r=startQuery('OverlapBox',w,f,v2()).point(box.m_LowerBound).point(box.m_UpperBound).send(null),items=[];
                while(r.remaining()){S.step();items.push(r.id('PhysicsShape'))}
                for(const item of items)if(accepted(item,f)){insertFixture(t,shape(item));created++}
            }else for(const item of src.shapes.values()){
                S.step();
                const m=item.definition.contactFilter;
                if(!accepted(item.id,f)||!S.i64.op('and',f.m_HitCategories.bitMask,m.m_Categories.bitMask)||
                   !S.i64.op('and',f.m_Categories.bitMask,m.m_Contacts.bitMask)||!api.PhysicsBody_GetEnabled(item.body.id))continue;
                insertFixture(t,item);
                ++created;
            }
            return created;
        },
        PhysicsSpace_SyncShapes:id=>syncProxies(space(id)),
        PhysicsSpace_SyncShapesProxies:(id,w,proxies)=>syncProxies(space(id),proxies),
        PhysicsSpace_CreateProxy(id,w,bounds,categories,user){
            const t=space(id);
            checkUser(t,user);
            return addProxy(t,bounds,categories,user);
        },
        PhysicsSpace_CreateBatchProxyShapes(id,w,handles,a){
            const t=space(id),items=[];
            span(handles,h=>{checkUser(t,h);items.push(leafShape(t,h))});
            return result(items.map(f=>insertFixture(t,f)),a);
        },
        PhysicsSpace_DestroyProxy(id,h){
            const t=space(id),p=leaf(t,h);
            if(!p)return false;
            treePacket('TreeDelete',t).word(h.m_Index1).send(0);
            t.leaves.delete(h.m_Index1);t.free.push(h.m_Index1);
            return true;
        },
        PhysicsSpace_ClearProxies:id=>clearSpace(space(id)),
        PhysicsSpace_GetProxyCount:id=>space(id).leaves.size,
        PhysicsSpace_GetMemoryAllocated:id=>treePacket('TreeInfo',space(id)).send(6).word(),
        PhysicsSpace_GetRootAABB(id){
            const r=treePacket('TreeInfo',space(id)).send(6);
            r.word();r.word();return readBox(r);
        },
        PhysicsSpace_SetProxyUserHandle(id,w,h,user){
            const t=space(id);checkUser(t,user);
            requireLeaf(t,h).user=copy(user);
        },
        PhysicsSpace_SetBatchProxyAABB:(id,p,b)=>setLeaves(id,p,b,'bounds'),
        PhysicsSpace_SetBatchProxyCategories:(id,p,c)=>setLeaves(id,p,c,'categories'),
        PhysicsSpace_OverlapAABB(id,b,c,a){
            const t=space(id);
            return proxyHits(t,treePacket('TreeOverlap',t).wide(c.bitMask).point(b.m_LowerBound).point(b.m_UpperBound),a);
        },
        PhysicsSpace_CastRay(id,x,c,a){
            const t=space(id);
            return proxyHits(t,treePacket('TreeRay',t).wide(c.bitMask).point(x.m_Origin).point(x.m_Translation).real(x.m_MaxFraction),a);
        },
        PhysicsSpace_CastShape(id,x,c,a){
            const t=space(id),[lo,hi]=proxyBounds(x.m_ShapeProxy);
            return proxyHits(t,treePacket('TreeCast',t).wide(c.bitMask).point(lo).point(hi).point(x.m_Translation).real(x.m_MaxFraction),a);
        }
    });
    function fluidForces(x,ids,dt){
        if(!ids.length||dt!=null&&!(dt>0))return;
        const wind=dt==null;
        const p=begin(wind?'WindShapes':'FloatShapes').wide(x.m_Mask.bitMask).flag(x.m_UseTriggers);
        if(wind)p.point(x.m_Force).real(x.m_Drag).real(x.m_Lift);
        else{
            const q=x.m_FlowDirection.direction;
            p.point(x.m_SurfacePosition).point(x.m_SurfaceNormal)
                .point(v2(q.x*x.m_FlowSpeed,q.y*x.m_FlowSpeed)).real(x.m_Density)
                .real(x.m_LinearDamping).real(x.m_AngularDamping).real(dt);
        }
        p.word(ids.length);
        for(const id of ids)p.id(id);
        p.send(0);
    }
    function onFluid(x,targets,dt,byBody){
        const ids=[];
        let skipped=0;
        span(targets,h=>{
            const item=find(byBody?'PhysicsBody':'PhysicsShape',h);
            if(!item||(byBody?item:item.body).definition.m_BodyType!==0){skipped++;return}
            if(byBody)for(const f of item.fixtures)ids.push(f.id);
            else ids.push(h);
        });
        if(skipped)S.adapter.log?.('Skipped '+skipped+' invalid or non-dynamic fluid targets');
        fluidForces(x,ids,dt);
    }
    function inFluid(w,b,x,dt){
        const r=begin('OverlapBox').world(w).wide(-1).wide(x.m_Mask.bitMask).point(v2())
            .point(b.m_LowerBound).point(b.m_UpperBound).send(null);
        const ids=[];
        while(r.remaining()){S.step();ids.push(r.id('PhysicsShape'))}
        fluidForces(x,ids,dt);
    }
    Object.assign(api,{
        PhysicsBody_ApplyBuoyancy:(x,bodies,dt)=>onFluid(x,bodies,dt,true),
        PhysicsBody_ApplyBuoyancyOverlap:(w,b,x,dt)=>inFluid(w,b,x,dt),
        PhysicsBody_ApplyWind:(x,bodies)=>onFluid(x,bodies,null,true),
        PhysicsBody_ApplyWindOverlap:(w,b,x)=>inFluid(w,b,x,null),
        PhysicsShape_ApplyBuoyancy:(x,shapes,dt)=>onFluid(x,shapes,dt,false),
        PhysicsShape_ApplyWind:(x,shapes)=>onFluid(x,shapes,null,false)
    });
    // Snapshot payloads stay in the native context. The public Snapshot
    // only exposes Length, IsCreated and Dispose. Its private read-only span
    // identifies a live allocation, never a pointer or a caller-chosen id.
    const images=new Map(),snapshotFields=[...Object.keys(writeConfig),'ContactFrequency','ContactSpeed','ContactDamping'];
    function releaseImage(block){
        const image=images.get(block);
        if(!image)return;
        images.delete(block);
        begin('Release').word(image.native).send(0);
    }
    function snapshotArray(data,allocator){
        const a=S.buffers.make('Unity.Collections.NativeArray`1',0,allocator,0,1);
        a.size=a.block.capacity=data.size;
        a.block.data.length=a.size;
        const block=a.block;
        images.set(block,data);
        block.free=()=>releaseImage(block);
        return a;
    }
    const indexInWorld=x=>x?.id.m_PhysicsHandle.m_Index1;
    function captureEntries(w,table){
        return Array.from(w[table].values(),item=>{
            S.step();
            return {id:copy(item.id),definition:copy(item.definition),owned:!!item.key,
                group:copy(item.group),kind:item.kind,name:item.name,body:indexInWorld(item.body),
                chain:indexInWorld(item.chain),a:indexInWorld(item.a),b:indexInWorld(item.b)};
        });
    }
    function captureWorld(id,allocator){
        const w=findWorld(id);
        if(!w||w.stepping||![2,3,4].includes(allocator))return result([],allocator);
        let total=objectCount(w);
        for(const previous of images.values())total+=savedObjects(previous);
        if(total>objectLimit)fail('Dispose unused snapshots before retaining more than '+objectLimit+' physics objects.');
        const image={$type:'$core2dSnapshot',definition:copy(w.definition),warm:w.warm,
            groupPairs:new Map(w.groupPairs),delta:w.delta,timestamp:w.timestamp};
        for(const table of ['bodies','chains','shapes','joints'])image[table]=captureEntries(w,table);
        const r=begin('Capture').world(id).send(2);
        image.native=r.word();image.size=r.word();
        if(!image.native)return result([],allocator);
        return value('Scripting2D+PhysicsBuffer',{m_Buffer:image,m_Size:image.size,m_Allocator:allocator});
    }
    function forgetHistory(w){
        w.tweens=w.events=w.groupPairs=null;
        w.transformCount=w.groupCount=w.delta=w.timestamp=w.writeTime=0;
        w.version=(w.version||0)+1;
    }
    function restoreWorld(id,span,removeOwned){
        const w=findWorld(id),view=S.get(span),image=images.get(view?.source);
        if(!w||w.stepping||w.key||!image||!view.source.live||view.first!==0||view.length!==image.size)return false;
        for(const table of ['bodies','shapes','chains','joints']){
            for(const item of w[table].values())if(item.key)return false;
        }
        reserveObjects(savedObjects(image),w);
        if(!begin('Restore').world(id).word(image.native).send(1).flag())return false;
        forgetHistory(w);
        w.delta=image.delta;w.timestamp=image.timestamp;
        w.warm=image.warm;w.groupPairs=new Map(image.groupPairs);
        for(const name of snapshotFields)w.definition['m_'+name]=copy(image.definition['m_'+name]);
        // World-local handles are unchanged on rewind. A fork needs all
        // edges rebased onto the destination, including joint definitions.
        const drop=[];
        function restore(type,init){
            const table=types[type];
            w[table].clear();
            for(const row of image[table]){
                const handle=copy(row.id);
                handle.m_PhysicsHandle.m_World0=id.m_Index1-1;
                const item=track(type,w,handle,row.definition);
                init(item,row);
                if(removeOwned&&row.owned)drop.push([type,handle]);
            }
        }
        restore('PhysicsBody',b=>{b.fixtures=new Set();b.chains=new Set();b.constraints=new Set()});
        restore('PhysicsChain',(c,row)=>{
            c.body=w.bodies.get(row.body);c.edges=[];c.body.chains.add(c);
        });
        restore('PhysicsShape',(f,row)=>{
            f.body=w.bodies.get(row.body);f.kind=row.kind;f.body.fixtures.add(f);
            if(row.chain){f.chain=w.chains.get(row.chain);f.chain.edges.push(f)}
            if(row.group?.m_GroupIndex){f.group=copy(row.group);w.groupCount++}
        });
        restore('PhysicsJoint',(c,row)=>{
            c.a=w.bodies.get(row.a);c.b=w.bodies.get(row.b);c.kind=row.kind;c.name=row.name;
            c.definition.m_BodyA=copy(c.a.id);c.definition.m_BodyB=copy(c.b.id);
            c.a.constraints.add(c);c.b.constraints.add(c);
        });
        for(const [type,handle] of drop){
            if(type==='PhysicsBody')removeBody(handle,0);
            if(type==='PhysicsJoint')destroyConstraint(handle,0);
            if(type==='PhysicsShape')removeShape(handle,true,0);
            if(type==='PhysicsChain')destroyChain(handle,0);
        }
        return true;
    }
    Object.assign(api,{
        PhysicsWorld_CreateSnapshot:captureWorld,
        PhysicsWorld_RestoreSnapshot:restoreWorld,
        PhysicsWorld_Reset(id){
            const w=world(id);
            if(w.bodies.size||w.stepping)return;
            begin('ResetWorld').world(id).send(0);
            forgetHistory(w);
            for(const k of [...Object.keys(writeConfig),'ContactFrequency'])api['PhysicsWorld_Set'+k](id,w.definition['m_'+k]);
            api.PhysicsWorld_SetWarmStartingAllowed(id,w.warm!==false);
            w.pairRule=undefined;syncPairRule(w);
        }
    });

    function setShapeCallbacks(f,filter,pre){
        begin('ShapeCallbacks').id(f.id).flag(filter).flag(pre).send(0);
        f.definition.m_ContactFilterCallbacks=!!filter;
        f.definition.m_PreContactCallbacks=!!pre;
    }
    for(const key of ['ContactFilterCallbacks','PreContactCallbacks']){
        const field='m_'+key;
        api['PhysicsWorld_Get'+key]=id=>!!world(id).definition[field];
        api['PhysicsWorld_Set'+key]=(id,x)=>{world(id).definition[field]=!!x};
        api['PhysicsShape_Get'+key]=id=>!!shape(id).definition[field];
        api['PhysicsShape_Set'+key]=(id,x)=>{
            const f=shape(id),d=f.definition;
            setShapeCallbacks(f,key==='ContactFilterCallbacks'?x:d.m_ContactFilterCallbacks,
                key==='PreContactCallbacks'?x:d.m_PreContactCallbacks);
        };
    }
    function editContact(words,floats,m){
        if(!m.m_PointCount)return 0;
        if(m.m_PointCount<0||m.m_PointCount>2)range('Contact point count');
        let i=5;
        function point(p){floats[i++]=p.x;floats[i++]=p.y}
        point(m.m_Normal);floats[i++]=m.m_RollingImpulse;words[i++]=m.m_PointCount;
        for(let k=0;k<m.m_PointCount;k++){
            const v=m.m_Points['m_ContactInfo'+k];
            point(v.m_AnchorA);point(v.m_AnchorB);point(v.m_PointA);point(v.m_PointB);
            floats[i++]=v.m_Separation;floats[i++]=v.m_NormalImpulse;floats[i++]=v.m_TangentImpulse;
            floats[i++]=v.m_TotalNormalImpulse;floats[i++]=v.m_NormalVelocity;floats[i++]=v.m_BaseSeparation;
            words[i++]=v.m_Id;words[i++]=v.m_Persisted?1:0;
        }
        return 1;
    }
    function pairHandler(w){
        const words=new Uint32Array(48),floats=new Float32Array(words.buffer);
        function notify(r){
            const kind=r.word(),a=r.id('PhysicsShape'),b=r.id('PhysicsShape');
            const name=['ContactFilter','PreContact','PreContinuous'][kind];
            const event=value('PhysicsEvents+'+name+'Event',{m_PhysicsWorld:copy(w.id),m_ShapeA:a,m_ShapeB:b});
            if(kind===1)event.manifold=manifold(r);
            if(kind===2){event.m_Point=r.point();event.m_Normal=r.point()}
            // Only one side has to request the callback. Unity notifies
            // both registered targets, even if they refer to the same object.
            for(const id of [a,b]){
                const f=find('PhysicsShape',id),obj=target(f)||target(f?.chain);
                if(!obj)continue;
                S.step();
                if(kind===1){
                    const cell=[event.manifold];
                    const address=S.pointers.local(S.ref(cell,0),hooks.ManifoldLayout);
                    dispatch('SendPreContactCallback',[obj,copy(event),address]);
                    event.manifold=cell[0];
                    if(!event.manifold.m_PointCount)return 0;
                }else if(!dispatch('Send'+name+'Callback',[obj,copy(event)]))return 0;
            }
            return kind===1?editContact(words,floats,event.manifold):1;
        }
        return {words,read(r){
            // Never throw across a native solver frame. Surface the first
            // managed exception immediately after the solver unlocks.
            if(this.failure)return 1;
            try{return notify(r)}catch(e){this.failure=e;return 1}
        }};
    }
    function solve(w,dt){
        const d=w.definition,flags=(d.m_ContactFilterCallbacks?1:0)|(d.m_PreContactCallbacks?2:0);
        const p=begin('Step').world(w.id).real(dt).word(d.m_SimulationSubSteps);
        if(!flags){p.send(0);return}
        const handler=w.handler||(w.handler=pairHandler(w));
        handler.failure=null;
        p.word(flags).send(0,false,handler);
        if(handler.failure)throw handler.failure;
    }

    function fractureContours(data,offset){
        const rows=data.m_Geometry.m_Buffer?.values||[],paths=[];
        if(rows.length!==data.m_Geometry.m_Size)fail('Invalid fragment geometry');
        for(const polygon of rows){
            S.step();
            if(polygon.m_Radius!==0||polygon.m_Count<3)continue;
            const points=pointsOf(polygon.vertices,polygon.m_Count);
            paths.push(offset?points.map(x=>api.PhysicsTransform_TransformPoint(offset,x)):points);
        }
        return paths;
    }
    function splitGeometry(geometry,mask,sites,origin,translation,allocator){
        // The slice line and fragment sites are world space, while both
        // result buffers and the Voronoi calculation use the target frame.
        const transform=copy(geometry.m_Transform),slicing=translation!==undefined;
        const paths=fractureContours(geometry);
        const carve=mask&&fractureContours(mask,api.PhysicsTransform_InverseMultiplyTransform(transform,mask.m_Transform));
        const local=x=>api.PhysicsTransform_InverseTransformPoint(transform,x);
        const points=[];
        if(slicing){
            points.push(local(origin),api.PhysicsRotate_InverseRotateVector(transform.rotation,translation));
        }else span(sites,p=>points.push(local(p)));
        const packet=begin(slicing?'Slice':mask?'FragmentMasked':'Fragment');
        function writePaths(group){
            packet.word(group.length);
            for(const path of group){
                packet.word(path.length);
                for(const p of path)packet.point(p);
            }
        }
        writePaths(paths);
        if(mask)writePaths(carve);
        if(!slicing)packet.word(points.length);
        for(const point of points)packet.point(point);
        const reply=packet.send(null),ranges=[];
        function readCells(islands){
            const rejected=reply.word(),groups=reply.word(),items=[];
            for(let i=0;i<groups;i++){
                const size=reply.word();
                if(islands)ranges.push(rangeInt(items.length,size));
                for(let j=0;j<size;j++){S.step();items.push(readPolygon(reply))}
            }
            if(rejected)S.log?.('Physics Core 2D discarded '+rejected+' degenerate polygon pieces');
            return result(items,allocator);
        }
        const first=readCells(!!mask),second=readCells(false);
        reply.finish();
        return slicing?value('PhysicsDestructor+InternalSliceResult',{transform,leftGeometry:first,rightGeometry:second}):
            value('PhysicsDestructor+InternalFragmentResult',{transform,unbrokenGeometry:first,
                unbrokenGeometryIslands:result(ranges,allocator),brokenGeometry:second});
    }
    Object.assign(api,{
        PhysicsDestructor_Slice:(g,p,d,a)=>splitGeometry(g,null,null,p,d,a),
        PhysicsDestructor_Fragment:(g,s,a)=>splitGeometry(g,null,s,undefined,undefined,a),
        PhysicsDestructor_FragmentMasked:(g,m,s,a)=>splitGeometry(g,m,s,undefined,undefined,a)
    });

    if(hasDrawListener){
        // Unity holds a world read lock during WorldDrawResults. Refuse a
        // re-entrant write before dispatch so it cannot invalidate a live
        // world, mutate a partial batch, or recursively step the solver.
        function owner(x){
            if(x?.$ref)x=S.get(x);
            const key=x?.$type;
            if(key==='Unity.U2D.Physics.PhysicsWorld')return findWorld(x);
            if(x?.m_PhysicsHandle)return slots.get(x.m_PhysicsHandle.m_World0);
        }
        function writable(x){
            if(x?.$ref)x=S.get(x);
            if(owner(x)?.readingDraw)fail('Cannot write to a world during WorldDrawResults');
            if(x?.values&&x.first>=0&&x.length>0){
                for(let i=0;i<x.length;i++){
                    S.step();
                    if(owner(x.values[x.first+i])?.readingDraw)fail('Cannot write to a world during WorldDrawResults');
                }
            }
        }
        for(const name of Object.keys(api)){
            if(!/^(?:Physics(?:Body|Shape|Joint|World|Chain)|[A-Za-z]+Joint)_(?:Apply|Create|Clear|Destroy|Draw|Explode|Reset|Restore|Send|Set|Simulate|Update|Wake|Write)/.test(name))continue;
            if(name==='PhysicsWorld_CreateSnapshot')continue;
            const fn=api[name];
            api[name]=(...args)=>{
                if(activeDraw)writable(args[0]);
                return fn(...args);
            };
        }
    }
    return api;
}
