// XRI movement providers operate on the virtual origin. Input readers and
// C# overrides are evaluated first, then one world-space motion is applied
// per active provider in transformation-priority order.
function polyMovement(M,S){
    const {v,v2,q,copy,add,sub,len,unit,cross,scale,dot,rotate,axisAngle,inv,mul,deg,clamp}=M;
    const {providers,main,head,rotateBody,state,body}=S.locomotion;
    const right=v(1),up=v(0,1),forward=v(0,0,1);
    const active=c=>!!c?.$enabled&&!!c.$node&&!c.$node.dead&&S.active(c.$node);
    const w=n=>S.world(n);
    const axis=()=>rotate(w(main()).q,up);
    const flat=(a,d)=>sub(a,scale(d,dot(a,d)));
    const find=role=>{for(const p of providers)if(p.role===role&&active(p))return p;return null};
    const gravity=c=>active(c.gravityProvider)?c.gravityProvider:find('gravity');
    const client=()=>body()?.useCharacterControllerIfExists===false?null:main()?.character;
    const stick=reader=>S.readers?.read(reader)||v2();
    const down=r=>!!S.readers?.read(r,'ReadIsPerformed');
    const inputFields=['leftHandMoveInput','rightHandMoveInput','leftHandTurnInput','rightHandTurnInput','grabMoveInput','jumpInput'];
    const methods=new Set(['ComputeDesiredMove','MoveRig','GetTurnAmount','IsGrabbing','ResetFallForce','IsGravityBlocked',
        'StartClimbGrab','FinishClimbGrab','get_isGrounded','get_isJumping']);
    function enable(c,on){
        if(c.inputEnabled===on)return;
        c.inputEnabled=on;
        if(S.readers)for(const name of inputFields)if(c[name])S.readers.direct(c[name],on);
        if(!on){
            c.last=null;c.pending=0;c.air=v();c.fall=0;c.isJumping=false;
            if(c.grabs){c.grabs=[];chooseGrab(c,true)}
        }
    }
    function inputs(){for(const c of providers)enable(c,active(c))}
    function override(c,name,args,base){
        const id=S.doc.types?.[c.$type]?.['$'+name];
        return id==null?base(c,...args):S.run(id,[c,...args]);
    }
    function translate(c,delta){
        const motor=client(),n=main();
        if(!n||!delta||len(delta)<1e-9)return 0;
        if(active(motor)&&S.characters)return S.characters.move(motor,delta);
        S.move(n,add(w(n).p,delta));return 0;
    }
    function desired(c,input){
        const n=main(),dt=S.time.deltaTime,g=gravity(c);
        if(!n||!head())return v();
        let local=v(c.enableStrafe?input.x:0,0,input.y);
        if(len(local)>1)local=unit(local);
        if(!c.enableFly&&c.inAirControlModifier<1&&g?.useGravity&&!g.isGrounded){
            const prior=c.air||v();
            local=add(prior,scale(sub(local,prior),clamp(dt*c.inAirControlModifier*10)));
            if(len(local)<.01)local=v();
        }
        c.air=local;
        const face=w(c.forwardSource?.$node||head()).q;
        let f=rotate(face,forward),r=rotate(face,right);
        if(!c.enableFly){
            const y=axis();
            f=flat(f,y);
            if(len(f)<1e-5)f=flat(scale(rotate(face,up),-1),y);
            f=unit(f);r=unit(cross(y,f));
        }
        return scale(add(scale(f,local.z),scale(r,local.x)),c.moveSpeed*dt*n.s.x);
    }
    function begin(c){
        state(c,2);
        S.broadcast(c.beforeStepLocomotion,[c]);
    }
    function done(c,stop=false){
        S.broadcast(c.afterStepLocomotion,[c]);
        if(stop)state(c,3);
    }
    function idle(c){if(c.locomotionState)state(c,c.locomotionState===2?3:0)}
    function walk(c){
        const input=add(stick(c.leftHandMoveInput),stick(c.rightHandMoveInput));
        const delta=override(c,'ComputeDesiredMove',[input],desired);
        if(!delta||len(delta)<1e-7)return idle(c);
        begin(c);
        override(c,'MoveRig',[delta],translate);
        done(c);
    }
    function angle(c,input){
        if(Math.abs(input.x)>Math.abs(input.y)){
            if(!c.enableTurnLeftRight)return 0;
            return Math.sign(input.x)*(c.role==='snap'?c.turnAmount:len(input)*c.turnSpeed*S.time.deltaTime);
        }
        return input.y<0&&c.enableTurnAround&&!c.turned?180:0;
    }
    function turn(c){
        const dir=add(stick(c.leftHandTurnInput),stick(c.rightHandTurnInput));
        if(len(dir)<1e-5)c.turned=false;
        const now=S.time.time;
        if(!c.pending&&now>=(c.repeat||0)){
            const degrees=override(c,'GetTurnAmount',[dir],angle);
            if(!degrees)return idle(c);
            c.pending=degrees;c.due=now+(c.delayTime||0);
            if(c.due>now)state(c,1);
        }
        if(!c.pending)return idle(c);
        if(now+1e-6<c.due)return;
        begin(c);
        rotateBody(axisAngle(c.pending,axis()),w(head()).p);
        c.turned=c.pending===180;c.pending=0;c.repeat=now+(c.debounceTime||0);
        done(c,c.role==='snap');
    }
    // Controller locations are sampled in origin-local space. User travel
    // must not feed back into the next frame as an extra hand movement.
    function pulling(c){
        if(!active(c)||!c.canMove||!down(c.grabMoveInput))return false;
        const n=c.controllerTransform?.$node||c.$node;
        if(c.enableMoveWhileSelecting)return true;
        for(const node of S.nodes){
            if(!node.pointer?.selected)continue;
            for(let i=node;i;i=S.map[i.parent])if(i===n)return false;
        }
        return true;
    }
    const local=c=>S.project(main(),w(c.controllerTransform?.$node||c.$node).p,true);
    function locked(c,delta){
        return v(c.enableFreeXMovement?delta.x:0,c.enableFreeYMovement?delta.y:0,c.enableFreeZMovement?delta.z:0);
    }
    function handMove(c){
        const pair=c.role==='pair',l=c.leftGrabMoveProvider,r=c.rightGrabMoveProvider;
        if(pair?!(l?.grabbing&&r?.grabbing):!c.grabbing||c.managed){c.last=null;return idle(c)}
        const a=local(pair?l:c),b=pair?local(r):a,mid=scale(add(a,b),.5),dir=sub(b,a);
        const prev=c.last;c.last={mid,dir};
        if(!prev)return;
        const n=main(),origin=w(n),center=add(origin.p,rotate(origin.q,mul(mid,origin.s)));
        begin(c);
        if(pair&&c.enableRotation){
            const d=unit(flat(dir,up)),p=unit(flat(prev.dir,up));
            if(len(p)&&len(d))rotateBody(axisAngle(Math.atan2(cross(d,p).y,dot(d,p))*deg,axis()),center);
        }
        if(pair&&c.enableScaling&&len(dir)>.005&&len(prev.dir)>.005){
            const ratio=clamp(n.s.x*len(prev.dir)/len(dir),c.minimumScale,c.maximumScale)/Math.max(1e-6,n.s.x);
            const before=w(n).p;
            n.s=scale(n.s,ratio);
            S.move(n,add(center,scale(sub(before,center),ratio)));
        }
        const delta=scale(locked(c,sub(prev.mid,mid)),c.moveFactor);
        translate(c,rotate(w(n).q,mul(delta,w(n).s)));
        done(c);
    }
    function selectable(x,p){
        if(!x.filterInteractionByDistance)return true;
        const tip=p?.pose?.position;
        if(!tip)return false;
        let closest=Infinity;
        for(const id of x.colliderIds){
            const n=S.map[id];
            for(const shape of n?.shapes||[])if(!shape.d2&&shape.enabled)
                closest=Math.min(closest,len(sub(tip,S.physics.closest(S.physics.shape(n,shape),tip))));
        }
        return closest<=x.maxInteractionDistance;
    }
    function chooseGrab(c,canceled=false){
        const item=c.grabs[c.grabs.length-1];
        const prior=c.climbAnchorInteractor,previous=c.climbAnchorInteractable;
        c.climbAnchorInteractable=item?.x||null;c.climbAnchorInteractor=item?.p||null;
        if(prior===c.climbAnchorInteractor&&previous===c.climbAnchorInteractable)return;
        if(item){
            const n=item.x.climbTransform?.$node||item.x.$node;
            item.local=S.project(n,item.p.pose.position,true);
        }else{
            const g=gravity(c);
            if(g&&c.enableGravityOnClimbEnd)g.useGravity=true;
        }
        S.interaction?.climbAssist(c,c.climbAnchorInteractable,canceled);
        S.broadcast(c.climbAnchorUpdated,[c]);
    }
    function grip(c,p,x,canceled=false){
        c.grabs=(c.grabs||[]).filter(t=>t.p!==p);
        if(x&&p?.pose)c.grabs.push({x,p});
        chooseGrab(c,canceled);
    }
    function climbEvent(x,name,p,canceled){
        const c=x.climbProvider||find('climb');
        if(!active(c))return;
        if(name==='selectEntered')grip(c,p,x);
        if(name==='selectExited')grip(c,p,null,canceled);
    }
    function climb(c){
        const item=c.grabs?.[c.grabs.length-1];
        if(!item)return idle(c);
        const {x,p,local}=item;
        if(!active(x)||!active(p)||!p.pose){grip(c,p,null,true);return}
        const n=x.climbTransform?.$node||x.$node,space=w(n);
        const delta=sub(local,S.project(n,p.pose.position,true)),axes=x.axis||c.axis;
        if(axes)for(const [i,k] of ['x','y','z'].entries())if(!axes[i])delta[k]=0;
        begin(c);translate(c,rotate(space.q,mul(delta,space.s)));done(c);
    }
    function grounded(c){
        const motor=client();
        if(active(motor)&&S.characters)return S.characters.supported(motor,.005);
        const dir=axis(),radius=Math.max(.005,c.sphereCastRadius||0);
        const ray={origin:add(S.locomotion.ground(),scale(dir,radius)),direction:scale(dir,-1)};
        const hit=S.physics.raycast(ray,radius+Math.max(.002,c.sphereCastDistanceBuffer||0),
            c.sphereCastLayerMask??-5,c.sphereCastTriggerInteraction??1);
        return !!hit&&dot(hit.normal,dir)>.001;
    }
    function prepare(list){
        for(const c of list){
            if(c.role==='pull'){c.managed=false;c.grabbing=pulling(c)}
            if(c.role==='gravity'){
                const controller=client(),eye=head();
                if(c.updateCharacterControllerCenterEachFrame&&active(controller)&&eye){
                    const p=S.project(controller.$node,w(eye).p,true);
                    controller.shape.center=v(p.x,controller.shape.center.y,p.z);
                }
                c.blocked=false;c.isGrounded=grounded(c);
                if(c.isGrounded){c.stood=S.time.time;c.fall=0}
            }
        }
        for(const c of list){
            if(c.role==='pair'){
                const l=c.leftGrabMoveProvider,r=c.rightGrabMoveProvider;
                if(l&&r){
                    l.managed=r.managed=!!(c.requireTwoHandsForTranslation||l.grabbing&&r.grabbing);
                    if(c.overrideSharedSettingsOnInit&&!c.init){
                        for(const p of [l,r])for(const k of ['moveFactor','enableFreeXMovement','enableFreeYMovement','enableFreeZMovement'])p[k]=c[k];
                        c.init=true;
                    }
                }
            }
            if(c.role==='move'&&c.enableFly||c.role==='climb'&&c.climbAnchorInteractor||c.role==='pull'&&c.grabbing){
                const g=gravity(c);if(g){g.blocked=true;g.fall=0}
            }
        }
        for(const c of list)if(c.role==='jump')jump(c);
    }
    function jump(c){
        const g=gravity(c);
        if(!g)return;
        const held=down(c.jumpInput),pressed=held&&!c.held;
        c.held=held;
        if(g.isGrounded&&!(g.fall>0)){c.jumps=0;c.isJumping=false}
        if(g.blocked){c.isJumping=false;return idle(c)}
        const dt=S.time.deltaTime,now=S.time.time;
        const onGround=g.isGrounded||now-(g.stood??-Infinity)<=c.jumpForgivenessWindow;
        if(pressed&&(onGround||c.unlimitedInAirJumps||(c.jumps||0)<c.inAirJumpCount)){
            if(!onGround)c.jumps=(c.jumps||0)+1;
            g.stood=-Infinity;g.isGrounded=false;
            c.isJumping=true;c.jumpTime=now;
            g.fall=Math.sqrt(Math.max(0,2*len(S.gravity)*g.gravityAccelerationModifier*c.jumpHeight));
            begin(c);
        }
        if(c.isJumping&&c.variableHeightJump&&!held&&g.fall>0&&now-c.jumpTime>=c.minJumpHoldTime&&now-c.jumpTime<c.maxJumpHoldTime)
            g.fall=Math.max(0,g.fall-dt*c.earlyOutDecelerationSpeed);
        if(c.isJumping)g.airborne=true;
        else idle(c);
    }
    function fall(c){
        if(c.blocked||!c.useGravity&&!c.airborne||c.isGrounded&&!(c.fall>0)){
            c.fall=0;c.airborne=false;return idle(c);
        }
        const dt=S.time.deltaTime,g=len(S.gravity)*c.gravityAccelerationModifier;
        const dir=c.useLocalSpaceGravity?axis():scale(unit(S.gravity),-1);
        const next=Math.max((c.fall||0)-g*dt,-Math.abs(c.terminalVelocity));
        const delta=scale(dir,.5*(next+(c.fall||0))*dt);
        begin(c);
        const flags=translate(c,delta);
        c.isGrounded=!!(flags&4)||next<=0&&grounded(c);
        c.fall=c.isGrounded||flags&2?0:next;
        if(c.isGrounded){
            c.airborne=false;c.stood=S.time.time;
            for(const p of providers)if(p.role==='jump'&&gravity(p)===c&&p.isJumping){p.isJumping=false;done(p,true)}
        }
        done(c,c.isGrounded);
    }
    function step(c){
        if(!main()||!head())return;
        switch(c.role){
            case 'move':return walk(c);
            case 'turn':case 'snap':return turn(c);
            case 'pull':case 'pair':return handMove(c);
            case 'climb':return climb(c);
            case 'gravity':return fall(c);
        }
    }
    function call(c,name,a,b){
        switch(name){
            case 'ComputeDesiredMove':return desired(c,S.get(a));
            case 'MoveRig':return translate(c,S.get(a));
            case 'GetTurnAmount':return angle(c,S.get(a));
            case 'IsGrabbing':return +pulling(c);
            case 'ResetFallForce':c.fall=0;return;
            case 'IsGravityBlocked':return +!!c.blocked;
            case 'StartClimbGrab':return grip(c,b,a);
            case 'FinishClimbGrab':return grip(c,a,null);
            case 'get_isGrounded':return +!!c.isGrounded;
            case 'get_isJumping':return +!!c.isJumping;
        }
    }
    return {inputs,enable,prepare,step,handles:name=>methods.has(name),call,selectable,climbEvent};
}
