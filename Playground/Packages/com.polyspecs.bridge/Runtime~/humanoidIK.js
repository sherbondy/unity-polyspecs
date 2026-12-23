// Runtime goals are in Unity world space. The exporter samples the
// avatar-specific difference between hand/foot bones and Mecanim goals.
// This solver operates on the current pose after root motion and before
// LateUpdate. It never replaces, detects or names a game-side solver.
function polyHumanoidIK(M,S){
    const {v,q,copy,add,sub,mul,scale,unit,dot,cross,len,clamp,rotate,product,inv,qnorm,fromTo,slerp,axisAngle,deg}=M;
    const rot=(a,b)=>qnorm(product(a,b));
    const reject=(p,axis)=>sub(p,scale(axis,dot(p,axis)));
    const position=(w,local)=>add(w.p,rotate(w.q,mul(w.s,local)));
    function frame(c){
        const h=c.human,rig=h.rig,w=S.world(c.$node),sample=h.previous;
        const goals=(rig.limbs||[]).map((indices,i)=>{
            const [upper,lower,end]=indices.map(k=>h.nodes[k]);
            if(!upper||!lower||!end||upper.dead||lower.dead||end.dead)return null;
            const tip=S.world(end),data=sample?.goals?.[i];
            const offset=data?.p||v(),axes=data?.q||q(),weights=data?.w||v();
            const channel=i<2?0:2;
            return {upper,lower,end,axes,upperTwist:rig.twist?.[channel]??.5,lowerTwist:rig.twist?.[channel+1]??.5,
                upperNeutral:rig.muscles?.joints[indices[0]]?.q||rig.neutral?.[i]?.[0],
                tipNeutral:rig.muscles?.joints[indices[2]]?.q||rig.neutral?.[i]?.[1],
                stretch:rig.stretch?.[channel/2]??0,binding:data?.axes,flex:data?.flex,
                position:position(tip,offset),rotation:rot(tip.q,axes),
                hint:data?position(w,data.hint):copy(S.world(lower).p),
                positionWeight:weights.x,rotationWeight:weights.y,hintWeight:weights.z};
        });
        return {goals,look:null,weights:null};
    }
    function roll(delta,axis,amount){
        const sign=delta.w<0?-1:1;
        const angle=2*Math.atan2(sign*dot(delta,axis),Math.abs(delta.w));
        return axisAngle(angle*amount*deg,axis);
    }
    function sharedRoll(neutral,from,to,initial,boneAxis,amount){
        // Compare both orientations to the same neutral frame. Projecting
        // only the delta quaternion also counts swing when a limb changes
        // direction, especially during an overhead reach.
        const a=rot(from,inv(neutral)),b=rot(to,inv(neutral));
        const u=dot(a,initial),w=dot(b,boneAxis);
        const delta=Math.atan2(w*a.w-u*b.w,b.w*a.w+u*w);
        return axisAngle((delta-Math.PI*Math.round(delta/Math.PI))*2*amount*deg,boneAxis);
    }
    function bend(state,index,root){
        const {upper,lower,end,axes}=state;
        const pw=clamp(state.positionWeight),rw=clamp(state.rotationWeight),hw=clamp(state.hintWeight);
        if(!pw&&!rw&&!hw)return;
        const a=S.world(upper);
        let b=S.world(lower),e=S.world(end);
        const wanted=rot(state.rotation,state.binding||inv(axes));
        // GetIKPosition reports a clip goal. A user-specified position,
        // however, targets the actual wrist or ankle joint itself.
        const target=pw?state.position:e.p;
        if(pw&&state.stretch>0){
            const rest=len(sub(b.p,a.p))+len(sub(e.p,b.p));
            if(rest>1e-7){
                // Ease into stretch over the final part of the available
                // reach. At 1 + limit the Avatar reaches its maximum length.
                const limit=state.stretch;
                const over=clamp(len(sub(target,a.p))/rest-(1-limit),0,2*limit);
                const factor=1+pw*over*over/(4*limit);
                if(factor>1){
                    S.move(lower,add(a.p,scale(sub(b.p,a.p),factor)));
                    S.move(end,add(a.p,scale(sub(e.p,a.p),factor)));
                    b=S.world(lower);e=S.world(end);
                }
            }
        }
        const upperAxis=sub(b.p,a.p),lowerAxis=sub(e.p,b.p),span=sub(e.p,a.p);
        const u=len(upperAxis),l=len(lowerAxis);
        if((pw||hw)&&u>1e-7&&l>1e-7){
            const ray=sub(target,a.p);
            const axis=unit(len(ray)>1e-7?ray:len(span)>1e-7?span:upperAxis);
            const distance=clamp(len(ray),Math.max(1e-7,Math.abs(u-l)),u+l);
            let normal=cross(upperAxis,lowerAxis);
            if(len(normal)<1e-6){
                const hint=hw?sub(state.hint,a.p):rotate(root.q,v(0,0,index<2?1:-1));
                normal=cross(hint,upperAxis);
                if(len(normal)<1e-6)normal=cross(Math.abs(axis.y)<.9?v(0,1,0):v(1),upperAxis);
            }
            const flex=state.flex,preferred=flex&&len(flex)>.5&&len(flex)<2;
            if(preferred)normal=rotate(b.q,unit(flex));
            normal=unit(normal);
            // For a tilted hinge only the projections in the hinge
            // plane change. Solve their included angle by the cosine law.
            const u0=reject(upperAxis,normal),l0=reject(lowerAxis,normal);
            const before=Math.atan2(dot(normal,cross(u0,l0)),dot(u0,l0));
            const along=dot(upperAxis,normal)+dot(lowerAxis,normal);
            const after=Math.acos(clamp((distance*distance-along*along-dot(u0,u0)-dot(l0,l0))/
                Math.max(1e-12,2*len(u0)*len(l0)),-1,1));
            // Flexion happens once. Four damped aim corrections reproduce
            // the measured partial reach without straightening a partially
            // flexed elbow. A zero position weight can still use hints.
            if(pw>0){
                const swing=slerp(q(),axisAngle((after-before)*deg,normal),pw,true);
                S.turn(lower,rot(swing,b.q));
                const line=sub(S.world(end).p,a.p);
                let aim=unit(line);
                if(pw===1)aim=axis;
                else for(let j=0;j<4;j++)aim=rotate(slerp(q(),fromTo(aim,axis),pw,true),aim);
                S.turn(upper,rot(fromTo(line,aim),a.q));
            }
            // Twist the whole chain about its reach axis. Re-aiming the
            // elbow without the twist loses the wrist's roll.
            if(hw){
                const reach=unit(sub(S.world(end).p,a.p));
                const projected=reject(sub(S.world(lower).p,a.p),reach);
                const plane=unit(projected);
                const hint=unit(reject(sub(state.hint,a.p),reach));
                if(len(plane)>0&&len(hint)>0){
                    // A near-straight limb has no stable pole. Fade hint
                    // influence between 5% and 10% of total reach and
                    // weight the swing quaternion before normalizing.
                    const influence=hw*clamp(20*len(projected)/(u+l)-1);
                    const turn=Math.atan2(dot(reach,cross(plane,hint)),dot(plane,hint));
                    const swing=2*Math.atan2(influence*Math.sin(turn/2),Math.cos(turn/2));
                    S.turn(upper,rot(axisAngle(swing*deg,reach),S.world(upper).q));
                }
            }
        }
        const shoulder=S.world(upper),mid=S.world(lower),tip=S.world(end);
        const endpoint=rw?slerp(tip.q,wanted,rw):tip.q;
        // Share axial twist with the adjacent joint, preserving the solved
        // segment directions and the desired hand or foot orientation.
        if(pw||hw){
            const longitudinal=unit(sub(mid.p,shoulder.p));
            const parent=S.map[upper.parent];
            const change=state.upperNeutral&&parent?
                sharedRoll(rot(S.world(parent).q,M.vec(state.upperNeutral)),a.q,shoulder.q,unit(upperAxis),longitudinal,state.upperTwist-1):
                roll(rot(shoulder.q,inv(a.q)),longitudinal,state.upperTwist-1);
            S.turn(upper,rot(change,shoulder.q));
        }
        let lowerQ=mid.q;
        if(rw){
            const longitudinal=unit(sub(tip.p,mid.p));
            const change=state.tipNeutral?
                sharedRoll(rot(mid.q,M.vec(state.tipNeutral)),tip.q,endpoint,longitudinal,longitudinal,1-state.lowerTwist):
                roll(rot(endpoint,inv(tip.q)),longitudinal,1-state.lowerTwist);
            lowerQ=rot(change,lowerQ);
        }
        S.turn(lower,lowerQ);
        S.turn(end,endpoint);
    }
    function gaze(h,state){
        const [weight,body,head,eyes,limit]=state.weights;
        if(weight<=0||limit>=1)return;
        const links=h.rig.gaze.map(k=>h.nodes[k]);
        const valid=i=>links[i]&&!links[i].dead;
        const current=i=>S.world(links[i]);
        const forward=i=>rotate(current(i).q,M.vec(h.rig.forward[i]));
        if(!valid(4))return;
        // Aim a point on the character's sight line at the target.
        // Recompute that line at each spine pivot as the head moves.
        const eyesPresent=valid(5)&&valid(6);
        const center=()=>{
            const head=current(4);
            if(!eyesPresent)return head.p;
            return scale(add(current(5).p,current(6).p),.5);
        };
        const startPoint=current(4).p,ray=sub(state.look,startPoint),distance=len(ray);
        if(distance<1e-7)return;
        const initial=unit(ray),facing=forward(4),normal=cross(facing,initial);
        const angle=Math.atan2(len(normal),dot(facing,initial));
        if(limit>0&&angle>(1-limit)*Math.PI){
            const bounded=polyGazeLimit(angle,limit);
            // At the exact antipode no unique yaw exists. Preserve the
            // current sight line instead of choosing an arbitrary side.
            if(len(normal)<1e-7)return;
            state.look=add(startPoint,scale(rotate(axisAngle(bounded*deg,normal),facing),distance));
        }
        const strength=weight;
        function turn(from,to,factor){
            if(factor<=0||len(from)<1e-8||len(to)<1e-8)return q();
            const a=unit(from),b=unit(to),xyz=cross(a,b),w=1+dot(a,b);
            if(w<1e-8)return fromTo(a,b);
            return qnorm(q(xyz.x*factor,xyz.y*factor,xyz.z*factor,w));
        }
        function swivel(index,amount){
            const pivot=current(index),origin=index===3?center():current(4).p,look=add(origin,scale(forward(4),len(sub(state.look,origin))));
            const r=turn(sub(look,pivot.p),sub(state.look,pivot.p),amount);
            S.turn(links[index],rot(r,pivot.q));
        }
        const spine=[0,1,2].filter(valid);
        if(body>0)spine.forEach((index,j)=>swivel(index,strength*body/(spine.length-j)));
        if(head>0){
            const start=current(4).q,headWeight=strength*head;
            if(valid(3))swivel(3,headWeight*.5);
            S.turn(links[4],start);
            for(let j=0;j<3;j++){
                const headPose=current(4),origin=center();
                const aim=add(origin,scale(forward(4),len(sub(state.look,origin))));
                const delta=turn(sub(aim,headPose.p),sub(state.look,headPose.p),headWeight*headWeight);
                S.turn(links[4],rot(delta,headPose.q));
            }
        }
        if(eyes>0)for(const i of [5,6])if(valid(i)){
            const eye=current(i);
            S.turn(links[i],rot(turn(forward(i),sub(state.look,eye.p),strength*eyes),eye.q));
        }
    }
    function body(c,name,value){
        const h=c.human,w=S.world(c.$node);
        const hips=h.nodes[h.rig.links[0]];
        if(!hips||!h.previous)return;
        const pose=h.previous,joint=S.world(hips);
        const before=position(w,pose.bodyP);
        if(name==='set_bodyPosition'){
            S.move(hips,add(joint.p,sub(value,before)));
            pose.bodyP=S.project(c.$node,value,true);
        }else{
            const change=rot(value,inv(rot(w.q,pose.bodyQ)));
            S.move(hips,add(before,rotate(change,sub(joint.p,before))));
            S.turn(hips,rot(change,joint.q));
            pose.bodyQ=rot(inv(w.q),value);
        }
    }
    // Playable streams supply a pose-local transform view. Both paths
    // solve the same calibrated limbs and gaze without firing callbacks twice.
    function solve(c,pass){
        if(pass.look&&pass.weights&&c.human.rig.gaze)gaze(c.human,pass);
        for(let i=0;i<pass.goals.length;i++){
            const goal=pass.goals[i];
            if(goal)bend(goal,i,S.world(c.$node));
        }
    }
    function evaluate(c,index){
        const h=c.human;
        if(!h.rig.limbs)return;
        const previous=h.ik,pass=h.ik=frame(c);
        try{
            S.hook(c.$node,'OnAnimatorIK',[index]);
            if(c.listeners)S.animation.listeners.flush(c,'OnStateIK',index);
            if(c.$dead||c.$node.dead||!c.$enabled)return;
            solve(c,pass);
        }finally{h.ik=previous}
    }
    const keys={Position:'position',Rotation:'rotation',PositionWeight:'positionWeight',
        RotationWeight:'rotationWeight',HintPosition:'hint',HintPositionWeight:'hintWeight'};
    function call(c,name,args){
        const h=c.human,[a,b]=args;
        if(!h)throw S.exception('IK requires a Humanoid Avatar');
        const pass=h.ik||frame(c);
        if(name==='SetBoneLocalRotation'){
            if(!Number.isInteger(a)||a<0||a>=h.rig.links.length)throw S.exception('Human bone index out of range');
            const bone=h.nodes[h.rig.links[a]];
            if(bone&&h.ik)bone.q=qnorm(b);
            return;
        }
        if(name==='set_bodyPosition'||name==='set_bodyRotation')return body(c,name,a);
        if(name==='SetLookAtPosition'){pass.look=copy(a);return}
        if(name==='SetLookAtWeight'){
            pass.weights=[a,b??0,args[2]??1,args[3]??0,args[4]??.5].map(x=>clamp(x));return;
        }
        const key=keys[name.slice(5)];
        if(!key)throw Error('Animator.'+name);
        const goal=pass.goals[a];
        if(!goal)throw S.exception('Invalid or unbound Humanoid IK goal');
        if(name.startsWith('Get'))return copy(goal[key]);
        goal[key]=key==='rotation'?qnorm(b):copy(b);
    }
    return {evaluate,call,frame,solve,body};
}
