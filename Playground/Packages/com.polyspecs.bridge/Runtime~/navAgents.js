// Navigation agents, independent of the renderer and physics backend.
// Integrate the previous steering request before computing the next one.
// That ordering is observable in both velocity and desiredVelocity.
function polyNavAgents(M,S,api){
    const {add,sub,scale,copy,v,vec,unit,len,dot,rotate,inv,look,clamp,slerp,rad}=M;
    const {N,area,price,locate,obstacles}=api;
    const active=new Set(),up=v(0,1),epsilon=1e-6;
    const f=Math.fround,rounded=p=>v(f(p.x),f(p.y),f(p.z));
    function valid(c){
        if(!c.on)return false;
        if(c.sample?.cell.mesh.valid)return true;
        // A script may register a surface in Awake and address the agent
        // from Start, before its first navigation update.
        return c.revision!==api.revision()&&bind(c,position(c));
    }
    const fail=s=>{throw S.exception('NavMeshAgent: '+s)};
    const filter=c=>({areaMask:c.areaMask,agentTypeID:c.agentTypeID,costs:c.costs});
    const planeUp=c=>c.sample?rotate(c.sample.cell.mesh.rotation,up):up;
    const atFeet=c=>c.position;
    function body(c){
        const p=!c.arc&&c.sample?.cell.detail?.upper&&N.sq(c.position,c.sample.point)<1e-8?
            N.ground(c.sample):c.position;
        return add(p,scale(planeUp(c),c.baseOffset));
    }
    const position=c=>S.world(c.$node).p;
    const clampSpeed=(v,max)=>len(v)>max?scale(unit(v),max):v;
    const towards=(a,b,amount)=>add(a,clampSpeed(sub(b,a),amount));
    const displaced=(a,b)=>N.sq(a,b)>1e-9;
    // In the 6.7 player, Warp and SetDestination search an axis-aligned
    // box scaled by the actor's radius. Static queries and link endpoints
    // use their own extents. A failed command must leave the path alone.
    function command(c,p){
        const f=filter(c),r=c.radius;
        f.extents=v(20*r,15*r,20*r);
        return locate(p,f);
    }
    const pointRef=(c,p)=>locate(p,filter(c));
    function registered(type){
        // An enabled agent joins the first compatible surface that reaches
        // it. A second surface registered later does not teleport it.
        for(const c of active)if(c.agentTypeID===type&&!c.sample&&!c.request&&!c.follow)
            if(bind(c,position(c)))reset(c);
    }
    function attach(c,raw){
        if(c.role==='agent'){
            Object.assign(c,{agentTypeID:0,areaMask:-1,height:2,radius:.5,speed:3.5,
                acceleration:8,angularSpeed:120,stoppingDistance:0,baseOffset:0,autoBraking:true,
                autoTraverseOffMeshLink:true,autoRepath:true,updateRotation:true,updatePosition:true,
                updateUpAxis:true,avoidancePriority:50,obstacleAvoidanceType:4},raw);
            c.costs=raw.costs?.length===32?raw.costs.slice():api.costs.slice();
            c.sample=null;c.position=v();c.stopped=false;c.revision=-1;
            reset(c);
        }else{
            Object.assign(c,{height:2,radius:.5,shape:1,carving:false,carveOnlyStationary:true,
                carvingMoveThreshold:.1,carvingTimeToStationary:.5},raw);
            c.size=vec(raw.size||[1,1,1]);c.velocity=vec(raw.velocity||[0,0,0]);c.center=vec(raw.center||[0,0,0]);
        }
    }
    function enable(c,on){
        if(c.role==='obstacle'){
            if(on){obstacles.add(c);remember(c)}
            else obstacles.delete(c);
            api.dirty();return;
        }
        if(!on){active.delete(c);reset(c);c.sample=null;return}
        if(active.size>=2048)fail('agent limit exceeded');
        active.add(c);
        c.position=copy(position(c));c.stopped=false;
        bind(c,c.position);reset(c);
    }
    function bind(c,p){
        c.sample=command(c,p);
        c.revision=api.revision();
        if(c.sample)c.position=copy(c.sample.point);
        c.last=copy(position(c));
        return !!c.sample;
    }
    function reset(c){
        leave(c);
        c.pending=false;c.request=null;c.stale=false;c.follow=false;
        c.path=api.path();c.path.status=0;c.index=0;
        c.destination=copy(c.position);c.target=copy(c.position);c.routeGoal=null;
        c.remaining=0;c.velocity=v();c.desired=v();c.manual=null;c.landing=null;
        c.motor=v();c.resume=false;c.aim=null;
    }
    function leave(c){
        if(!c.arc)return;
        c.arc.link.occupants.delete(c);c.arc=null;c.crossing=null;
    }
    function place(c,p,warp=false){
        const point=warp?command(c,p):pointRef(c,p);
        if(!point)return false;
        c.sample=point;c.position=point.point;
        if(warp)reset(c);
        if(c.updatePosition||warp)S.move(c.$node,body(c));
        c.last=copy(position(c));
        return true;
    }
    function finishLink(c,landing=null,manual=false){
        if(!c.arc)return;
        const arc=c.arc;
        leave(c);
        c.sample=landing?pointRef(c,landing):null;
        if(!c.sample)c.sample=pointRef(c,arc.endPos);
        // CompleteOffMeshLink runs in a script, often after Update. It
        // releases the reservation and changes nextPosition immediately.
        // The Transform still belongs to that frame's animation until the
        // next simulation step. Resume from the entry steering velocity.
        c.position=copy(manual&&c.sample?arc.endPos:c.sample?.point||arc.endPos);
        c.index++;
        if(!manual){
            c.velocity=v();c.motor=v();c.desired=v();
            if(c.updatePosition)S.move(c.$node,body(c));
        }
        c.last=copy(position(c));
        distance(c);
        if(manual&&c.follow)c.target=copy(c.destination);
        c.resume=manual&&c.follow;
    }
    function passage(arc){
        return {$type:'AI.OffMeshLinkData',$struct:true,valid:!!arc?.link.valid,activated:!!arc?.link.active,linkType:arc?.link.linkType||0,
            startPos:copy(arc?.startPos||v()),endPos:copy(arc?.endPos||v()),owner:arc?.link.owner||null,
            offMeshLink:arc?.link.owner?.$type==='AI.OffMeshLink'?arc.link.owner:null};
    }
    function distance(c){
        const points=c.path.corners;
        if(c.index>=points.length){c.remaining=0;c.follow=false;c.target=copy(c.position);return}
        const goal=points[c.index];
        c.target=copy(goal);
        // Link travel time is unknown until the agent lands. Unity
        // reports an infinite distance while the route contains a link.
        for(let i=c.index-1;i<c.path.links.length;i++)
            if(c.path.links[i]){c.remaining=Infinity;return}
        // The player reports a finite distance once the local corridor
        // includes the destination (at most three remaining segments).
        if(points.length-c.index>3){c.remaining=Infinity;return}
        let d=len(sub(goal,c.position));
        for(let i=c.index+1;i<points.length;i++)d+=len(sub(points[i],points[i-1]));
        c.remaining=d;
    }
    function snapshot(path,from=0,pos=null){
        const r={...path,corners:path.corners.slice(from).map(copy),areas:path.areas.slice(from),links:path.links.slice(from)};
        if(pos&&r.corners.length)r.corners[0]=copy(pos);
        return r;
    }
    function install(c,p){
        if(!p||!p.corners.length||p.status===2)return false;
        leave(c);
        c.path=snapshot(p);c.index=1;c.pending=false;c.stale=false;c.request=null;c.resume=false;
        c.destination=copy(p.corners[p.corners.length-1]);c.follow=true;
        c.routeGoal=copy(c.destination);distance(c);return true;
    }
    function queue(c,p){
        if(!valid(c)||!N.finite(p))return false;
        // Requests share one slot. Replacing the destination while a path
        // is pending must not transiently reset a moving agent's velocity.
        const end=command(c,p);
        if(!end)return false;
        if(c.follow&&!c.stale&&c.path.status===0&&!displaced(c.routeGoal,end.point))return true;
        c.destination=copy(end.point);c.request=copy(end.point);c.pending=true;
        // An endpoint on the current convex polygon needs no path search.
        // Unity exposes its target and distance immediately, but hasPath
        // first becomes true on the following simulation update.
        if(c.sample.cell.fan===end.cell.fan&&!c.follow){
            c.target=copy(end.point);c.remaining=len(sub(end.point,c.position));
            c.pending=false;
        }
        return true;
    }
    function solve(c){
        // Repeated chase requests are common. Keep only the newest
        // destination while the agent is between registered surfaces.
        if(!c.request||c.arc)return;
        if(!valid(c)){reset(c);return}
        const result=api.path();
        const target=c.request;
        if(api.plan(atFeet(c),target,filter(c),result)){
            install(c,result);
            c.routeGoal=copy(target);
        }
        else{reset(c);c.path.status=2}
    }
    // Re-evaluate the approach through both spans as the agent turns.
    // Keep simulation changes private to its own path snapshot.
    function approach(c){
        const i=c.index,path=c.path,ahead=path.links[i];
        if(!ahead?.edge)return;
        const goal=path.corners[i+2]||ahead.endPos;
        const {entry,exit}=ahead.edge;
        const endPos=N.portalPoint(exit,c.position,goal);
        const startPos=N.portalPoint(entry,c.position,endPos);
        path.corners[i]=startPos;
        path.corners[i+1]=endPos;
        path.links[i]={...ahead,startPos,endPos,distance:len(sub(startPos,endPos))};
        c.target=copy(startPos);
    }
    function onLink(c){
        if(!c.follow||c.arc||c.stopped)return;
        approach(c);
        const ahead=c.path.links[c.index];
        if(ahead&&ahead.link.active&&N.sq(c.position,ahead.startPos)<(c.radius*2.25)**2){
            c.index++;
            distance(c);
        }
        let link=c.path.links[c.index-1];
        if(!link||!link.link.active)return;
        if(link.edge){
            const endPos=N.portalPoint(link.edge.exit,c.position);
            link={...link,endPos,distance:len(sub(link.startPos,endPos))};
            c.path.corners[c.index]=endPos;
            c.target=copy(endPos);
        }
        c.arc=link;link.link.occupants.add(c);
        c.crossing={origin:copy(c.position),time:0};
        if(c.autoTraverseOffMeshLink){c.velocity=v();c.motor=v();c.desired=v()}
    }
    function stepLink(c,dt,old){
        if(!c.autoTraverseOffMeshLink){
            if(c.crossing.time>0)c.velocity=v();
            c.crossing.time+=dt;
            return;
        }
        if(c.stopped||!(c.speed>0)){c.velocity=v();return}
        const {startPos:a,endPos:b,distance:span}=c.arc;
        const anim=c.crossing;
        // Model the entry and crossing intervals measured by NavLinkChecks.
        // At low speeds the last frame may run slightly past the landing.
        // Carry that displacement into the connected floor, then resume
        // normal steering at the configured maximum speed.
        const duration=f(span/(2*c.speed)),entry=f(Math.min(span*.15,c.radius*2.25)/(2*c.speed));
        anim.time=f(anim.time+dt);
        const p=rounded(anim.time<entry?N.between(anim.origin,a,anim.time/entry):
            N.between(a,b,(anim.time-entry)/Math.max(epsilon,duration-entry)));
        const velocity=rounded(scale(sub(p,old),1/dt));
        if(anim.time>duration){
            finishLink(c,p);
            c.landing=velocity;
            c.velocity=rounded(clampSpeed(velocity,c.speed));c.motor=c.velocity;
        }else{
            c.position=p;c.velocity=velocity;
            if(c.updatePosition)S.move(c.$node,body(c));
            c.last=copy(position(c));
        }
    }
    // Clip manual movement to the current surface. The second cast slides
    // along a boundary instead of crossing an excluded area or a gap.
    function constrain(c,delta){
        const f=filter(c),p=c.position,goal=add(p,delta);
        let hit=api.ray(p,goal,f);
        if(!N.finite(hit.position))return;
        if(hit.hit){
            const rest=sub(goal,hit.position),slide=sub(rest,scale(hit.normal,dot(rest,hit.normal)));
            const next=api.ray(hit.position,add(hit.position,slide),f);
            if(N.finite(next.position))hit=next;
        }
        const candidate=locate(hit.position,f,undefined,c.sample.cell.mesh);
        if(candidate){c.sample=candidate;c.position=copy(candidate.point)}
    }
    function request(c){
        c.braking=false;
        if(c.stopped||!c.follow||c.arc)return v();
        const next=c.aim||sub(c.target,c.position);
        const speed=Math.max(0,c.speed);
        if(!speed||!len(next))return v();
        const vel=len(c.motor);
        // Measure distance at the beginning of the steering interval.
        // At cruise speed, braking starts within two agent radii. While
        // accelerating the corresponding approach speed can be lower.
        const margin=c.remaining+vel*c.dt;
        let target=margin<=c.stoppingDistance?0:speed;
        c.braking=c.autoBraking&&vel>epsilon&&margin*speed<=2*c.radius*vel;
        if(c.braking)target=clamp(vel-vel*vel*c.dt/(2*margin),0,speed);
        return scale(unit(next),target);
    }
    function integrate(c,dt){
        if(c.arc)return;
        c.landing=null;
        if(c.resume){c.resume=false;distance(c);approach(c);c.aim=sub(c.target,c.position)}
        const old=c.position;
        const normal=planeUp(c);
        c.dt=dt;
        if(c.manual){
            constrain(c,scale(c.manual,dt));c.manual=null;
            c.velocity=scale(sub(c.position,old),1/dt);c.motor=c.velocity;
        }else{
            // Keep steering separate from motion on the sampled floor. A
            // step in the height mesh must not consume the next frame's
            // acceleration budget or supply upward launch velocity.
            let velocity=c.braking?c.desired:towards(c.motor,c.desired,c.acceleration*dt);
            velocity=rounded(velocity);
            const delta=rounded(scale(velocity,dt));
            if(c.follow){
                const remaining=sub(c.target,old),last=c.index===c.path.corners.length-1;
                if(len(remaining)<=len(delta)+epsilon){
                    c.position=copy(c.target);
                    if(last){
                        c.follow=false;c.remaining=0;c.desired=v();velocity=v();
                    }else{
                        c.index++;
                        // Carry momentum around the corner. Acceleration and
                        // the boundary cast constrain the following turn.
                    }
                }else{
                    if(dot(velocity,remaining)>0&&len(delta)>0&&
                        Math.abs(dot(unit(velocity),unit(remaining))-1)<1e-6)c.position=rounded(add(old,delta));
                    else if(len(delta)>epsilon)constrain(c,delta);
                }
            }else if(len(delta)>epsilon)constrain(c,delta);
            c.motor=c.velocity=velocity;
        }
        if(!c.arc&&c.sample&&c.position!==old&&c.sample.point!==c.position){
            const next=N.advance(c.sample,c.position,filter(c));
            if(next){
                c.sample=next;
                // Preserve single-precision motion on a flat floor.
                if(N.sq(next.point,c.position)>1e-12)c.position=copy(next.point);
            }else if(!c.path.links[c.index-1])c.position=copy(c.sample.point);
        }
        // Report motion over a slope, including its vertical component.
        const rise=dot(sub(c.position,old),normal);
        if(c.follow)c.velocity=add(c.velocity,scale(normal,rise/dt-dot(c.velocity,normal)));
        // Drop a corner once a direct segment on the same area reaches
        // the next one. Revisiting a corner behind the actor induces loops.
        if(c.follow&&c.sample&&c.index+1<c.path.corners.length&&
           !c.path.links[c.index]&&!c.path.links[c.index-1]&&
           N.sq(c.target,c.position)<=Math.max(c.radius*c.radius,len(c.velocity)**2*dt*dt)){
            const step=c.path.corners[c.index+1],floor=c.sample.cell;
            const hit=N.cast(c.sample,step,{...filter(c),areaMask:floor.mask},c.position);
            if(!hit.hit&&N.finite(hit.position)&&N.sq(hit.position,step)<1e-5)c.index++;
        }
        if(c.follow)distance(c);
        else c.target=copy(c.position);
        if(c.updatePosition)S.move(c.$node,body(c));
        c.last=copy(position(c));
        if(c.updateRotation&&len(c.velocity)>.0001){
            const desired=look(c.velocity,c.updateUpAxis?planeUp(c):up);
            const rot=S.world(c.$node).q;
            const angle=2*Math.acos(clamp(Math.abs(rot.x*desired.x+rot.y*desired.y+rot.z*desired.z+rot.w*desired.w)));
            if(angle>epsilon)S.turn(c.$node,slerp(rot,desired,Math.min(1,c.angularSpeed*rad*dt/angle),false,true));
        }
    }

    function remember(c){
        const w=S.world(c.$node);
        c.p=copy(w.p);c.q=copy(w.q);c.s=copy(w.s);c.stationary=0;
        c.visible=!!c.carving;
    }
    function moved(c,dt){
        const w=S.world(c.$node);
        const t=Math.max(.0001,c.carvingMoveThreshold);
        if(N.sq(w.p,c.p)>t*t||N.sq(w.s,c.s)>t*t||Math.abs(w.q.x*c.q.x+w.q.y*c.q.y+w.q.z*c.q.z+w.q.w*c.q.w)<.99999){
            const before=c.visible;
            remember(c);c.visible=c.carving&&!c.carveOnlyStationary;
            if(before||c.visible)api.dirty();
        }else if(c.carving&&!c.visible&&(c.stationary+=dt)>=c.carvingTimeToStationary){
            c.visible=true;api.dirty();
        }
    }
    // Subtract each convex silhouette from intersecting triangles. Clip the
    // remainder at the next plane only. Already emitted outside polygons
    // are disjoint. This also preserves narrow walkways on large source faces.
    function carve(m){
        const cuts=[],unrotate=inv(m.rotation);
        for(const c of obstacles){
            if(!c.visible)continue;
            const position=add(c.p,rotate(c.q,M.mul(c.s,c.center)));
            const center=rotate(unrotate,sub(position,m.position));
            const radius=m.settings.agentRadius;
            const x=rotate(unrotate,rotate(c.q,v(1,0,0)));
            const yaw=Math.atan2(x.z,x.x),co=Math.cos(yaw),si=Math.sin(yaw);
            const p=[];
            function corner(u,w){p.push(v(center.x+co*u-si*w,0,center.z+si*u+co*w))}
            const h=Math.abs(c.s.y)*(c.shape===0?c.height:c.size.y)/2;
            if(c.shape===0){
                const r=c.radius*Math.max(Math.abs(c.s.x),Math.abs(c.s.z))+radius;
                for(let i=0;i<12;i++)corner(r*Math.cos(Math.PI*i/6),r*Math.sin(Math.PI*i/6));
            }else{
                const a=Math.abs(c.s.x*c.size.x)/2+radius,b=Math.abs(c.s.z*c.size.z)/2+radius;
                if(a<epsilon||b<epsilon)continue;
                corner(-a,-b);corner(a,-b);corner(a,b);corner(-a,b);
            }
            cuts.push({p,min:Math.min(...p.map(a=>a.x)),max:Math.max(...p.map(a=>a.x)),
                near:Math.min(...p.map(a=>a.z)),far:Math.max(...p.map(a=>a.z)),
                bottom:center.y-h-m.settings.agentHeight,top:center.y+h});
        }
        if(!cuts.length)return null;
        function partition(polygon,hole,result){
            let inside=polygon;
            for(let i=0;i<hole.length;i++){
                const a=hole[i],b=hole[(i+1)%hole.length],left=[],right=[];
                let last=inside[inside.length-1],prev=N.side(a,b,last);
                for(const current of inside){
                    const d=N.side(a,b,current);
                    if((prev>0)!==(d>0)){
                        const mid=N.between(last,current,prev/(prev-d));
                        left.push(mid);right.push(mid);
                    }
                    if(d>0)left.push(current);
                    else right.push(current);
                    last=current;prev=d;
                }
                if(right.length>=3)result.push(right);
                if(left.length<3)break;
                inside=left;
            }
        }
        return (a,b,c,emit)=>{
            const xmin=Math.min(a.x,b.x,c.x),xmax=Math.max(a.x,b.x,c.x),ymin=Math.min(a.y,b.y,c.y),ymax=Math.max(a.y,b.y,c.y);
            const zmin=Math.min(a.z,b.z,c.z),zmax=Math.max(a.z,b.z,c.z);
            let polygons=null;
            for(const cut of cuts){
                if(xmax<=cut.min||xmin>=cut.max||zmax<=cut.near||zmin>=cut.far||ymin>cut.top||ymax<cut.bottom)continue;
                const next=[];
                for(const poly of polygons||[[a,b,c]])partition(poly,cut.p,next);
                if(!next.length)return;
                if(next.length>8192)fail('carve subdivision limit exceeded');
                polygons=next;
            }
            if(!polygons){emit(a,b,c);return}
            for(const points of polygons)for(let i=1;i+1<points.length;i++)emit(points[0],points[i],points[i+1]);
        };
    }
    // Short-range steering for other agents and uncarved objects. Resolve
    // all requests from a common snapshot before updating any velocities.
    function avoid(c,wanted){
        if(!c.obstacleAvoidanceType||!c.follow||c.stopped||!len(wanted)||c.arc)return wanted;
        const up=planeUp(c),right=unit(M.cross(up,wanted)),speed=len(wanted);
        let correction=v();
        const time=clamp(api.prediction(),.12,2);
        function obstacle(center,radius,velocity,influence){
            const offset=sub(center,c.position),depth=dot(offset,up);
            if(Math.abs(depth)>c.height)return;
            // Steering is applied on the following tick. Include a small
            // margin for that interval when predicting a grazing encounter.
            const delta=sub(offset,scale(up,depth)),range=(radius+c.radius)*1.035;
            if(dot(delta,wanted)<0&&len(delta)>range)return;
            const closing=sub(wanted,velocity);
            const t=clamp(dot(delta,closing)/Math.max(.0001,dot(closing,closing)),0,time);
            const closest=sub(delta,scale(closing,t));
            if(len(closest)>=range)return;
            const side=dot(right,closest);
            const steering=Math.max(0,range-len(closest))/Math.max(t,.15);
            correction=add(correction,scale(right,(side>.0001?-1:1)*influence*steering));
            if(t<.17)correction=add(correction,scale(wanted,-.4*influence));
        }
        for(const b of active){
            // NavMesh registration is a path constraint, not a physical
            // partition. Two different agent types can meet at the same
            // gate. Check their world-space overlap on compatible planes.
            if(b===c||!valid(b)||b.arc||b.avoidancePriority>c.avoidancePriority)continue;
            if(b.sample.cell.mesh!==c.sample.cell.mesh&&dot(up,planeUp(b))<=0)continue;
            if(N.sq(c.position,b.position)>(c.radius+b.radius+time*(speed+b.speed))**2)continue;
            obstacle(b.position,b.radius,b.velocity,1);
        }
        for(const b of obstacles)if(!b.visible){
            const w=S.world(b.$node);
            const r=b.shape===0?b.radius*Math.max(Math.abs(w.s.x),Math.abs(w.s.z)):
                Math.hypot(b.size.x*w.s.x,b.size.z*w.s.z)*.5;
            obstacle(add(w.p,rotate(w.q,M.mul(w.s,b.center))),r,b.velocity,1);
        }
        const next=clampSpeed(add(wanted,correction),speed);
        const height=dot(next,up);
        // While approaching a constrained turn use planar motor input.
        // The height field supplies the rise, including on tilted floors.
        if(Math.abs(height)>epsilon&&(c.index+1<c.path.corners.length||len(correction)>epsilon||
            N.wallDistance(c.sample,filter(c),c.radius*2).hit))
            return sub(next,scale(up,height));
        return next;
    }
    function tick(dt){
        if(!active.size&&!obstacles.size)return;
        dt=f(dt);
        for(const o of obstacles)moved(o,dt);
        for(const c of active){
            if(c.revision!==api.revision()&&(!c.arc||!c.arc.link.valid)){
                if(c.arc)leave(c);
                c.stale=c.follow||c.path.status===1;
                const target=c.request||c.routeGoal||c.destination;
                if(!bind(c,c.position)){
                    if(!bind(c,position(c))){reset(c);continue}
                }
                if(c.stale&&c.autoRepath)queue(c,target);
            }
            if(!valid(c))continue;
            if(c.updatePosition&&!c.arc&&displaced(position(c),c.last)){
                place(c,position(c));if(c.follow)distance(c);
            }
            const old=c.position;
            // Steering uses the heading at the start of this interval.
            // Velocity and the Transform report the result one step later.
            c.aim=c.follow&&!c.arc&&!c.request?sub(c.target,c.position):null;
            if(dt>0)integrate(c,dt);
            solve(c);
            onLink(c);
            if(c.arc&&dt>0)stepLink(c,dt,old);
        }
        if(dt<=0)return;
        for(const c of active)if(valid(c)&&(!c.arc||c.autoTraverseOffMeshLink)){
            c.desired=avoid(c,request(c));
        }
    }

    function sampleAhead(c,mask,distance,write){
        if(!c.follow)return write(N.miss());
        const f=filter(c);let p=c.position,d=0;
        for(let i=c.index;i<c.path.corners.length;i++){
            const next=c.path.corners[i],span=len(sub(next,p));
            const end=span>distance?N.between(p,next,distance/span):next;
            const hit=api.ray(p,end,{...f,areaMask:mask});
            if(hit.hit||distance<=span||i+1===c.path.corners.length){
                hit.distance+=d;
                return write(hit);
            }
            d+=span;distance-=span;p=next;
        }
        return write(N.miss());
    }
    function call(c,name,args,writeHit){
        const [a,b,d]=args;
        let key=name.slice(4);
        if(c.role==='obstacle'){
            if(name.startsWith('get_'))return copy(c[key]);
            if(name.startsWith('set_')){
                c[key]=copy(a);
                if(c.on){remember(c);api.dirty()}
                return;
            }
            fail(name);
        }
        switch(name){
            case 'get_isOnNavMesh':return +!!valid(c);
            case 'get_navMeshOwner':return valid(c)?c.sample.cell.mesh.owner:null;
            case 'SetDestination':return +queue(c,a);
            case 'set_destination':queue(c,a);return;
            case 'get_destination':return copy(c.destination);
            case 'get_velocity':return copy(c.landing||c.velocity);
            case 'set_velocity':if(N.finite(a))c.manual=copy(a);return;
            case 'get_desiredVelocity':return copy(c.desired);
            case 'get_steeringTarget':return copy(c.target);
            case 'get_remainingDistance':return c.remaining;
            case 'get_pathPending':return +c.pending;
            case 'get_isPathStale':return +c.stale;
            case 'get_hasPath':return +(!c.landing&&c.follow&&c.remaining>.01);
            case 'get_pathStatus':return c.path.status;
            case 'get_pathEndPosition':return copy(c.path.corners[c.path.corners.length-1]||c.position);
            case 'get_path':return snapshot(c.path,Math.max(0,c.index-1),c.position);
            case 'set_path':install(c,a);return;
            case 'SetPath':return +(!!valid(c)&&install(c,a));
            case 'get_nextPosition':return c.arc&&!c.autoTraverseOffMeshLink&&c.updatePosition?
                copy(position(c)):body(c);
            case 'set_nextPosition':if(valid(c))place(c,a);return;
            case 'get_isStopped':return +c.stopped;
            case 'set_isStopped':c.stopped=!!a;return;
            case 'get_walkableMask':return c.areaMask;
            case 'set_walkableMask':key='areaMask';break;
            case 'get_isOnOffMeshLink':return +!!c.arc;
            case 'get_currentOffMeshLinkData':return passage(c.arc);
            case 'get_nextOffMeshLinkData':return passage(c.path.links.slice(c.index).find(x=>x));
            case 'ActivateCurrentOffMeshLink':if(c.arc){c.arc.link.active=!!a;api.dirty()}return;
            case 'CompleteOffMeshLink':finishLink(c,null,true);return;
            case 'Resume':c.stopped=false;return;
            case 'Stop':c.stopped=true;return;
            case 'ResetPath':finishLink(c);reset(c);return;
            case 'Warp':return +(c.on&&place(c,a,true));
            case 'Move':
                if(valid(c)&&N.finite(a)){
                    constrain(c,a);
                    if(c.updatePosition)S.move(c.$node,body(c));
                    c.last=copy(position(c));
                    if(c.follow)distance(c);
                }
                return;
            case 'CalculatePath':if(!valid(c)){N.clear(b);return 0}return +api.plan(atFeet(c),a,filter(c),b);
            case 'FindClosestEdge':return writeHit(a,valid(c)?api.wall(atFeet(c),filter(c)):N.miss());
            case 'Raycast':return writeHit(b,valid(c)?api.ray(atFeet(c),a,filter(c)):N.miss());
            case 'SamplePathPosition':return sampleAhead(c,a,b,result=>writeHit(d,result));
            case 'SetAreaCost':case 'SetLayerCost':c.costs[area(a)]=price(b);return;
            case 'GetAreaCost':case 'GetLayerCost':return c.costs[area(a)];
        }
        if(name.startsWith('get_'))return copy(c[key]);
        if(!name.startsWith('set_'))fail(name);
        if(['radius','height','speed','acceleration','stoppingDistance','angularSpeed'].includes(key))
            c[key]=Math.max(0,a);
        else if(key==='avoidancePriority')c[key]=clamp(a,0,99);
        else c[key]=copy(a);
        if(key==='agentTypeID'||key==='areaMask'){
            c.stale=c.follow;c.revision=-1;
        }
        if(key==='updatePosition'&&a&&valid(c)){
            S.move(c.$node,body(c));c.last=copy(position(c));
        }
    }
    return {attach,enable,registered,tick,carve,call};
}
