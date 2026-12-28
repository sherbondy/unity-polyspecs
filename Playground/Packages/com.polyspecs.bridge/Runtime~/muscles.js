// Unity's Humanoid joint convention uses a two-axis swing and one twist.
// The per-Avatar frame, muscle limits, toe offsets, centre weights and the
// fraction of twist delegated to a child are measured on the editor rig.
function polyMuscles(M,S){
    const {v,q,ar,vec,product,inv,qnorm,dot,sub,add,cross,mul,div,len,unit,scale,rotate,copy}=M;
    const traits=S.doc.humanTraits||{},avatars=S.doc.avatars.map((a,i)=>({
        $type:'Avatar',$asset:true,$avatar:i,name:a.name,isHuman:+a.human,isValid:+a.valid
    }));
    const fail=(message,type='System.ArgumentException')=>{throw S.exception(message,type)};
    const value=(type,fields)=>({$type:type,$struct:true,...fields});
    const holder=()=>({p:v(),q:q(),s:v(1,1,1)});
    function zero(type){
        switch(type){
            case 'HumanPose':return value(type,{bodyPosition:v(),bodyRotation:q(0,0,0,0),muscles:null});
            case 'HumanDescription':return value(type,{human:null,skeleton:null,upperArmTwist:0,lowerArmTwist:0,
                upperLegTwist:0,lowerLegTwist:0,armStretch:0,legStretch:0,feetSpacing:0,hasTranslationDoF:0});
            case 'HumanLimit':return value(type,{useDefaultValues:0,min:v(),max:v(),center:v(),axisLength:0});
            case 'HumanBone':return value(type,{boneName:null,humanName:null,limit:zero('HumanLimit')});
            case 'SkeletonBone':return value(type,{name:null,position:v(),rotation:q(0,0,0,0),scale:v()});
        }
    }
    function description(raw){
        if(!raw)return zero('HumanDescription');
        const skeleton=raw.skeleton.map(b=>value('SkeletonBone',{name:b.name,position:vec(b.position),
            rotation:vec(b.rotation),scale:vec(b.scale)}));
        const human=raw.human.map(b=>value('HumanBone',{boneName:b.boneName,humanName:b.humanName,
            limit:value('HumanLimit',{...b.limit,useDefaultValues:+b.limit.useDefaultValues,
                min:vec(b.limit.min),max:vec(b.limit.max),center:vec(b.limit.center)})}));
        return value('HumanDescription',{...raw,hasTranslationDoF:+raw.hasTranslationDoF,human,skeleton});
    }
    function combine(parent,local){
        return {p:add(parent.p,rotate(parent.q,mul(parent.s,local.p))),
            q:qnorm(product(parent.q,local.q)),s:mul(parent.s,local.s)};
    }
    const quat=(a,w)=>q(a.x,a.y,a.z,w);
    const spin=(dir,half)=>quat(scale(dir,Math.sin(half)),Math.cos(half));
    function align(a,b){
        const w=1+dot(a,b);
        return w<1e-9?M.fromTo(a,b):qnorm(quat(cross(a,b),w));
    }
    function forward(h){
        const world=[];
        for(const j of h.joints)
            world.push(j.parent<0?j.local:combine(world[j.parent],j.local));
        const [l,r,a,b]=h.model.basis.map(k=>world[k].p);
        const up=unit(sub(add(a,b),add(l,r))),across=unit(add(sub(r,l),sub(b,a)));
        const hip=world[h.model.hips];
        let center=v();
        for(const [i,weight] of h.model.weights)center=add(center,scale(world[i].p,weight));
        return {world,up,across,hip,center};
    }
    // Align the body vertical first. The twist of the shoulder and hip
    // line about that vertical gives the remaining heading. A simple
    // LookRotation here loses roll-dependent yaw in a bent torso.
    function orientation(state,rest){
        const u=state.up;
        const hips=product(state.hip.q,inv(rest.hip.q));
        const basis=product(align(rotate(hips,rest.up),u),hips);
        const lateral=align(rotate(basis,rest.across),state.across);
        return qnorm(product(qnorm(quat(scale(u,dot(u,lateral)),lateral.w)),basis));
    }
    function build(avatar,target){
        if(!avatar||!target)fail('Avatar and joint root are required','System.ArgumentNullException');
        if(!avatar.isHuman||!avatar.isValid)fail('A valid humanoid Avatar is required');
        const id=S.doc.avatars[avatar.$avatar].rig;
        return bindRig(S.doc.humanoid?.rigs[id],target);
    }
    function bindRig(rig,target){
        const model=rig?.muscles;
        if(!model)fail('No calibrated hierarchy for this Avatar');
        const explicit=Array.isArray(target),root=explicit?null:target.$node;
        if(!explicit&&(!root||root.dead))fail('The root has been destroyed');
        const paths=explicit?target.slice():['',...rig.paths];
        if(!paths.length||paths[0]!==''||new Set(paths).size!==paths.length)fail('Joint paths must start at the root and be unique');
        const names=new Map(paths.map((name,i)=>[name,i]));
        const raw=paths.map(()=>holder());
        const joints=model.joints.map((j,i)=>{
            const path=rig.paths[i],node=explicit?null:S.find(path,root),index=names.get(path);
            if(index==null||!explicit&&!node)fail('Missing Avatar joint '+path);
            const channels=j.channels.map(([id,k,x,y,z,pos,neg])=>({id,k,dir:unit(v(x,y,z)),pos,neg}));
            const local={p:vec(j.p),q:qnorm(vec(j.q)),s:vec(j.s)};
            raw[index]=local;
            const axes=j.axes.map(id=>channels.find(c=>c.id===id&&c.k>=0));
            return {node,channels,index,axes,parent:j.parent,carry:channels.find(c=>c.k<0),
                base:local.q,local};
        });
        const h={$type:'HumanPoseHandler',root,rig,model,raw,joints,disposed:false};
        const baseline=forward(h);
        h.rest={up:baseline.up,across:baseline.across,hip:{q:baseline.hip.q}};
        return h;
    }
    const factor=(c,x)=>x>=0?c.pos:c.neg;
    function drive(j,muscles){
        const swing=[0,0,0],directions=[];
        let prefix=q();
        for(const ch of j.channels){
            const amount=muscles[ch.id];
            let angle=factor(ch,amount)*amount;
            if(ch.k<0){prefix=product(prefix,spin(ch.dir,angle));continue}
            const dir=directions[ch.k]||ch.dir;
            directions[ch.k]=dir;
            swing[ch.k]+=dot(dir,ch.dir)*angle;
        }
        let yz=v();
        for(let i=1;i<3;i++)if(directions[i])yz=add(yz,scale(directions[i],Math.tan(swing[i])));
        const twist=directions[0]?spin(directions[0],swing[0]):q();
        j.local.q=qnorm(product(j.base,product(prefix,product(qnorm(quat(yz,1)),twist))));
    }
    function assign(h,pose,external){
        const m=pose.muscles;
        for(const joint of h.joints)drive(joint,m);
        const state=forward(h),i=h.model.hips,j=h.joints[i];
        const qd=product(qnorm(pose.bodyRotation),inv(orientation(state,h.rest)));
        const pos=add(scale(pose.bodyPosition,h.rig.scale),rotate(qd,sub(state.hip.p,state.center)));
        const parent=state.world[j.parent]||holder(),inverse=inv(parent.q);
        j.local.p=div(rotate(inverse,sub(pos,parent.p)),parent.s);
        j.local.q=qnorm(product(inverse,product(qd,state.hip.q)));
        if(external&&h.root){
            for(const joint of h.joints){
                if(joint.node.dead)fail('Missing Avatar joint','System.InvalidOperationException');
                joint.node.p=copy(joint.local.p);joint.node.q=copy(joint.local.q);
            }
        }
    }
    function principal(a){return a-Math.PI*Math.round(a/Math.PI)}
    const fraction=(angle,ch)=>{
        const slope=angle*ch.pos>=0?ch.pos:ch.neg;
        return Math.abs(slope)<1e-8?0:angle/slope;
    };
    // A forearm or shin inherits part of the previous joint's twist.
    // Recover that part using the plane of the hinge. For the hand and
    // foot use the missing twist axis instead. At full extension the
    // hinge may be singular, so retain the prior joint's estimate.
    function inherited(joint,delta,upstream){
        const carry=joint.carry,[x,y,z]=joint.axes;
        const expected=upstream*factor(carry,upstream);
        if(!x&&y&&z){
            const normal=unit(cross(y.dir,z.dir));
            const tangent=product(quat(carry.dir,0),delta);
            return principal(Math.atan2(dot(delta,normal),dot(tangent,normal)));
        }
        if(!x||!z)return expected;
        const direction=rotate(delta,x.dir);
        const c=dot(z.dir,carry.dir)*dot(carry.dir,direction);
        const a=dot(z.dir,direction)-c,b=-dot(z.dir,cross(carry.dir,direction));
        const radius=Math.hypot(a,b);
        if(radius<1e-6)return expected;
        const angle=Math.atan2(b,a),shift=Math.acos(M.clamp(-c/radius,-1,1));
        const l=principal((angle+shift)*.5),r=principal((angle-shift)*.5);
        return Math.abs(l-expected)<Math.abs(r-expected)?l:r;
    }
    function analyze(h,muscles){
        muscles.fill(0);
        const twists=[];
        for(const joint of h.joints){
            if(!joint.channels.length)continue;
            let delta=qnorm(product(inv(joint.base),joint.local.q));
            const carry=joint.carry;
            if(carry){
                const row=twists[carry.id],part=inherited(joint,delta,muscles[carry.id]);
                if(row){
                    const combined={pos:row.channel.pos+carry.pos,neg:row.channel.neg+carry.neg};
                    muscles[carry.id]=Math.fround(fraction(row.angle+part,combined));
                }
                delta=product(spin(carry.dir,-part),delta);
            }
            const x=joint.axes[0];
            if(x){
                const angle=principal(Math.atan2(dot(delta,x.dir),delta.w));
                muscles[x.id]=Math.fround(fraction(angle,x));
                twists[x.id]={channel:x,angle};
                delta=product(delta,spin(x.dir,-angle));
            }
            for(let k=1;k<=2;k++){
                const ch=joint.axes[k];
                if(!ch)continue;
                const angle=principal(Math.atan2(dot(delta,ch.dir),delta.w));
                muscles[ch.id]=Math.fround(fraction(angle,ch));
            }
        }
    }
    function read(h,pose,external){
        if(external&&h.root){
            const world=S.world(h.root);
            h.raw[0]={p:copy(world.p),q:copy(world.q),s:v(1,1,1)};
            for(const j of h.joints){
                if(j.node.dead)fail('Missing Avatar joint','System.InvalidOperationException');
                j.local.p=copy(j.node.p);j.local.q=qnorm(j.node.q);j.local.s=copy(j.node.s);
            }
        }
        analyze(h,pose.muscles);
        const state=forward(h),body=orientation(state,h.rest);
        const base=h.raw[0];
        pose.bodyPosition=scale(add(base.p,rotate(base.q,state.center)),1/h.rig.scale);
        pose.bodyRotation=qnorm(product(base.q,body));
        h.model.goals.forEach((goal,i)=>{
            if(!goal)return;
            const joint=state.world[goal.node],relative=product(inv(body),joint.q);
            const point=add(joint.p,rotate(joint.q,vec(goal.offset)));
            pose.ikGoalPositions[i]=scale(rotate(inv(body),sub(point,state.center)),1/h.rig.scale);
            pose.ikGoalRotations[i]=qnorm(product(relative,vec(goal.q)));
            pose.internalIkGoalRotations[i]=qnorm(product(relative,vec(goal.internal)));
        });
    }
    function handler(name,x,args){
        const [a,b]=args;
        if(name==='.ctor')return build(a,b);
        if(name==='Dispose'){x.disposed=true;x.joints=x.raw=x.root=null;return}
        if(x.disposed)fail('HumanPoseHandler has been disposed','System.ObjectDisposedException');
        if(name==='GetInternalAvatarPose'||name==='SetInternalAvatarPose'){
            const size=x.raw.length*7;
            if(S.buffers.count(a)!==size)fail('Expected seven floats per joint');
            for(let i=0;i<x.raw.length;i++){
                const item=x.raw[i];
                if(name==='SetInternalAvatarPose'){
                    const at=n=>S.buffers.get(a,i*7+n);
                    item.p=v(at(0),at(1),at(2));item.q=qnorm(q(at(3),at(4),at(5),at(6)));
                }else {
                    const row=[...ar(item.p),...ar(item.q)];
                    for(let j=0;j<7;j++)S.buffers.put(a,7*i+j,Math.fround(row[j]));
                }
            }
            return;
        }
        const pose=S.get(a);
        if(pose.muscles==null)pose.muscles=Array(x.model.count).fill(0);
        if(pose.muscles.length!==x.model.count)fail('Incorrect HumanPose muscle count');
        for(const k of ['ikGoalPositions','ikGoalRotations','internalIkGoalRotations'])
            if(pose[k]==null)pose[k]=Array.from({length:4},()=>k==='ikGoalPositions'?v():q());
        if(name==='SetHumanPose'||name==='SetInternalHumanPose')assign(x,pose,name==='SetHumanPose');
        else read(x,pose,name==='GetHumanPose');
    }
    function call(type,name,target,args){
        const x=S.get(target),[a,b]=args,k=name.slice(4);
        if(type==='HumanTrait'){
            if(name==='.ctor')return {$type:type};
            if(name==='get_BoneCount')return traits.BoneName.length;
            if(name==='get_MuscleCount')return traits.MuscleName.length;
            if(name==='get_RequiredBoneCount')return traits.RequiredBoneCount;
            if(name==='get_BoneName'||name==='get_MuscleName')return traits[k].slice();
            const row=traits[name]?.[a];
            if(row===undefined)fail('Human trait index outside the valid range','System.ArgumentOutOfRangeException');
            if(name==='MuscleFromBone'){
                if(!Number.isInteger(b)||b<0||b>2)fail('Degree of freedom must be 0, 1 or 2','System.ArgumentOutOfRangeException');
                return row[b];
            }
            return +row;
        }
        if(type==='HumanPoseHandler')return handler(name,x,args);
        if(type==='HumanPose')return S.spans('System.ReadOnlySpan`1','op_Implicit',null,[x[k]||[]]);
        if(type==='Avatar'&&name==='get_humanDescription')return description(S.doc.avatars[x.$avatar].description);
        if(name.startsWith('set_')){x[k]=copy(a);return}
        if(name.startsWith('get_'))return copy(x[k]);
        throw Error('Unknown Avatar member '+type+'.'+name);
    }
    // A controller mixes the normalized muscle channels, body frame and
    // soles *before* retargeting. Interpolating solved local rotations sends
    // a planted foot around an arc on transitions between different strides.
    // Work on a private pose, since a layer can be masked or read by a graph
    // without ever writing the scene hierarchy.
    function mixer(c,unpack,key){
        const h=c.human,rig=h.rig;
        // A shared controller has no Avatar of its own. Use the actual
        // destination rig for both direct and playable controller outputs.
        const handle=bindRig(rig,['',...rig.paths]),model=handle.model;
        const muscles=new Float32Array(model.count);
        const origin=holder(),map=handle.joints;
        const stage=Object.create(S);
        stage.map=map;
        function world(j){
            if(j===origin||!j)return origin;
            if(j.world)return j.world;
            const up=world(map[j.parent]);
            return j.world=combine(up,j.local);
        }
        function dirty(j){
            j.world=null;
            if(j.children)for(const child of j.children)dirty(child);
        }
        for(const j of map){
            const p=map[j.parent];
            if(p)(p.children||(p.children=[])).push(j);
        }
        stage.world=world;
        stage.turn=(j,r)=>{
            const p=world(map[j.parent]);
            j.local.q=qnorm(product(inv(p.q),r));dirty(j);
        };
        stage.move=(j,p)=>{
            const up=world(map[j.parent]);
            j.local.p=div(rotate(inv(up.q),sub(p,up.p)),up.s);dirty(j);
        };
        const solver=polyHumanoidIK(M,stage);
        const actor={$node:origin,human:{nodes:map,rig}};
        const bindings=model.goals.slice(0,2).map(g=>g&&inv(vec(g.q)));
        // The sole basis has +X down, -Y forward, +Z right.
        const publicFrame=q(.5,-.5,.5,.5);
        // Some human clips translate mapped joints, for example a compressed
        // spine during a landing. Keep only non-rest channels, in Avatar
        // space, and apply them before locating the body's centre. The
        // solver owns any extra stretch recorded by a foot-IK bake.
        const translations=new WeakMap();
        const rest=model.joints.map(j=>vec(j.p));
        function translationsFor(tracks){
            let items=translations.get(tracks);
            if(items)return items;
            items=[];
            for(const row of tracks.channels){
                if(row[1])continue;
                const i=row[0],joint=model.joints[i];
                if(!joint||i===model.hips||joint.index<0)continue;
                if(tracks.feet&&joint.index>=3&&joint.index<=6)continue;
                const keys=unpack(row,tracks.clock);
                if(keys.length===3&&len(sub(vec(keys),rest[i]))<1e-6)continue;
                items.push({i,keys});
            }
            translations.set(tracks,items);
            return items;
        }
        function accumulate(source,amount){
            if(source.left){
                accumulate(source.left,amount*(1-source.weight));
                accumulate(source.right,amount*source.weight);
                return;
            }
            const {tracks,time}=source;
            for(const {i,keys} of translationsFor(tracks)){
                const offset=sub(key(keys,time,false),rest[i]);
                map[i].local.p=add(map[i].local.p,scale(offset,amount));
            }
            for(const row of tracks.mix){
                const p=key(unpack(row,tracks.clock),time,false),i=row[0];
                muscles[i]+=p.x*amount;
                if(i+1<muscles.length)muscles[i+1]+=p.y*amount;
                if(i+2<muscles.length)muscles[i+2]+=p.z*amount;
            }
        }
        return delta=>{
            muscles.fill(0);
            for(let i=0;i<map.length;i++){
                const j=map[i];
                j.world=null;
                // A full extension may stretch the shin. Always solve
                // from the calibrated proportions on the next evaluation.
                j.local.p=copy(rest[i]);
            }
            accumulate(delta.recipe,1);
            assign(handle,{bodyPosition:scale(delta.bodyP,1/rig.scale),bodyRotation:delta.bodyQ,muscles},false);
            if(delta.soles&&delta.feet){
                const pass=solver.frame(actor);
                pass.goals.length=2;
                for(let side=0;side<2;side++){
                    const g=pass.goals[side],sole=delta.soles[side],binding=bindings[side];
                    const weight=delta.feet[side]?.weight;
                    if(!g||!sole||!binding||!weight)continue;
                    const height=rig.scale*c.config.feet[side];
                    g.position=sub(sole.p,rotate(sole.q,v(height,0,0)));
                    g.rotation=qnorm(product(sole.q,publicFrame));
                    // The measured lower-leg flexion axis stays defined even
                    // at full extension, where a cross product flips sign.
                    const bend=map[rig.limbs[side][1]].axes[2];
                    if(bend)g.flex=scale(bend.dir,-1);
                    g.binding=binding;
                    // IK On Feet enables the pass for the blended pose. The
                    // soles already include the crossfade. Applying its
                    // fraction again shortens the reach during a transition.
                    g.positionWeight=g.rotationWeight=1;
                }
                solver.solve(actor,pass);
            }
            const result=Object.create(null);
            for(let i=0;i<map.length;i++){
                const node=h.nodes[i];
                if(!node||model.joints[i].index<0)continue;
                const {p,q}=map[i].local;
                result[node.id+'_p']=p;
                result[node.id+'_q']=q;
            }
            return result;
        };
    }
    return {avatars,call,zero,build,read,assign,mixer};
}
