// A graph evaluation owns its streams. Jobs see the accumulated pose,
// never the partially applied scene. Inputs and scene handles stay read-only.
function polyAnimationJobs(M,S){
    const {copy,v,q,add,sub,scale,product,inv,rotate,qnorm,mul,clamp,transformPoint,transformProduct}=M;
    const A='Animations.',rigs=new WeakMap(),jobs=S.doc.types?.$animationJobs||{};
    const fail=(message,kind='InvalidOperationException')=>{throw S.exception(message,'System.'+kind)};
    const handles=t=>t.startsWith(A)&&/^(?:Animation(?:Human)?Stream|Animation(?:Scene|Stream)HandleUtility|AnimatorJobExtensions|(?:Transform|Property)(?:Scene|Stream)Handle|MuscleHandle)$/.test(t.slice(A.length));
    function create(type,value){
        const calls=jobs[type];
        if(!calls||!Number.isInteger(calls.ProcessAnimation)||!Number.isInteger(calls.ProcessRootMotion))
            fail('Unregistered IAnimationJob '+type);
        return {type,calls,data:copy(S.get(value)),process:true};
    }
    function access(job,type,name,arg){
        if(!job)fail('Expected an AnimationScriptPlayable');
        if(name==='SetProcessInputs'){job.process=!!arg;return}
        if(name==='GetProcessInputs')return +job.process;
        if(job.type!==type)fail('Expected job type '+job.type+', received '+type,'InvalidCastException');
        if(name==='GetJobData')return copy(job.data);
        job.data=copy(S.get(arg));
    }
    function owner(rig){
        if(!rig?.$node||rig.$node.dead)fail('Animator was removed');
        let data=rigs.get(rig);
        if(!data){
            data={rig,stream:new Map(),scene:new Map(),properties:new Map(),opened:null};
            rigs.set(rig,data);
        }
        return data;
    }
    function child(root,n){
        for(let i=0;n&&i<129;i++,n=S.map[n.parent])if(n===root)return true;
        return false;
    }
    function batch(rig,ctx,node,pose){
        const data=owner(rig),dt=Math.fround((node?.frame?.deltaTime??S.time.deltaTime??0)*(node?.frame?.effectiveSpeed??1));
        const lifetime={active:true,rootPass:false};
        const units=rig.human?.rig.scale||1;
        function stream(n,values,readOnly){
            const motion=ctx.motion.get(n);
            let velocity=v(),angular=v();
            if(motion&&dt!==0){
                velocity=scale(motion.p,1/(dt*units));
                const angle=M.toAngleAxis(motion.q,true);
                angular=scale(angle.axis,(angle.angle>Math.PI?angle.angle-2*Math.PI:angle.angle)/dt);
            }
            return {$type:A+'AnimationStream',$stream:{data,ctx,node:n,pose:values,dt,readOnly,lifetime,motion,
                velocity,angular,changed:false,inputs:[],world:new Map()}};
        }
        const result=stream(node,pose,false);
        for(const edge of node?.inputs||[]){
            const n=edge?.src;
            result.$stream.inputs.push(n&&ctx.samples.has(n)?stream(n,ctx.samples.get(n),true):null);
        }
        return result;
    }
    function live(x){return !!(x?.lifetime.active&&!x.data.rig.$node.dead)}
    function check(x){
        if(!live(x))fail('The animation stream is no longer valid');
        return x;
    }
    function edit(x){if(x.readOnly)fail('Cannot write to an input animation stream')}
    function evaluate(rig,ctx,n,pose){
        const stream=batch(rig,ctx,n,pose),x=stream.$stream,job=n.job;
        try{
            const root=job.calls.ProcessRootMotion,body=job.calls.ProcessAnimation;
            x.lifetime.rootPass=true;
            S.jobs.execute(root,[job.data,stream]);
            x.lifetime.rootPass=false;
            S.jobs.execute(body,[job.data,stream]);
            if(x.bodyChanged){
                // A job can change both its root delta and its Humanoid pose.
                // Keep these local to the output node. Inputs can feed other
                // branches, and an opened stream later reads the committed pose.
                const {bodyP,bodyQ}=x.humanoid.c.human.previous;
                x.motion={p:v(),q:q(),...x.motion,bodyP,bodyQ};
                ctx.motion.set(n,x.motion);
            }
            if(x.changed){
                const omega=M.len(x.angular),angle=omega*x.dt*.5;
                const k=omega>1e-9?Math.sin(angle)/omega:0;
                ctx.motion.set(n,{...x.motion,p:scale(x.velocity,x.dt*(rig.human?.rig.scale||1)),q:q(x.angular.x*k,x.angular.y*k,x.angular.z*k,Math.cos(angle))});
            }
        }finally{x.lifetime.active=false}
    }
    function animator(name,args){
        const [rig,t,type,key,pointer]=args,data=owner(rig);
        if(name==='AddJobDependency'){
            // The bridge executes scheduled CPU jobs before handing out a
            // completed handle. Validate it without consuming the caller's copy.
            S.jobs.handle('Complete',copy(S.get(t)),[]);return;
        }
        if(name==='OpenAnimationStream'){
            if(data.opened&&live(data.opened.$stream)||!rig.$enabled||!S.active(rig.$node))return 0;
            const ctx={props:Object.create(null),motion:new Map()};
            data.opened=batch(rig,ctx,null,Object.create(null));
            S.write(t,data.opened);
            return 1;
        }
        if(name==='CloseAnimationStream'){
            const stream=S.get(t);
            if(!stream?.$stream||data.opened!==stream)fail('Animation stream belongs to a different animator');
            stream.$stream.lifetime.active=false;
            data.opened=null;
            S.write(t,{$type:A+'AnimationStream'});
            return;
        }
        const scene=name.includes('Scene'),map=scene?data.scene:data.stream;
        if(name.startsWith('ResolveAll')){
            for(const h of map.values())h.resolved=valid(h,data);
            return;
        }
        if(name.startsWith('UnbindAll')){
            for(const h of map.values())h.dead=true;
            map.clear();
            if(!scene)data.properties.clear();
            return;
        }
        const custom=name==='BindCustomStreamProperty',property=name.endsWith('Property');
        const n=custom?rig.$node:t?.$node;
        if(!n||n.dead)fail('Expected a live transform','ArgumentNullException');
        if(!scene&&!child(rig.$node,n))fail('Transform is outside the animator hierarchy','ArgumentException');
        const prop=custom?t:key;
        if(property&&(typeof prop!=='string'||!prop))fail('Missing property name','ArgumentException');
        const tag=A+(property?'Property':'Transform')+(scene?'Scene':'Stream')+'Handle';
        const id=JSON.stringify([tag,n.id,type,prop,!!pointer]);
        let h=map.get(id);
        if(!h){
            h={id,n,owner:data,scene,custom,property,type,key:prop,pointer:!!pointer,resolved:false};
            if(custom){
                if(![5,6,10].includes(type))fail('Invalid custom stream property type','ArgumentException');
                h.kind=type;
            }
            map.set(id,h);
        }
        return {$type:tag,$binding:h};
    }
    function valid(h,data){
        return !!(h&&!h.dead&&h.owner===data&&!h.n.dead&&(h.scene||child(data.rig.$node,h.n)));
    }
    function stream(name,s,a){
        if(name==='get_isValid')return +live(s);
        check(s);
        switch(name){
            case 'get_deltaTime':return s.dt;
            case 'get_isHumanStream':return +!!s.data.rig.human;
            case 'get_inputStreamCount':return s.inputs.length;
            case 'GetInputStream':case 'GetInputWeight':
                if(!Number.isInteger(a)||a<0||a>=s.inputs.length)fail('Invalid animation input','IndexOutOfRangeException');
                if(name==='GetInputWeight')return s.node.weights[a]||0;
                return s.inputs[a]||{$type:A+'AnimationStream'};
            case 'get_velocity':return copy(s.velocity);
            case 'get_angularVelocity':return copy(s.angular);
            case 'set_velocity':edit(s);s.velocity=copy(S.get(a));s.changed=true;return;
            case 'set_angularVelocity':edit(s);s.angular=copy(S.get(a));s.changed=true;return;
            case 'get_rootMotionPosition':return copy(s.motion?.p||v());
            case 'get_rootMotionRotation':return copy(s.motion?.q||q());
            case 'CopyAnimationStreamMotion':{
                edit(s);
                const other=check(S.get(a)?.$stream);
                s.velocity=copy(other.velocity);s.angular=copy(other.angular);s.motion=other.motion;s.changed=true;return;
            }
            case 'AsHuman':
                if(!s.data.rig.human)fail('A Humanoid avatar is required');
                return {$type:A+'AnimationHumanStream',$stream:s};
        }
        fail('Unknown animation stream method '+name);
    }
    function apply(s,h,name,args){
        const validHandle=live(s)&&valid(h,s.data);
        if(name==='IsValid')return +validHandle;
        if(name==='IsResolved')return +(validHandle&&h.resolved);
        check(s);
        if(!validHandle)fail('Invalid animation handle or wrong animator');
        h.resolved=true;
        if(name==='Resolve')return;
        if(h.property)return property(s,h,name,args[1]);
        return transform(s,h,name,args);
    }
    function value(s,n,key){
        const id=n.id+'_'+key;
        const prop=s.ctx.props[id];
        return s.pose[id]??(prop&&!prop.streamOnly?prop.rest:n[key]);
    }
    function local(s,n,scene){
        return scene?n:{p:value(s,n,'p'),q:value(s,n,'q'),s:value(s,n,'s')};
    }
    function change(s,n,key,next,masked=false){
        edit(s);
        const id=n.id+'_'+key;
        if(masked&&Object.hasOwn(s.pose,id))return;
        if(s.humanoid)s.humanoid.pose=null;
        s.ctx.props[id]||={id,n,key,rest:copy(n[key]),streamOnly:true};
        s.pose[id]=key==='q'?M.localRotation(next):M.single(next);
    }
    // Compose the affine basis for non-uniform parents. Multiplying
    // component scales first drops shear from rotated descendants.
    function world(s,n,scene,depth=0){
        if(!n)return null;
        if(depth>128)fail('Animation skeleton cycle');
        const parent=world(s,S.map[n.parent],scene,depth+1);
        const t=local(s,n,scene),saved=scene?null:s.world.get(n);
        if(saved&&saved.parent===parent&&saved.p===t.p&&saved.q===t.q&&saved.s===t.s)return saved;
        const matrix=M.localMatrix(t,false);
        const result={p:t.p,q:t.q,s:t.s,parent,
            matrix:parent?M.composeMatrix(parent.matrix,matrix):matrix,
            rotation:parent?transformProduct(parent.rotation,S.relativeRotation(parent.scale,t.q)):copy(t.q),
            scale:parent?mul(parent.scale,t.s):copy(t.s)};
        if(!scene)s.world.set(n,result);
        return result;
    }
    function inversePoint(n,p){
        if(!n)return copy(p);
        return transformPoint(n,inversePoint(n.parent,p),true,false,false);
    }
    function matrix(cols){
        const result={$type:'Matrix4x4'};
        for(let i=0;i<4;i++){
            const c=cols[i];
            result['m0'+i]=c.x;result['m1'+i]=c.y;result['m2'+i]=c.z;result['m3'+i]=+(i===3);
        }
        return result;
    }
    function writeWorld(s,n,p,r,masked=false){
        const w=world(s,S.map[n.parent],false);
        if(p)change(s,n,'p',inversePoint(w,p),masked);
        if(r)change(s,n,'q',w?S.relativeRotation(w.scale,transformProduct(inv(w.rotation),r)):r,masked);
    }
    function transform(s,h,name,args){
        const n=h.n,[,a,b,c,d]=args;
        switch(name){
            case 'GetPositionReadMask':return +Object.hasOwn(s.pose,n.id+'_p');
            case 'GetRotationReadMask':return +Object.hasOwn(s.pose,n.id+'_q');
            case 'GetScaleReadMask':return +Object.hasOwn(s.pose,n.id+'_s');
            case 'GetLocalPosition':return copy(h.scene?n.p:value(s,n,'p'));
            case 'GetLocalRotation':return copy(h.scene?n.q:value(s,n,'q'));
            case 'GetLocalScale':return copy(h.scene?n.s:value(s,n,'s'));
            case 'GetPosition':return copy(world(s,n,h.scene).matrix[3]);
            case 'GetRotation':return copy(world(s,n,h.scene).rotation);
            case 'GetLocalToParentMatrix':return matrix(M.localMatrix(local(s,n,h.scene),false));
            case 'GetLocalToWorldMatrix':return matrix(world(s,n,h.scene).matrix);
            case 'GetGlobalTR':{
                const w=world(s,n,h.scene);
                S.write(a,copy(w.matrix[3]));S.write(b,copy(w.rotation));return;
            }
            case 'GetLocalTRS':{
                const t=local(s,n,h.scene);
                S.write(a,copy(t.p));S.write(b,copy(t.q));S.write(c,copy(t.s));return;
            }
        }
        if(h.scene)fail('Scene transforms are read-only');
        switch(name){
            case 'SetLocalPosition':return change(s,n,'p',S.get(a));
            case 'SetLocalScale':return change(s,n,'s',S.get(a));
            case 'SetLocalRotation':return change(s,n,'q',S.get(a));
            case 'SetPosition':return writeWorld(s,n,S.get(a),null);
            case 'SetRotation':return writeWorld(s,n,null,S.get(a));
            case 'SetGlobalTR':return writeWorld(s,n,S.get(a),S.get(b),c);
            case 'SetLocalTRS':
                change(s,n,'p',S.get(a),d);change(s,n,'q',S.get(b),d);change(s,n,'s',S.get(c),d);return;
        }
        fail('Unsupported transform handle call '+name);
    }
    const muscleDefs=S.doc.streamMuscles||[];
    function muscle(index){
        const row=muscleDefs[index];
        if(!row)fail('Unknown Humanoid muscle','ArgumentOutOfRangeException');
        return {$type:A+'MuscleHandle',$struct:true,index,humanPartDof:row[0],dof:row[1],name:row[2]};
    }
    function muscleCall(name,x,args,param){
        if(name==='get_muscleHandleCount')return muscleDefs.length;
        if(name==='GetMuscleHandles'){
            const a=args[0];
            if(!a||a.length<muscleDefs.length)fail('Insufficient MuscleHandle storage','ArgumentException');
            for(let i=0;i<muscleDefs.length;i++)a[i]=muscle(i);
            return;
        }
        if(name==='.ctor'){
            const part=args.length===2?args[0]:param==='HeadDof'?1:0,dof=args[args.length-1];
            return muscle(muscleDefs.findIndex(row=>row[0]===part&&row[1]===dof));
        }
        return muscle(x?.index??0)[name.slice(4)];
    }
    function projected(s){
        const rig=s.data.rig,h=rig.human;
        if(!h||!S.doc.humanoidIK)fail('Humanoid stream has no Avatar');
        // Run the existing IK solver against the graph pose. A downstream
        // mixer may apply a partial weight, or ignore this input entirely.
        const layer=Object.create(S);
        layer.world=n=>{
            const w=world(s,n,false);
            return {p:w.matrix[3],q:w.rotation,s:w.scale};
        };
        layer.move=(n,p)=>writeWorld(s,n,p,null);
        layer.turn=(n,r)=>writeWorld(s,n,null,r);
        layer.project=(n,p,inverse)=>{
            const w=world(s,n,false);
            return inverse?inversePoint(w,p):add(w.matrix[3],M.transformColumn(w.matrix,p));
        };
        const ik=polyHumanoidIK(M,layer),motion=s.motion||h.previous||{};
        const hips=h.nodes[h.rig.links[0]],root=rig.$node;
        const w=layer.world(root),hip=hips?layer.world(hips):w;
        const previous={...motion,bodyP:copy(motion.bodyP??layer.project(root,hip.p,true)),
            bodyQ:copy(motion.bodyQ??qnorm(product(inv(w.q),hip.q)))};
        const c={$node:root,human:{...h,previous}};
        const pass=ik.frame(c);
        // With no authored hint Unity uses the elbow itself, or the knee
        // plus a quarter of humanScale along the foot goal's forward axis.
        // Recompute on opening a solved pose. An IK job can turn that foot.
        for(let i=0;i<pass.goals.length;i++){
            const g=pass.goals[i];
            if(!g||g.hintWeight||!g.binding)continue;
            const mid=layer.world(g.lower).p;
            if(i<2){
                const direction=qnorm(product(layer.world(g.end).q,inv(g.binding)));
                g.hint=add(mid,rotate(direction,mul(w.s,v(0,0,h.rig.scale*.25))));
            }else g.hint=copy(mid);
        }
        pass.weights=[1,0,1,0,.5];
        return {c,layer,ik,pass};
    }
    function muscles(s,state,name,handle,next){
        const {rig}=s.data,h=rig.human;
        if(!rig.avatar||!h.rig.muscles)fail('A calibrated Avatar is required for muscle access');
        const model=state.handler||=S.muscles.build(rig.avatar,['',...h.rig.paths]);
        let pose=state.pose;
        if(!pose){
            pose=state.pose={muscles:Array(model.model.count).fill(0),ikGoalPositions:[],ikGoalRotations:[],internalIkGoalRotations:[]};
            for(let i=0;i<model.joints.length;i++){
                const n=h.nodes[i];
                if(!n)fail('Missing Avatar joint '+i);
                const t=local(s,n,false),dst=model.joints[i].local;
                dst.p=copy(t.p);dst.q=copy(t.q);dst.s=copy(t.s);
            }
            S.muscles.read(model,pose,false);
        }
        const index=handle?.index??0;
        if(name==='GetMuscle')return pose.muscles[index];
        edit(s);
        if(name==='ResetToStancePose')pose.muscles.fill(0);
        else pose.muscles[index]=Math.fround(next);
        S.muscles.assign(model,pose,false);
        for(let i=0;i<model.joints.length;i++){
            const n=h.nodes[i],t=model.joints[i].local;
            change(s,n,'q',t.q);
            if(i===h.rig.links[0])change(s,n,'p',t.p);
        }
        state.pose=pose;
    }
    function human(type,name,x,args,param){
        if(type==='MuscleHandle')return muscleCall(name,x,args,param);
        const s=x?.$stream;
        if(name==='get_isValid')return +!!(live(s)&&s.data.rig.human);
        check(s);
        const units=s.data.rig.human?.rig.scale||1;
        if(name==='get_leftFootVelocity'||name==='get_rightFootVelocity'){
            // Motion streams express sole displacement in the previous foot
            // frame. A pose pass or a zero-length evaluation has no velocity.
            const foot=s.motion?.soles?.[name==='get_leftFootVelocity'?0:1];
            return s.lifetime.rootPass&&foot&&s.dt?scale(foot.shift,1/(s.dt*units)):v();
        }
        const state=s.humanoid||=projected(s);
        const {layer,c,ik,pass}=state,root=c.$node,previous=c.human.previous;
        const [a,b]=args;
        const r=layer.world(root).q;
        if(name.startsWith('Set')||name.startsWith('set_')||name==='SolveIK')edit(s);
        switch(name){
            case 'get_humanScale':return c.human.rig.scale;
            case 'get_leftFootHeight':return s.data.rig.leftFeetBottomHeight;
            case 'get_rightFootHeight':return s.data.rig.rightFeetBottomHeight;
            case 'get_bodyPosition':return layer.project(root,previous.bodyP,false);
            case 'get_bodyRotation':return qnorm(product(r,previous.bodyQ));
            case 'get_bodyLocalPosition':return scale(previous.bodyP,1/units);
            case 'get_bodyLocalRotation':return copy(previous.bodyQ);
            case 'set_bodyPosition':case 'set_bodyRotation':
                s.bodyChanged=true;return ik.body(c,name,S.get(a));
            case 'set_bodyLocalPosition':
                s.bodyChanged=true;return ik.body(c,'set_bodyPosition',layer.project(root,scale(S.get(a),units),false));
            case 'set_bodyLocalRotation':
                s.bodyChanged=true;return ik.body(c,'set_bodyRotation',qnorm(product(r,S.get(a))));
            case 'SetLookAtPosition':pass.look=copy(S.get(a));return;
            case 'SetLookAtBodyWeight':pass.weights[1]=clamp(a);return;
            case 'SetLookAtHeadWeight':pass.weights[2]=clamp(a);return;
            case 'SetLookAtEyesWeight':pass.weights[3]=clamp(a);return;
            case 'SetLookAtClampWeight':pass.weights[4]=clamp(a);return;
            case 'GetMuscle':case 'SetMuscle':case 'ResetToStancePose':return muscles(s,state,name,S.get(a),b);
            case 'SolveIK':{
                // The solver stretches a limb near full extension. Humanoid
                // streams keep the solved rotations on the input skeleton.
                const segments=[];
                for(const g of pass.goals)if(g?.positionWeight&&g.stretch>0){
                    for(const n of [g.lower,g.end])segments.push([n,value(s,n,'p')]);
                }
                ik.solve(c,pass);
                for(const [n,p] of segments)if(p!==value(s,n,'p'))change(s,n,'p',p);
                const masses=c.human.rig.muscles?.weights;
                if(masses){
                    let center=v();
                    for(const [i,weight] of masses)
                        center=add(center,scale(layer.world(c.human.nodes[i]).p,weight));
                    previous.bodyP=layer.project(root,center,true);
                    s.bodyChanged=true;
                }
                return;
            }
        }
        const g=pass.goals[a];
        function goalFrame(){
            const basis=c.human.rig.goalFrames?.[a];
            return basis?M.vec(basis):q();
        }
        if(!g)fail('Invalid or missing Humanoid limb','ArgumentException');
        switch(name){
            // A sampled clip may have a separate foot contact or hand
            // target. FromPose reads the joint and its Avatar basis.
            case 'GetGoalPositionFromPose':return copy(layer.world(g.end).p);
            case 'GetGoalRotationFromPose':return qnorm(product(layer.world(g.end).q,g.binding?inv(g.binding):g.axes));
            case 'GetGoalPosition':return copy(g.position);
            case 'GetGoalRotation':return copy(g.rotation);
            case 'GetGoalLocalPosition':return scale(layer.project(root,g.position,true),1/units);
            case 'GetGoalLocalRotation':return qnorm(product(product(inv(r),g.rotation),goalFrame()));
            case 'SetGoalPosition':g.position=copy(S.get(b));return;
            case 'SetGoalRotation':g.rotation=qnorm(S.get(b));return;
            case 'SetGoalLocalPosition':g.position=layer.project(root,scale(S.get(b),units),false);return;
            case 'SetGoalLocalRotation':g.rotation=qnorm(product(product(r,S.get(b)),inv(goalFrame())));return;
            case 'GetHintPosition':return copy(g.hint);
            case 'SetHintPosition':g.hint=copy(S.get(b));return;
            case 'GetHintWeightPosition':return g.hintWeight;
            case 'GetGoalWeightPosition':return g.positionWeight;
            case 'GetGoalWeightRotation':return g.rotationWeight;
            case 'SetHintWeightPosition':g.hintWeight=clamp(b);return;
            case 'SetGoalWeightPosition':g.positionWeight=clamp(b);return;
            case 'SetGoalWeightRotation':g.rotationWeight=clamp(b);return;
        }
        fail('Unsupported Humanoid stream call '+name);
    }
    const fields={m_LocalPosition:'p',localPosition:'p',m_LocalRotation:'q',localRotation:'q',m_LocalScale:'s',localScale:'s'};
    function resolve(h,kind){
        if(h.slot){
            if(h.slot.kind!==kind)fail('Incompatible animation handle property type');
            return h.slot;
        }
        const {n,id,key,custom}=h;
        if(custom){
            if(kind!==h.kind)fail('Incompatible custom property type');
            return h.slot={kind,id:'custom_'+key,key,read:()=>0};
        }
        const type=h.type?.name||h.type;
        const parts=key.split('.');
        if((type==='Transform'||type==='RectTransform')&&parts.length===2&&Object.hasOwn(fields,parts[0])){
            const field=fields[parts[0]],axis=parts[1];
            if(kind!==5||!(field==='q'?['x','y','z','w']:['x','y','z']).includes(axis))fail('Unsupported transform channel '+key);
            return h.slot={kind,id:n.id+'_'+field,key:field,axis};
        }
        const component=S.component(n,type);
        if(!component)fail('Missing component for '+key);
        if(h.pointer!==(kind===11))fail('Reference property type mismatch');
        const tag=kind===5?'f':kind===10?'i':kind===6?'b':'o';
        let channel='field:'+tag+':'+type+':'+key;
        if(key==='m_Enabled'&&component.$enabled!=null){
            if(kind!==6)fail('The enabled property is a boolean');
            const read=a=>a===undefined?+!!component.$enabled:S.call(type,'set_enabled',component,[a]);
            return h.slot={kind,id:n.id+'_'+channel,key:channel,read};
        }
        if(type==='GameObject'&&(key==='m_IsActive'||key==='activeSelf')){
            if(kind!==6)fail('The active property is a boolean');
            return h.slot={kind,id:n.id+'_active',key:'active',read:a=>a===undefined?+!!n.active:S.call(type,'SetActive',component,[a])};
        }
        if(type==='Light'&&(key==='m_Intensity'||key==='m_Range'||key==='m_SpotAngle')){
            const k=key.slice(2,3).toLowerCase()+key.slice(3);
            if(kind!==5)fail('Expected a float property');
            return h.slot={kind,id:n.id+'_lamp'+key.slice(2),key,read:a=>S.call(type,a===undefined?'get_'+k:'set_'+k,component,a===undefined?[]:[a])};
        }
        if(parts.some(p=>!p||p.startsWith('$')||p==='__proto__'||p==='prototype'||p==='constructor'))fail('Invalid field path');
        let obj=component;
        for(const p of parts){
            if(obj==null||!Object.hasOwn(obj,p))fail('Unbound field '+type+'.'+key);
            obj=obj[p];
        }
        let read;
        if(kind===11){
            const leaf=parts.pop();
            read=value=>{
                let parent=component;
                for(const p of parts)parent=parent[p];
                if(value===undefined){
                    const o=parent[leaf];
                    if(o?.$type==='EntityId')return copy(o);
                    return o?S.entityId(o):S.zero('EntityId');
                }
                if(parent[leaf]?.$type==='EntityId')parent[leaf]=copy(value);
                else parent[leaf]=objectFor(value);
            };
        }else read=S.animation.propertyChannel(n,channel);
        if(!read)fail('Unsupported property '+key);
        return h.slot={kind,id:n.id+'_'+channel,key:channel,read};
    }
    function objectFor(id){
        const raw=id?.m_rawData??id?.m_Data;
        if(raw==null)fail('An EntityId is required');
        return S.resources.call('EntityIdToObject',id);
    }
    function property(s,h,name,input){
        const kind=name.endsWith('Float')?5:name.endsWith('Bool')?6:name.endsWith('Int')?10:11;
        if(name==='GetReadMask'){
            const id=h.custom?'custom_'+h.key:h.slot?.id;
            return +(id!=null&&Object.hasOwn(s.pose,id));
        }
        const slot=resolve(h,kind),node=h.n;
        if(name.startsWith('Get')){
            if(slot.axis)return (h.scene?node[slot.key]:value(s,node,slot.key))[slot.axis];
            const v=h.scene?slot.read():s.pose[slot.id]??slot.read();
            return kind===6?+!!v:kind===10?v|0:kind===5?Math.fround(v):copy(v);
        }
        edit(s);
        if(h.scene)fail('Scene properties are read-only');
        const x=S.get(input);
        if(slot.axis){
            const p=copy(value(s,node,slot.key));
            p[slot.axis]=x;
            change(s,node,slot.key,p);
            return;
        }
        const id=slot.id;
        s.ctx.props[id]||={id,n:node,key:slot.key,channel:slot.read,rest:slot.read(),discrete:kind!==5};
        s.pose[id]=kind===6?+!!x:kind===10?x|0:kind===5?Math.fround(x):copy(x);
    }
    function bulk(name,args){
        const s=check(S.get(args[0])?.$stream),handles=S.get(args[1]),values=S.get(args[2]),mask=args[3];
        const b=S.buffers,n=b.count(handles),write=name.startsWith('Write');
        if(n>b.count(values))fail('Not enough property entries','ArgumentException');
        const suffix=name.endsWith('Floats')?'Float':name.endsWith('Ints')?'Int':'EntityId';
        const rows=[];
        for(let i=0;i<n;i++){
            const h=b.get(handles,i)?.$binding;
            if(!valid(h,s.data)||!h.property||write&&h.scene)fail('Invalid property handle');
            resolve(h,suffix==='Float'?5:suffix==='Int'?10:11);
            rows.push(h);
        }
        for(let i=0;i<n;i++){
            const h=rows[i];
            h.resolved=true;
            if(write){
                if(!mask||!property(s,h,'GetReadMask'))property(s,h,'Set'+suffix,b.get(values,i));
            }else b.put(values,i,property(s,h,'Get'+suffix));
        }
    }
    function call(type,name,x,args,param){
        const key=type.slice(A.length);
        if(key==='AnimatorJobExtensions')return animator(name,args);
        if(key==='AnimationStream')return stream(name,x?.$stream,args[0]);
        if(key.endsWith('HandleUtility'))return bulk(name,args);
        if(key==='AnimationHumanStream'||key==='MuscleHandle')return human(key,name,x,args,param);
        return apply(S.get(args[0])?.$stream,x?.$binding,name,args);
    }
    return {handles,create,access,evaluate,call};
}
