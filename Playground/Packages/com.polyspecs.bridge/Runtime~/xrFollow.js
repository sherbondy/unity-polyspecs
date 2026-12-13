// XRI pose filters and body UI run on render updates. They never feed
// adjusted visual joints back to XR Hands, gesture recognition or poke tests.
function polyXRFollow(M,S){
    const {v,vec,rotate,inv,scale,dot,len,copy,clamp,add,sub,mul,unit,slerp,look,product}=M;
    const stabilizers=[],displacers=[],lazy=[],menus=[];
    const kinds={stabilizer:stabilizers,pokeDisplacer:displacers,lazyFollow:lazy,handMenu:menus};
    const forward=v(0,0,1),up=v(0,1),right=v(1);
    const live=c=>!!(c&&c.$enabled&&!c.$node.dead&&S.active(c.$node));
    const blend=(a,b,t)=>add(a,scale(sub(b,a),clamp(t)));
    const angle=(a,b)=>2*M.deg*Math.acos(clamp(Math.abs(dot(a,b)+a.w*b.w)));
    const cosine=t=>Math.cos(t*M.rad);
    function attach(n,data){
        for(const kind of Object.keys(kinds))if(data[kind]){
            const raw=data[kind],c=n[kind]=S.attach(n,raw.type);
            c.$enabled=raw.enabled!==false;c.followKind=kind;
            kinds[kind].push(c);
        }
    }
    function hydrate(n,remap){
        for(const key of Object.keys(kinds))if(n[key]){
            const c=n[key];
            Object.assign(c,S.decode(n.raw[key],remap));
            if(c.targetOffset)c.targetOffset=vec(c.targetOffset);
            if(key==='pokeDisplacer')bind(c);
            if(key==='lazyFollow'&&!c.target)c.target=S.component(S.map[S.doc.camera],'Transform');
            if(key==='handMenu'){
                const p=c.preset;
                for(const k of ['left','right','leftRotation','rightRotation'])p[k]=vec(p[k]);
                c.menuScale=copy(c.handMenuUIGameObject?.$node?.s||v(1,1,1));
                c.alpha=0;c.shown=0;c.last=-Infinity;
            }
        }
    }
    function bind(c){
        c.stream=c.pokeInteractor&&S.feedback?.call(null,'get_pokeStateData',c.pokeInteractor,[]);
        c.offset=v();
    }
    function dispose(n){
        for(const [k,list] of Object.entries(kinds)){
            const i=list.indexOf(n[k]);if(i!==-1)list.splice(i,1);
        }
    }
    function pose(n,local){return local?n:S.world(n)}
    function move(n,p,local){if(local)n.p=copy(p);else S.move(n,p)}
    function turn(n,q,local){if(local)n.q=copy(q);else S.turn(n,q)}
    function stabilize(t,dt){
        if(t>=1)return 1;
        if(t<=0)return 0;
        const slices=dt*90,second=t*(1-t);
        return t*clamp(slices)+second*clamp(slices-1)+second*second*clamp(slices-2);
    }
    function filter(c){
        const node=c.$node,target=c.targetTransform?.$node;
        if(!live(c)||!target||!S.active(target)){c.ready=false;return}
        const local=c.useLocalSpace,source=pose(target,local),current=pose(node,local);
        if(!c.ready){
            move(node,source.p,local);turn(node,source.q,local);c.ready=true;return;
        }
        const dt=S.time.deltaTime,space=local?Math.max(.01,Math.abs(S.world(node).s.x)):1;
        const fraction=c.positionStabilization>0?stabilize(len(sub(source.p,current.p))/(c.positionStabilization*space),dt):1;
        const p=blend(current.p,source.p,fraction);
        let start=current.q,ratio=angle(start,source.q)/c.angleStabilization,time=dt;
        const endpoint=c.aimTarget?.currentHit?.point||c.aimTarget?.hitPoint;
        if(endpoint&&c.angleStabilization>0){
            const distance=len(sub(endpoint,current.p)),factor=1+Math.log(Math.max(1,distance/space));
            const aim=add(current.p,scale(rotate(current.q,forward),distance));
            const alternate=look(sub(aim,p),rotate(current.q,up));
            const correction=angle(alternate,source.q)/(c.angleStabilization*clamp(factor,1,3));
            if(correction<ratio){start=alternate;ratio=correction}
            time*=factor;
        }
        const q=c.angleStabilization>0?slerp(start,source.q,stabilize(ratio,time)):source.q;
        move(node,p,local);turn(node,q,local);
    }
    function offset(c){
        const skeleton=c.$node.skeleton;
        if(!skeleton)return;
        if(!live(c)||!live(skeleton)||!S.spatial.tracked(skeleton.tracker?.config.side)){
            if(c.applied){c.offset=v();skeleton.shift=v();c.applied=false}
            return;
        }
        const data=c.stream?.Value;
        let target=v();
        if(data?.target&&data.interactionStrength>=c.pokeStrengthSnapThreshold){
            const axis=unit(data.axisNormal);
            const delta=sub(data.axisAlignedPokeInteractionPoint,data.pokeInteractionPoint);
            target=scale(axis,dot(delta,axis)+Math.max(0,c.fixedOffset));
        }
        const ratio=c.smoothingAmount>0?S.time.deltaTime*c.smoothingAmount:1;
        c.offset=blend(c.offset,target,ratio);
        if(len(c.offset)<1e-6)c.offset=v();
        S.spatial.offset(skeleton,c.offset);c.applied=true;
    }
    function smart(delta,max,slow,fast,dt){
        const fraction=max>0?clamp(delta*delta/(max*max)):1;
        return clamp(dt*clamp(fast*(1-fraction),slow,fast));
    }
    function threshold(min,max,time,delay){
        return min+(max-min)*(delay>0?clamp(time/delay):1);
    }
    function trail(c){
        const n=c.$node,target=c.target?.$node;
        if(!live(c)||!target||target.dead){c.ready=false;return}
        const dt=S.time.unscaledDeltaTime,now=S.time.unscaledTime;
        const local=c.followInLocalSpace,apply=c.applyTargetInLocalSpace;
        const self=pose(n,local),to=pose(target,local),snap=!c.ready&&c.snapOnEnable;
        if(!c.ready){
            c.ready=true;c.position=copy(self.p);c.orientation=copy(self.q);
            c.changed=c.turned=now;
        }
        const speed=c.movementSpeed,variance=c.movementSpeedVariancePercentage;
        const amount=(distance,max)=>snap?1:variance>0?smart(distance,max,speed*(1-variance),speed*(1+variance),dt):clamp(dt*speed);
        if(c.positionFollowMode){
            const goal=add(to.p,local?c.targetOffset:rotate(to.q,mul(to.s,c.targetOffset)));
            const limit=threshold(c.minDistanceAllowed,c.maxDistanceAllowed,now-c.changed,c.timeUntilThresholdReachesMaxDistance);
            if(snap||len(sub(goal,self.p))>limit){c.position=goal;c.changed=now}
            move(n,blend(self.p,c.position,amount(len(sub(c.position,self.p)),c.maxDistanceAllowed)),apply);
        }
        if(c.rotationFollowMode){
            let goal=copy(to.q);
            if(c.rotationFollowMode!==3){
                const delta=sub(S.world(n).p,S.world(target).p);
                if(c.rotationFollowMode===2)delta.y=0;
                goal=len(delta)>1e-6?look(delta):self.q;
            }
            const limit=threshold(c.minAngleAllowed,c.maxAngleAllowed,now-c.turned,c.timeUntilThresholdReachesMaxAngle);
            if(snap||angle(self.q,goal)>limit){c.orientation=goal;c.turned=now}
            turn(n,slerp(self.q,c.orientation,amount(angle(self.q,c.orientation),c.maxAngleAllowed)),apply);
        }
    }
    function menu(c,pointers){
        const ui=c.handMenuUIGameObject?.$node,viewer=S.map[S.doc.camera];
        if(!ui||ui.dead||ui===c.$node||!viewer)return;
        const camera=S.world(viewer),fwd=rotate(camera.q,forward),p=c.preset;
        const vertical=c.handMenuUpDirection===2?rotate(camera.q,up):c.handMenuUpDirection===1?rotate(S.world(c.$node).q,up):up;
        const now=S.time.unscaledTime,dt=S.time.unscaledDeltaTime;
        function anchor(side){
            if(!S.spatial.tracked(side)||c.menuHandedness!==3&&c.menuHandedness!==side)return null;
            if(c.hideMenuOnSelect&&pointers.some(i=>i.config.source===side&&i.selected))return null;
            const isRight=side===2,node=(isRight?c.rightPalmAnchor:c.leftPalmAnchor)?.$node;
            if(!node||!S.active(node))return null;
            // A controller pointer supplies a ray with no hand roll. When a
            // hand menu is anchored to that emulated controller, use the palm
            // frame for its physical position and facing checks.
            const palm=node.poseDriver?.config.rotation==='aim'&&S.spatial.pose(side,1);
            const authored=S.world(node);
            const w=palm?{p:palm.position,q:palm.rotation,s:authored.s}:authored;
            const sign=(p.axis>=3?-1:1)*(isRight&&p.invert?-1:1);
            const axis=scale(rotate(w.q,[right,up,forward][p.axis%3]),sign);
            const threshold=(t,d)=>cosine(t)-(c.shown===side?1-cosine(d):0);
            if(p.face&&-dot(axis,fwd)<=threshold(p.faceAngle,p.faceBuffer))return null;
            if(p.up&&dot(axis,vertical)<=threshold(p.upAngle,p.upBuffer))return null;
            const pos=add(w.p,rotate(w.q,mul(w.s,isRight?p.right:p.left))),to=unit(sub(pos,camera.p));
            const limit=c.menuVisibleGazeDivergenceThreshold+(c.shown===side?c.menuHideGazeDivergenceThresholdBuffer:0);
            if(c.hideMenuWhenGazeDiverges&&dot(fwd,to)<=cosine(limit))return null;
            const rot=p.snap&&-dot(axis,to)>cosine(p.snapAngle)?look(to,vertical):product(w.q,isRight?p.rightRotation:p.leftRotation);
            return {side,pos,rot};
        }
        const active=live(c),prefer=c.shown||1;
        const target=active&&(anchor(prefer)||anchor(prefer===1?2:1));
        const show=!!(active&&(target||now-c.last<=p.delay));
        const was=c.shown;
        if(target){c.last=now;c.shown=target.side}
        else if(!show)c.shown=0;
        const duration=c.animateMenuHideAndRevel?c.revealHideAnimationDuration:0;
        c.alpha=duration>0&&active?clamp(c.alpha+(show?dt:-dt)/duration):+show;
        if(!show&&c.alpha===0){
            if(ui.active)S.enable(ui,false);
            ui.s=copy(c.menuScale);return;
        }
        if(!ui.active)S.enable(ui,true);
        ui.s=scale(c.menuScale,Math.max(.001,c.alpha));
        if(!target)return;
        const current=S.world(ui),dist=len(sub(target.pos,current.p));
        const ratio=!was||!p.smooth?1:smart(dist,c.maxFollowDistance,p.slow,p.fast,dt);
        S.move(ui,blend(current.p,target.pos,ratio));
        S.turn(ui,slerp(current.q,target.rot,!was||!p.smooth?1:clamp(dt*p.slow)));
    }
    function poses(){for(const c of stabilizers)filter(c)}
    function late(pointers){
        for(const c of displacers)offset(c);
        for(const c of lazy)trail(c);
        for(const c of menus)menu(c,pointers);
    }
    function call(x,name,args){
        const key=name.slice(4);
        if(name.startsWith('set_')){
            x[key]=typeof x[key]==='boolean'?!!args[0]:copy(args[0]);
            if(key==='pokeInteractor')bind(x);
            if(key==='handMenuUIGameObject')x.menuScale=copy(x[key]?.$node?.s||v(1,1,1));
            return;
        }
        return typeof x[key]==='boolean'?+x[key]:copy(x[key]??null);
    }
    return {attach,hydrate,dispose,poses,late,call};
}
