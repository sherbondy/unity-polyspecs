// CharacterController uses a swept capsule in Unity space. The displacement
// passed to Move is already integrated. Only SimpleMove integrates gravity.
function polyCharacters(M,S){
    const {v,add,sub,scale,len,dot,unit,rotate,clamp,copy,rad}=M;
    const eps=1e-5;
    function neighborhood(c,reach){
        const n=c.$node,body={n,source:c.shape,owner:S.physics.owner(n,false)};
        // Include both sides' layer overrides. A collider can opt into a
        // layer that's normally disabled in the project collision matrix.
        const index=S.physics.indexed(-1,S.physics.domain(n,false));
        const padding=v(reach,reach,reach),zero=v();
        return cap=>{
            const around=S.physics.subset(index,cap.center,zero,0,add(cap.h,padding));
            return around.filter(b=>b.n!==n&&!b.source.trigger&&b.source.detectCollisions!==false&&
                near(cap,b,zero,reach)&&S.physics.layerPair(body,b));
        };
    }
    function near(a,b,move,margin=eps){
        for(const k of ['x','y','z'])
            if(a.max[k]+Math.max(0,move[k])+margin<b.min[k]||a.min[k]+Math.min(0,move[k])-margin>b.max[k])return false;
        return true;
    }
    // At a closest pair, the separating plane is a lower bound on travel.
    // Advance to that plane and find the next pair, including rounded corners.
    function sweep(build,boxes,start,move,landing=null){
        const original=build(start);
        let best=null;
        // A descent exactly tangent to a vertical lip is not a landing.
        // Suppress only contacts within the cast's distance tolerance.
        const grazing=landing?len(move)*Math.sqrt(2*eps/original.r):1e-9;
        function approaching(inward,point){
            if(inward<1e-9)return false;
            if(inward>=grazing)return true;
            // At the bottom of the capsule an edge can meet the tip
            // tangentially at the support height. Preserve the side
            // contact there, but allow tangency along the cylinder.
            if(landing===true)return false;
            const d=sub(landing,point);
            return dot(d,move)<0&&dot(d,d)<=original.r*original.r+2*original.r*eps;
        }
        for(const b of boxes){
            if(!near(original,b,move))continue;
            if(b.surface&&S.physics.sweeps){
                const distance=len(move);
                if(distance<1e-9)continue;
                const hit=S.physics.sweeps.single(original,b,unit(move),distance,true);
                if(hit&&approaching(-dot(move,hit.normal),hit.point)&&(!best||hit.distance<best.f*distance))
                    best={...hit,b,f:clamp(hit.distance/distance)};
                continue;
            }
            let f=0,shape=original;
            for(let j=0;j<14;j++){
                const d=S.physics.clearance(shape,b),inward=-dot(move,d.normal);
                if(inward<1e-9||d.distance<=eps&&!approaching(inward,d.point))break;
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
        const core=p=>S.physics.capsule({p,q:w.q,s:w.s},cfg);
        function build(p){
            const cap=core(p);
            cap.r+=shell;cap.h=add(cap.h,margin);
            cap.min=sub(cap.min,margin);cap.max=add(cap.max,margin);
            return cap;
        }
        return {n,w,cfg,axis,build,core,
            slope:Math.max(.0001,Math.cos(cfg.slopeLimit*rad)),height:Math.abs(w.s.y)*cfg.stepOffset};
    }
    function supported(c,distance=.002){
        if(!c.$enabled)return false;
        const {build,w,axis,slope}=context(c);
        const boxes=neighborhood(c,Math.max(.001,distance)+eps)(build(w.p));
        const hit=sweep(build,boxes,w.p,scale(axis,-Math.max(.001,distance)));
        return !!hit&&dot(hit.normal,axis)>=slope;
    }
    function move(c,motion){
        const distance=len(motion);
        if(!c.$enabled||!Number.isFinite(distance)||distance<c.shape.minMoveDistance||distance<1e-9){
            c.velocity=v();return c.collisionFlags=0;
        }
        const {n,w,cfg,axis,build,core,slope,height}=context(c);
        let position=w.p,flags=0;
        const vertical=dot(axis,motion),side=sub(motion,scale(axis,vertical));
        const touches=new Map(),skin=.00001;
        // A slide can change direction. Bound every pass by path length,
        // not the straight-line start/end box. Requery after depenetration.
        const nearby=neighborhood(c,len(side)+Math.abs(vertical)+height+cfg.skinWidth+4*skin);
        let cap=build(position),boxes=nearby(cap);
        if(S.physics.world3D&&S.doc.world3D.characterMotion){
            const response=S.physics.spatial(n).character(core(position),axis,cfg,height,motion,boxes);
            if(response)return publish(c,w,motion,add(position,response.delta),response.flags,response.touches);
        }
        function note(hit,classification){
            const cos=dot(hit.normal,axis);
            flags|=classification??(cos>=slope?4:cos<=-.5?2:1);
            touches.set(hit.b,hit);
        }
        // A moved platform or a teleport can place the capsule in geometry.
        // Bound recovery iterations and never move another body here.
        if(cfg.enableOverlapRecovery)for(let pass=0;pass<4;pass++){
            let adjusted=false;
            for(const b of boxes){
                if(b.owner&&!b.owner.body.kinematic)continue;
                if(!near(cap,b,v()))continue;
                const d=S.physics.clearance(cap,b);
                // The lateral step pass can recover the ground skin even
                // when the geometric capsule itself is clear of the floor.
                const step=len(side)>eps&&vertical<=eps&&height>=-d.distance&&dot(d.normal,axis)>=slope;
                // A slope leaves the skin along vertical travel, not the face
                // normal. Do not accumulate a downhill correction every frame.
                const slack=step?cfg.skinWidth*(1-dot(d.normal,axis)):cfg.skinWidth;
                if(d.distance>=-slack-skin)continue;
                position=add(position,scale(d.normal,skin-d.distance));
                cap=build(position);note({...d,b});adjusted=true;
            }
            if(!adjusted)break;
            boxes=nearby(cap);
        }
        // PhysX takes the lateral stride with clearance for a step, then
        // sweeps down. Projecting that stride onto the first rounded contact
        // slows a walk uphill and can strand a capsule at a low curb.
        function stride(){
            if(height<=eps||vertical>eps||len(side)<=eps)return false;
            const up=scale(axis,height+2*skin),roof=sweep(build,boxes,position,up);
            const rise=roof?Math.max(0,roof.f*(height+2*skin)-skin):height+2*skin;
            const high=add(position,scale(axis,rise));
            let next=high,rest=side;
            const inclines=[];
            for(let pass=0;pass<4;pass++){
                const hit=sweep(build,boxes,next,rest);
                if(!hit){next=add(next,rest);break}
                // On a long stride the lateral pass itself can reach a
                // walkable ramp. Only project the untravelled portion.
                const up=dot(axis,hit.normal);
                if(up<slope||pass===3)return false;
                next=add(next,scale(rest,Math.max(0,hit.f-skin/len(rest))));
                rest=scale(rest,1-hit.f);
                rest=sub(rest,scale(hit.normal,dot(hit.normal,rest)));
                inclines.push(hit);
                if(len(rest)<=eps)break;
            }
            const shell=Math.max(0,cfg.skinWidth);
            const down=scale(axis,vertical-rise-shell-skin);
            // Sweep the geometric capsule and leave skinWidth along travel.
            // Inflating its radius changes the first triangle at a curb.
            const floor=sweep(core,boxes,next,down,add(cap.a,side));
            if(floor){
                const normal=dot(floor.normal,axis);
                const lift=dot(sub(floor.point,cap.a),axis)+cap.r;
                if(normal<=eps)return false;
                if(lift>rise+eps||normal<slope){
                    // At an edge the separating normal is radial. Distinguish
                    // the actual top of a curb from a walkable inclined face.
                    const b=floor.b;
                    function accepts(face){
                        const up=dot(face,axis);
                        return up>=slope&&(lift<=rise+eps||up<1-eps&&dot(face,floor.normal)>1-eps);
                    }
                    let top=floor.faceNormal&&accepts(floor.faceNormal);
                    if(!b.surface&&!b.round)for(let i=0;i<3;i++){
                        const u=b.axis[i],face=dot(axis,u)<0?scale(u,-1):u;
                        if(accepts(face)&&dot(sub(floor.point,b.center),face)>=b.half[['x','y','z'][i]]-eps)top=true;
                    }
                    if(!top)return false;
                }
                const result=add(next,scale(down,Math.max(0,floor.f-(skin+shell)/len(down))));
                const touch=vertical< -eps||dot(sub(result,position),axis)>2*skin;
                position=result;
                if(roof)note(roof);
                for(const hit of inclines)note(hit,1);
                if(touch)note(floor,4);
            }else{
                position=add(next,scale(axis,vertical-rise));
                for(const hit of inclines)note(hit,1);
                if(roof)note(roof);
            }
            return true;
        }
        // Resolve rising, lateral travel, then descent. In a single
        // diagonal move a platform can end before the capsule descends.
        if(!stride())for(let rest of [scale(axis,Math.max(0,vertical)),side,scale(axis,Math.min(0,vertical))]){
            for(let pass=0;pass<6&&len(rest)>eps;pass++){
                const falling=dot(rest,axis)<-eps&&len(sub(rest,scale(axis,dot(rest,axis))))<eps;
                const shell=falling?Math.max(0,cfg.skinWidth):0;
                const hit=falling?sweep(core,boxes,position,add(rest,scale(axis,-shell)),true):
                    sweep(build,boxes,position,rest);
                if(falling&&hit)hit.f=clamp((hit.f*(len(rest)+shell)-shell)/len(rest));
                if(!hit){position=add(position,rest);break}
                position=add(position,scale(rest,Math.max(0,hit.f-skin/len(rest))));
                rest=scale(rest,1-hit.f);
                const inclination=dot(hit.normal,axis),dy=dot(rest,axis);
                const across=sub(rest,scale(axis,dy));
                note(hit);
                if(dy< -eps&&inclination>=slope&&len(across)<eps)break;
                const normal=inclination>0&&inclination<slope&&dot(across,hit.normal)<0?
                    unit(sub(hit.normal,scale(axis,inclination))):hit.normal;
                rest=sub(rest,scale(normal,Math.min(0,dot(rest,normal))));
            }
        }
        return publish(c,w,motion,position,flags,touches);
    }
    function publish(c,w,motion,position,flags,touches){
        const n=c.$node,cfg=c.shape;
        const delta=sub(position,w.p);
        S.move(n,position);
        // Move updates the Transform immediately. The next simulation
        // evaluates triggers from the start of this kinematic move. Several
        // moves can accumulate, unless an intervening teleport resets it.
        if(S.physics.world3D&&cfg.detectCollisions){
            const end=c.target?.end;
            const from=end&&end.x===w.p.x&&end.y===w.p.y&&end.z===w.p.z?c.target.start:w.p;
            c.target={start:from,end:S.world(n).p};
        }
        c.velocity=S.time.deltaTime>0?scale(delta,1/S.time.deltaTime):v();
        c.collisionFlags=flags;
        // Contact notifications can dispatch through native event handlers.
        // No spatial snapshot can survive one of those callbacks.
        if(S.spatialRead&&(touches.size||touches.length))S.physics.endRead();
        for(const [b,hit] of touches){
            // The object and transform identify the leaf collider. A
            // compound body's Rigidbody can live on a different node.
            const target=b.n;
            if(n.dead||target.dead||b.owner?.dead)continue;
            S.hook(n,'OnControllerColliderHit',[{$type:'ControllerColliderHit',controller:c,normal:hit.normal,point:hit.point,
                moveDirection:hit.direction||unit(motion),moveLength:hit.length??len(motion),collider:b.source.component,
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
