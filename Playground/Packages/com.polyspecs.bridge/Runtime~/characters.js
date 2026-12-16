// CharacterController uses a swept capsule in Unity space. The displacement
// passed to Move is already integrated. Only SimpleMove integrates gravity.
function polyCharacters(M,S){
    const {v,add,sub,scale,len,dot,unit,rotate,clamp,copy,rad}=M;
    const eps=1e-5;
    function obstacles(c){
        const n=c.$node,mask=S.doc.matrix?.[n.layer]??-1;
        return S.physics.all(false,mask,S.physics.domain(n,false)).filter(b=>b.n!==n&&!b.source.trigger&&b.source.detectCollisions!==false);
    }
    function near(a,b,move,margin=eps){
        for(const k of ['x','y','z'])
            if(a.max[k]+Math.max(0,move[k])+margin<b.min[k]||a.min[k]+Math.min(0,move[k])-margin>b.max[k])return false;
        return true;
    }
    // At a closest pair, the separating plane is a lower bound on travel.
    // Advance to that plane and find the next pair, including rounded corners.
    function sweep(build,boxes,start,move){
        const original=build(start);
        let best=null;
        for(const b of boxes){
            if(!near(original,b,move))continue;
            if(b.surface&&S.physics.sweeps){
                const distance=len(move);
                if(distance<1e-9)continue;
                const hit=S.physics.sweeps.single(original,b,unit(move),distance,true);
                if(hit&&dot(move,hit.normal)< -1e-9&&(!best||hit.distance<best.f*distance))
                    best={...hit,b,f:clamp(hit.distance/distance)};
                continue;
            }
            let f=0,shape=original;
            for(let j=0;j<14;j++){
                const d=S.physics.clearance(shape,b),inward=-dot(move,d.normal);
                if(inward<1e-9)break;
                if(d.distance<=eps){
                    if(!best||f<best.f)best={...d,b,f};
                    break;
                }
                f+=d.distance/inward;
                if(f>1+eps||best&&f>=best.f)break;
                f=Math.min(1,f);shape=build(add(start,scale(move,f)));
            }
        }
        return best;
    }
    function context(c){
        const n=c.$node,w=S.world(n),cfg=c.shape,axis=rotate(w.q,v(0,1));
        const shell=Math.max(0,cfg.skinWidth),margin=v(shell,shell,shell);
        function build(p){
            const cap=S.physics.capsule({p,q:w.q,s:w.s},cfg);
            cap.r+=shell;
            cap.min=sub(cap.min,margin);cap.max=add(cap.max,margin);
            return cap;
        }
        return {n,w,cfg,axis,build,boxes:obstacles(c),
            slope:Math.max(.0001,Math.cos(cfg.slopeLimit*rad)),height:Math.abs(w.s.y)*cfg.stepOffset};
    }
    function supported(c,distance=.002){
        if(!c.$enabled)return false;
        const {build,boxes,w,axis,slope}=context(c);
        const hit=sweep(build,boxes,w.p,scale(axis,-Math.max(.001,distance)));
        return !!hit&&dot(hit.normal,axis)>=slope;
    }
    function move(c,motion){
        const distance=len(motion);
        if(!c.$enabled||!Number.isFinite(distance)||distance<c.shape.minMoveDistance||distance<1e-9){
            c.velocity=v();return c.collisionFlags=0;
        }
        const {n,w,cfg,axis,build,boxes,slope,height}=context(c);
        let position=w.p,flags=0;
        const vertical=dot(axis,motion),side=sub(motion,scale(axis,vertical));
        const touches=new Map();
        const skin=.00001;
        function note(hit){
            const cos=dot(hit.normal,axis);
            flags|=cos>=slope?4:cos<=-.5?2:1;
            touches.set(hit.b,hit);
        }
        // A moved platform or a teleport can place the capsule in geometry.
        // Bound recovery iterations and never move another body here.
        if(cfg.enableOverlapRecovery)for(let pass=0;pass<4;pass++){
            let adjusted=false;
            for(const b of boxes){
                if(b.owner&&!b.owner.body.kinematic)continue;
                const cap=build(position);
                if(!near(cap,b,v()))continue;
                const d=S.physics.clearance(cap,b);
                // The lateral step pass can recover the ground skin even
                // when the geometric capsule itself is clear of the floor.
                const step=len(side)>eps&&vertical<=eps&&height>=-d.distance&&dot(d.normal,axis)>=slope;
                if(d.distance>=(step?-skin:-cfg.skinWidth-skin))continue;
                position=add(position,scale(d.normal,skin-d.distance));
                note({...d,b});adjusted=true;
            }
            if(!adjusted)break;
        }
        // Resolve rising, lateral travel, then descent. In a single
        // diagonal move a platform can end before the capsule descends.
        for(let rest of [scale(axis,Math.max(0,vertical)),side,scale(axis,Math.min(0,vertical))])
        for(let pass=0;pass<6&&len(rest)>eps;pass++){
            const hit=sweep(build,boxes,position,rest);
            if(!hit){position=add(position,rest);break}
            position=add(position,scale(rest,Math.max(0,hit.f-skin/len(rest))));
            rest=scale(rest,1-hit.f);
            const inclination=dot(hit.normal,axis),dy=dot(rest,axis);
            const across=sub(rest,scale(axis,dy));
            if(height>eps&&vertical<=eps&&inclination<slope&&inclination>-.01&&dy<=eps&&len(across)>eps){
                const lift=scale(axis,height+skin),high=add(position,lift);
                if(!sweep(build,boxes,position,lift)&&!sweep(build,boxes,high,across)){
                    const next=add(high,across),down=scale(axis,dy-height-2*skin);
                    const floor=sweep(build,boxes,next,down);
                    if(floor&&dot(floor.normal,axis)>=slope){
                        position=add(next,scale(down,Math.max(0,floor.f-skin/len(down))));
                        note(floor);break;
                    }
                }
            }
            note(hit);
            const normal=inclination>0&&inclination<slope&&dot(across,hit.normal)<0?
                unit(sub(hit.normal,scale(axis,inclination))):hit.normal;
            rest=sub(rest,scale(normal,Math.min(0,dot(rest,normal))));
        }
        const delta=sub(position,w.p);
        S.move(n,position);
        c.velocity=S.time.deltaTime>0?scale(delta,1/S.time.deltaTime):v();
        c.collisionFlags=flags;
        for(const [b,hit] of touches){
            const target=b.owner||b.n;
            if(n.dead||target.dead)continue;
            S.hook(n,'OnControllerColliderHit',[{$type:'ControllerColliderHit',controller:c,normal:hit.normal,point:hit.point,
                moveDirection:unit(motion),moveLength:distance,collider:b.source.component,
                rigidbody:S.component(b.owner,'Rigidbody'),transform:S.component(target,'Transform'),gameObject:S.component(target,'GameObject')}]);
        }
        return flags;
    }
    // Root motion supplies the translation directly, even in the air.
    // Unity shares the vertical accumulator with SimpleMove and weights
    // gravity by the contribution of clips whose Y motion is baked.
    function applyRoot(c,delta,dt,weight){
        c.fall=weight>0?Math.fround(c.fall+Math.fround(S.gravity.y*dt)):0;
        const displacement=add(delta,v(0,c.fall*dt*weight,0));
        const flags=move(c,displacement);
        if(flags&6)c.fall=0;
    }
    function call(c,name,a){
        const cfg=c.shape,key=name.slice(4);
        switch(name){
            case 'Move':return move(c,a);
            case 'SimpleMove':{
                const dt=S.time.deltaTime;
                // SimpleMove takes a new horizontal speed on the ground.
                // A falling controller retains its launch speed, including
                // zero on the first call. Move accepts a direct displacement.
                if(c.collisionFlags&4)c.steering=v(a.x,0,a.z);
                c.fall=Math.fround(c.fall+Math.fround(S.gravity.y*dt));
                const flags=move(c,scale(v(c.steering?.x||0,c.fall,c.steering?.z||0),dt));
                if(flags&6)c.fall=0;
                return +(!!(flags&4));
            }
            case 'get_velocity':return copy(c.velocity);
            case 'get_isGrounded':return +!!(c.collisionFlags&4);
            case 'get_collisionFlags':return c.collisionFlags;
            case 'get_height':return cfg.size.y;
            case 'get_radius':return cfg.size.x*.5;
            case 'set_height':cfg.size.y=Math.max(a,cfg.size.x);return;
            case 'set_radius':cfg.size.x=cfg.size.z=2*Math.max(.0001,a);cfg.size.y=Math.max(cfg.size.x,cfg.size.y);return;
            case 'set_center':cfg.center=copy(a);return;
            case 'set_slopeLimit':cfg.slopeLimit=clamp(a,0,90);return;
            case 'set_detectCollisions':case 'set_enableOverlapRecovery':cfg[key]=!!a;return;
        }
        if(name.startsWith('get_'))return typeof cfg[key]==='boolean'?+cfg[key]:copy(cfg[key]);
        cfg[key]=Math.max(0,a);
    }
    return {call,move,supported,applyRoot};
}
