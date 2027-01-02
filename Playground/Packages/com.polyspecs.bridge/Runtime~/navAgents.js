// Navigation agents, independent of the renderer and physics backend.
// Integrate the previous steering request before computing the next one.
// That ordering is observable in both velocity and desiredVelocity.
function polyNavAgents(M,S,api){
    const {add,sub,scale,copy,v,vec,unit,len,dot,rotate,inv,look,clamp,slerp,rad}=M;
    const {N,area,price,locate,obstacles}=api;
    const active=new Set(),routes=new Set(),up=v(0,1),epsilon=1e-6;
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
    function radiusOf(c){
        const s=S.world(c.$node).s;
        return c.radius*Math.max(Math.abs(s.x),Math.abs(s.z));
    }
    function body(c){
        const p=!c.arc&&c.sample?.cell.detail?.upper&&N.sq(c.position,c.sample.point)<1e-8?
            N.ground(c.sample):c.position;
        return add(p,scale(planeUp(c),c.baseOffset*S.world(c.$node).s.y));
    }
    const position=c=>S.world(c.$node).p;
    const clampSpeed=(v,max)=>len(v)>max?scale(unit(v),max):v;
    const towards=(a,b,amount)=>add(a,clampSpeed(sub(b,a),amount));
    const displaced=(a,b)=>N.sq(a,b)>1e-9;
    // In the 6.7 player, Warp and SetDestination search an axis-aligned
    // box scaled by the actor's radius. Static queries and link endpoints
    // use their own extents. A failed command must leave the path alone.
    function command(c,p){
        const f=filter(c),r=radiusOf(c);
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
            Object.assign(c,{shape:1,carving:false,carveOnlyStationary:true,
                carvingMoveThreshold:.1,carvingTimeToStationary:.5},raw);
            const diameter=2*(raw.radius??.5);
            c.size=vec(raw.size||[diameter,raw.height??(c.shape===0?2:1),diameter]);
            c.velocity=vec(raw.velocity||[0,0,0]);c.center=vec(raw.center||[0,0,0]);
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
    function reset(c,coast=false){
        routes.delete(c);
        leave(c);
        c.pending=false;c.request=null;c.stale=false;c.follow=false;c.filterChanged=false;
        c.search=null;c.resteer=false;c.optimize=null;
        c.path=api.path();c.path.status=0;c.index=0;
        c.destination=copy(c.position);c.target=copy(c.position);c.routeGoal=null;
        c.remaining=0;c.landing=null;c.resume=false;c.aim=null;
        // ResetPath discards the corridor immediately. Commands already sent
        // to the motor complete on the next tick, then decelerate normally.
        if(!coast){c.velocity=v();c.desired=v();c.motor=v();c.manual=null;c.braking=false}
    }
    function leave(c){
        if(!c.arc)return;
        c.arc.link.occupants.delete(c);c.arc=null;c.crossing=null;
    }
    function place(c,p,warp=false,external=false){
        if(!N.finite(p))return false;
        if(warp){
            const point=command(c,p);
            if(!point)return false;
            c.sample=point;c.position=point.point;
            reset(c);
            // Warp sets the Transform even for detached agents. Projection
            // and base offset belong to nextPosition until the next step.
            S.move(c.$node,p);
        }else{
            displace(c,sub(p,c.position));
            if(c.updatePosition&&!external)S.move(c.$node,body(c));
        }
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
        // includes the destination (up to three remaining segments).
        if(points.length-c.index>3){c.remaining=Infinity;return}
        let d=len(sub(goal,c.position));
        for(let i=c.index+1;i<points.length;i++)d+=len(sub(points[i],points[i-1]));
        c.remaining=d;
    }
    function snapshot(path,from=0,pos=null,cell=null){
        const r={...path,corners:path.corners.slice(from).map(copy),areas:path.areas.slice(from),links:path.links.slice(from)};
        if(pos&&r.corners.length)r.corners[0]=copy(pos);
        N.copyCorridor(path,r,cell,path.links.slice(0,from).filter(Boolean).length);
        return r;
    }
    function install(c,p){
        if(!p||!p.corners.length||p.status===2)return false;
        leave(c);
        routes.delete(c);
        c.path=snapshot(p);c.index=1;c.pending=false;c.stale=false;c.request=null;c.resume=false;
        c.search=null;c.resteer=false;c.optimize=null;
        c.destination=copy(p.corners[p.corners.length-1]);c.follow=true;
        c.routeGoal=copy(c.destination);c.filterChanged=false;distance(c);return true;
    }
    function queue(c,p){
        if(!valid(c)||!N.finite(p))return false;
        // Requests share one slot. Replacing the destination while a path
        // is pending must not transiently reset a moving agent's velocity.
        const end=command(c,p);
        if(!end)return false;
        if(c.request&&!displaced(c.request,end.point))return true;
        if(!c.request&&c.follow&&!c.stale&&c.path.status===0&&!displaced(c.routeGoal,end.point))return true;
        // An endpoint moving within its convex polygon can reuse the open
        // search. Discarding it every frame would starve chase targets.
        if(c.search&&c.search.end.cell.fan===end.cell.fan)Object.assign(c.search.end,end);
        else c.search=null;
        routes.add(c);
        // Until the next navigation step the public destination is
        // the first queued request. The search consumes the latest one.
        if(!c.request)c.destination=copy(end.point);
        c.request=copy(end.point);c.pending=true;
        // An endpoint on the current convex polygon needs no path search.
        // Unity exposes its target and distance immediately, but hasPath
        // first becomes true on the following simulation update.
        if(c.sample.cell.fan===end.cell.fan&&!c.follow){
            c.target=copy(end.point);c.remaining=len(sub(end.point,c.position));
            c.pending=false;
        }
        return true;
    }
    function solve(c,budget){
        if(!c.request||c.arc)return;
        if(!valid(c)){reset(c);return}
        let work=c.search;
        if(!work||work.revision!==api.revision()){
            if(c.pending&&budget.left<=0)return;
            const result=api.path(),f=filter(c);
            const start=c.sample,end=locate(c.request,f);
            if(!end){reset(c);c.path.status=2;return}
            if(start.cell.fan!==end.cell.fan)c.pending=true;
            const step=N.beginRoute(start,end,f,result);
            work=c.search={result,start,end,step,revision:api.revision(),local:start.cell.fan===end.cell.fan};
        }
        // Same-polygon commands need no graph expansion. A deferred search
        // belongs only to its latest request and its original mesh revision.
        const done=work.step(work.local?{left:1}:budget);
        if(done===null)return;
        if(!done){reset(c);c.path.status=2;return}
        const target=c.request;
        if(displaced(work.start.point,c.position)&&!N.rejoin(work.result,c.sample,work.start)){
            // A linked path cannot be re-pulled through ordinary portals.
            // Retain its crossings if the start stayed on the same polygon.
            if(c.sample.cell.fan!==work.start.cell.fan){c.search=null;return}
            work.result.corners[0]=copy(c.position);
        }
        install(c,work.result);
        c.routeGoal=copy(target);
    }
    // Share asynchronous polygon expansions across all pending agents.
    // A reissued chase keeps its place. An unfinished slice moves to
    // the tail, even when the frame budget is only one polygon.
    function schedule(){
        let left=api.iterations(),waiting=routes.size;
        for(const c of routes){
            if(left<=0||!waiting)break;
            const share=Math.ceil(left/waiting--);
            routes.delete(c);
            if(!c.request||!valid(c))continue;
            if(!c.arc){
                const budget={left:share};
                solve(c,budget);
                left-=share-budget.left;
            }
            if(c.request)routes.add(c);
        }
    }
    function displace(c,delta){
        const previous=c.sample;
        constrain(c,delta);
        if(!c.follow||c.arc)return;
        const joined=N.rejoin(c.path,c.sample,previous);
        if(joined){
            c.index=1;
            if(joined===2)c.optimize=.5;
        }else if(previous.cell.fan!==c.sample.cell.fan&&!c.path.links.some(Boolean)){
            // A large manual step can cross several polygons. Replan from
            // the new floor when no shared edge can reconnect the corridor.
            c.stale=true;
            if(c.autoRepath&&!c.request)queue(c,c.routeGoal);
        }
        const target=c.target;
        distance(c);
        // remainingDistance is immediate, steeringTarget changes next tick.
        c.target=target;c.resteer=true;
    }
    function steer(c,dt){
        if(!c.follow||c.arc)return;
        if(c.resteer){c.resteer=false;distance(c)}
        if(c.optimize==null)return;
        if(c.optimize>epsilon){c.optimize-=dt;return}
        c.optimize=null;
        if(c.index>=c.path.corners.length-1||c.request||c.path.links.some(Boolean))return;
        const cell=c.sample.cell,goal=c.path.corners[c.path.corners.length-1];
        if(N.shorten(c.path,c.sample,goal,filter(c))){
            c.index=1;
            distance(c);
        }
    }
    // Re-evaluate the approach through both spans as the agent turns.
    // Keep simulation changes private to its own path snapshot.
    function approach(c){
        const i=c.index,path=c.path,ahead=path.links[i];
        if(!ahead?.edge)return;
        const goal=path.corners[i+2]||ahead.endPos;
        const {entry,exit}=ahead.edge;
        const endPos=N.portalPoint(exit,c.position,goal);
        const passed=dot(sub(entry.center,c.position),sub(exit.center,entry.center))<0;
        const startPos=passed?N.portalPoint(entry,endPos):N.portalPoint(entry,c.position,endPos);
        if(!c.aim&&c.steeringPoint)c.aim=sub(startPos,c.steeringPoint);
        path.corners[i]=startPos;
        path.corners[i+1]=endPos;
        path.links[i]={...ahead,startPos,endPos,distance:len(sub(startPos,endPos))};
        c.target=copy(startPos);
    }
    function onLink(c){
        if(!c.follow||c.arc||c.stopped)return;
        approach(c);
        const ahead=c.path.links[c.index];
        if(ahead&&ahead.link.active&&N.sq(c.position,ahead.startPos)<(radiusOf(c)*2.25)**2){
            if(!c.autoTraverseOffMeshLink)c.desired=avoid(c,request(c));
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
        const duration=f(span/(2*c.speed)),entry=f(Math.min(span*.15,radiusOf(c)*2.25)/(2*c.speed));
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
        c.braking=c.autoBraking&&vel>epsilon&&margin*speed<=2*radiusOf(c)*vel;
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
            c.motor=c.manual;c.manual=null;
            constrain(c,scale(c.motor,dt));
            c.velocity=scale(sub(c.position,old),1/dt);
        }else{
            // Keep steering separate from motion on the sampled floor. A
            // step in the height mesh must not consume the next frame's
            // acceleration budget or supply upward launch velocity.
            let velocity=c.braking?c.desired:towards(c.motor,c.desired,c.acceleration*dt);
            velocity=rounded(velocity);
            const delta=rounded(scale(velocity,dt));
            if(c.follow){
                const remaining=sub(c.target,old),last=c.index===c.path.corners.length-1;
                if((last||c.path.links[c.index]||c.path.links[c.index-1])&&len(remaining)<=len(delta)+epsilon){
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
        c.velocity=add(c.velocity,scale(normal,rise/dt-dot(c.velocity,normal)));
        // Drop a corner once a direct segment on the same area reaches
        // the next one. Revisiting a corner behind the actor induces loops.
        if(c.follow&&c.sample&&c.index+1<c.path.corners.length&&
           !c.path.links[c.index]&&!c.path.links[c.index-1]&&
           N.sq(c.target,c.position)<=Math.max(radiusOf(c)**2,len(c.velocity)**2*dt*dt)){
            const step=c.path.corners[c.index+1],floor=c.sample.cell;
            const arrival={};
            const hit=N.cast(c.sample,step,{...filter(c),areaMask:floor.mask},c.position,arrival);
            const entry=c.path.links[c.index+1]?.edge?.entry;
            // A wide link can start above the walkable surface. Verify the
            // walk reaches its own entry span, not an overlapping floor.
            if(!hit.hit&&arrival.sample&&(N.sq(hit.position,step)<1e-5||
                entry&&arrival.sample.cell.fan===entry.cell.fan))c.index++;
        }
        if(c.follow)distance(c);
        else c.target=copy(c.position);
        if(c.updatePosition)S.move(c.$node,body(c));
        c.last=copy(position(c));
    }
    function face(c,dt){
        if(!c.updateRotation||c.angularSpeed<=0||c.arc)return;
        // The motor turns toward its next step. A speed-dependent blend
        // eases the final few degrees, subject to the angular speed cap.
        const next=c.braking?c.desired:towards(c.motor,c.desired,c.acceleration*dt);
        const axis=c.updateUpAxis?planeUp(c):up;
        const forward=sub(next,scale(axis,dot(next,axis))),speed=len(forward);
        if(speed<.0001)return;
        const desired=look(forward,axis),rot=S.world(c.$node).q;
        const angle=2*Math.acos(clamp(Math.abs(rot.x*desired.x+rot.y*desired.y+rot.z*desired.z+rot.w*desired.w)));
        const amount=Math.min(1,dt*(1+speed),c.angularSpeed*rad*dt/angle);
        if(angle>epsilon)S.turn(c.$node,slerp(rot,desired,amount,false,true,.99999));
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
    // The obstacle stores local extents. Radius writes both horizontal extents,
    // while the height setter takes a full size and the getter reads half of it.
    function obstacleProperty(c,key,a){
        if(key==='shape'){
            if(a===c.shape)return;
            c.shape=a;
            c.size=v(1,a===0?2:1,1);
        }else if(key==='radius'){
            const diameter=2*Math.max(.00001,a);
            c.size=v(diameter,c.size.y,diameter);
        }else if(key==='height')c.size=v(c.size.x,Math.max(.00001,a),c.size.z);
        else c[key]=copy(a);
        if(c.on&&key!=='velocity'){
            const before=c.visible;
            remember(c);
            if(before||c.visible)api.dirty();
        }
    }
    // Convex silhouette in the horizontal plane of the registered surface.
    // Project all axes, including the vertical one for a tilted obstacle.
    function silhouette(c,center,toLocal,padding){
        const pts=[];
        const point=(x,z)=>pts.push(v(center.x+x,0,center.z+z));
        const axis=p=>rotate(toLocal,rotate(c.q,p));
        const size=M.mul(c.s,c.size);
        let height;
        if(c.shape===0){
            const r=Math.abs(c.size.x)*.5*Math.max(Math.abs(c.s.x),Math.abs(c.s.z));
            const half=axis(v(0,Math.max(0,Math.abs(size.y)*.5-r),0));
            height=Math.abs(half.y)+r;
            for(let i=0;i<16;i++){
                const x=(r+padding)*Math.cos(i*Math.PI/8),z=(r+padding)*Math.sin(i*Math.PI/8);
                point(x-half.x,z-half.z);
                point(x+half.x,z+half.z);
            }
        }else{
            const x=axis(v(size.x*.5)),y=axis(v(0,size.y*.5)),z=axis(v(0,0,size.z*.5));
            height=Math.abs(x.y)+Math.abs(y.y)+Math.abs(z.y);
            for(let i=-1;i<=1;i+=2)for(let j=-1;j<=1;j+=2)for(let k=-1;k<=1;k+=2)
                point(i*x.x+j*y.x+k*z.x,i*x.z+j*y.z+k*z.z);
        }
        pts.sort((a,b)=>a.x-b.x||a.z-b.z);
        function chain(start,end,step){
            const seq=[];
            for(let i=start;i!==end;i+=step){
                const next=pts[i];
                while(seq.length>=2&&N.side(seq[seq.length-2],seq[seq.length-1],next)<=1e-10)seq.pop();
                seq.push(next);
            }
            seq.pop();return seq;
        }
        const hull=chain(0,pts.length,1).concat(chain(pts.length-1,-1,-1));
        if(hull.length<3)return null;
        if(c.shape===0||!padding)return {p:hull,h:height};
        // Offset each side by the agent radius, meeting at the shifted corner.
        const normals=hull.map((a,i)=>{
            const b=hull[(i+1)%hull.length];
            return unit(v(b.z-a.z,0,a.x-b.x));
        });
        const p=hull.map((a,i)=>{
            const left=normals[(i+hull.length-1)%hull.length],right=normals[i];
            return add(a,scale(add(left,right),padding/Math.max(1e-6,1+dot(left,right))));
        });
        return {p,h:height};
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
            const footprint=silhouette(c,center,unrotate,m.settings.agentRadius);
            if(!footprint)continue;
            const {p,h}=footprint;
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
    // A sample represents a possible next velocity, in the agent's
    // floor plane. Reuse the search pattern across agents and frames.
    const rings=[null,[5,2,2],[5,2,3],[7,2,4],[7,3,4]].map(cfg=>{
        if(!cfg)return null;
        const [sectors,levels,passes]=cfg,points=[];
        for(let i=levels;i>0;i--){
            const offset=(levels-i)%2;
            for(let j=0;j<sectors;j++){
                const t=Math.PI*(2*j+offset)/sectors,r=i/levels;
                points.push(Math.cos(t)*r,Math.sin(t)*r);
            }
        }
        return {passes,points};
    });
    function avoid(c,wanted){
        const pattern=rings[c.obstacleAvoidanceType];
        if(!pattern||!c.follow||c.stopped||c.arc)return wanted;
        const up=planeUp(c),vertical=dot(wanted,up);
        const plano=sub(wanted,scale(up,vertical)),speed=len(plano);
        if(speed<=epsilon)return wanted;
        const forward=scale(plano,1/speed),right=M.cross(up,forward);
        const self=radiusOf(c),height=c.height*Math.abs(S.world(c.$node).s.y);
        const horizon=Math.max(c.dt,api.prediction());
        const cx=dot(c.motor,forward),cy=dot(c.motor,right);
        const neighbors=[];
        function append(center,radius,h,velocity,cooperate){
            const delta=sub(center,c.steeringPoint),rise=dot(delta,up);
            if(rise>=height||rise<=-h)return;
            const x=dot(delta,forward),y=dot(delta,right),r=radius+self;
            const d=x*x+y*y;
            if(!(r>0)||d>(r+horizon*(speed+len(velocity)))**2)return;
            const vx=dot(velocity,forward),vy=dot(velocity,right);
            const k=1,bx=cooperate?(cx+vx)*.5:vx,by=cooperate?(cy+vy)*.5:vy;
            const gap=d-r*r;
            if(gap>0){
                if(x<0&&x*(speed-vx)-y*vy<0)return;
                const approach=x*(speed*k-bx)-y*by;
                if(approach<0&&x*(cx-vx)+y*(cy-vy)<=0)return;
            }
            neighbors.push({x,y,gap,k,bx,by});
        }
        for(const b of active){
            if(b===c||!valid(b)||b.arc||b.avoidancePriority>c.avoidancePriority)continue;
            if(b.sample.cell.mesh!==c.sample.cell.mesh&&dot(up,planeUp(b))<=0)continue;
            const mutual=b.avoidancePriority===c.avoidancePriority&&b.follow&&!b.stopped&&!!b.obstacleAvoidanceType;
            append(b.steeringPoint||b.position,radiusOf(b),b.height*Math.abs(S.world(b.$node).s.y),b.motor,mutual);
        }
        for(const b of obstacles)if(!b.visible){
            const w=S.world(b.$node);
            const r=b.shape===0?Math.abs(b.size.x)*.5*Math.max(Math.abs(w.s.x),Math.abs(w.s.z)):
                Math.hypot(b.size.x*w.s.x,b.size.z*w.s.z)*.5;
            append(add(w.p,rotate(w.q,M.mul(w.s,b.center))),r,Math.abs(b.size.y*w.s.y),b.velocity,false);
        }
        function free(){
            if(Math.abs(vertical)>epsilon&&(c.index+1<c.path.corners.length||
                N.wallDistance(c.sample,filter(c),self*2).hit))return plano;
            return wanted;
        }
        // Walk the exposed edges of the same surface through open portals.
        // A turn around a convex corner has an outward edge ahead even
        // though the current corridor and its corners are all walkable.
        const walls=[];
        if(c.aim&&c.steeringCorner&&dot(c.aim,c.aim)<=(speed*horizon*.5)**2){
            // The current steering direction only lasts up to the next
            // turn. A wall beyond the turn is not in this corridor.
            const reach=Math.min(speed*horizon*.5,Math.hypot(dot(c.aim,forward),dot(c.aim,right))+self);
            N.wallDistance(c.steeringSurface,filter(c),reach,(a,b)=>{
                const u=sub(a,c.steeringPoint),w=sub(b,a);
                const ax=dot(u,forward),ay=dot(u,right);
                const dx=dot(w,forward),dy=dot(w,right),k=ax*dy-ay*dx;
                if(k>epsilon)walls.push({ax,ay,dx,dy,k});
            });
        }
        if(!neighbors.length&&!walls.length)return free();
        let bx=speed,by=0,score=Infinity;
        function consider(x,y){
            if(x*x+y*y>speed*speed+.000001)return;
            const direction=Math.sqrt((x-speed)**2+y*y);
            const change=Math.sqrt((x-cx)**2+(y-cy)**2);
            const cost=(2*direction+.75*change)/speed;
            if(cost>=score)return;
            let limit=horizon;
            for(const n of neighbors){
                const a=x*n.k-n.bx,b=y*n.k-n.by;
                const proj=n.x*a+n.y*b,vl=a*a+b*b;
                if(proj<=0&&n.gap>=0)continue;
                if(vl<1e-8){if(n.gap<0)limit=0;continue}
                const disc=proj*proj-vl*n.gap;
                if(disc<=0)continue;
                const crossing=(proj-Math.sqrt(disc))/vl;
                const t=crossing<0?(proj+Math.sqrt(disc))*-.5/vl:crossing;
                if(t<limit)limit=t;
            }
            for(const w of walls){
                const det=x*w.dy-y*w.dx;
                if(det<=epsilon||w.k*2>=limit*det)continue;
                const u=(w.ax*y-w.ay*x)/det;
                if(u>=-epsilon&&u<=1+epsilon)limit=2*w.k/det;
            }
            const danger=limit<0?10+Math.min(10,-limit/horizon):1/(.1+limit/horizon);
            const loss=cost+25*danger;
            if(loss<score){bx=x;by=y;score=loss}
        }
        consider(speed,0);
        if(score>25/1.1+.00001+.75*Math.sqrt((speed-cx)**2+cy*cy)/speed){
            const {points,passes}=pattern;
            let x=.7*speed,y=.04*speed,r=.3*speed;
            for(let k=1;k<passes;k++){
                consider(x,y);
                for(let j=0;j<points.length;j+=2)consider(x+r*points[j],y+r*points[j+1]);
                x=bx;y=by;r*=.5;
            }
        }
        if(by===0&&bx===speed)return free();
        return add(scale(forward,bx),scale(right,by));
    }
    // An ancestor can move or rescale a whole rig between the agent
    // update and LateUpdate. Refresh the sampled foot as soon as the
    // position is read, including reads of a path or its remaining length.
    function syncTransform(c){
        if(!c.updatePosition||c.arc||!c.last||!c.sample?.cell.mesh.valid)return;
        const p=position(c);
        if(displaced(p,c.last))place(c,p,false,true);
    }
    function linksChanged(type){
        for(const c of active)if(c.agentTypeID===type)c.stale=true;
    }
    function setPrice(c,index,value){
        if(c.costs[index]===value)return;
        c.costs[index]=value;
        c.search=null;
        if(c.follow)c.stale=c.filterChanged=true;
    }
    function areaCost(index,value){
        // A global price change reaches agents with a local override too.
        for(const c of active)setPrice(c,index,value);
    }
    function tick(dt){
        if(!active.size&&!obstacles.size)return;
        dt=f(dt);
        for(const o of obstacles)moved(o,dt);
        for(const c of active){
            if(c.revision!==api.revision()&&(!c.arc||!c.arc.link.valid)){
                if(c.arc)leave(c);
                const target=c.request||c.routeGoal||c.destination;
                const invalid=c.follow&&(c.path.areas.some(a=>!(c.areaMask&(1<<a)))||
                    c.path.links.some((x,i)=>i>=c.index-1&&x&&(!x.link.valid||!x.link.active)));
                c.stale=c.filterChanged||c.path.status===1;
                if(!bind(c,c.position)){
                    if(!bind(c,position(c))){reset(c);continue}
                }
                // A missing span requires a new corridor even when
                // automatic retries for partial paths are disabled.
                if(invalid){reset(c,true);queue(c,target)}
                else if(c.autoRepath&&(c.follow||c.path.status===1)&&!c.stopped&&!c.request){
                    c.stale=true;queue(c,target);
                }
            }
            if(!valid(c))continue;
            syncTransform(c);
            steer(c,dt);
            const old=c.position;
            // Steering uses the heading at the start of this interval.
            // Velocity and the Transform report the result one step later.
            c.steeringCorner=c.index+1<c.path.corners.length&&!c.path.links[c.index];
            c.steeringSurface=c.sample;
            c.steeringPoint=old;
            c.aim=c.follow&&!c.arc&&!c.request?sub(c.target,c.position):null;
            if(dt>0)integrate(c,dt);
            // A request entirely within a polygon needs no search budget.
            if(c.request&&!c.pending)solve(c,{left:0});
        }
        if(routes.size)schedule();
        for(const c of active)if(c.sample?.cell.mesh.valid){
            onLink(c);
            if(c.arc&&dt>0)stepLink(c,dt,c.steeringPoint);
        }
        if(dt<=0)return;
        for(const c of active)if(valid(c)&&(!c.arc||c.autoTraverseOffMeshLink)){
            c.desired=avoid(c,request(c));
            face(c,dt);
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
            if(name==='get_radius')return c.size.x*.5;
            if(name==='get_height')return c.size.y*.5;
            if(name.startsWith('get_'))return copy(c[key]);
            if(name.startsWith('set_'))return obstacleProperty(c,key,a);
            fail(name);
        }
        syncTransform(c);
        switch(name){
            case 'get_isOnNavMesh':return +!!valid(c);
            case 'get_navMeshOwner':return valid(c)?c.sample.cell.mesh.owner:null;
            case 'SetDestination':return +queue(c,a);
            case 'set_destination':queue(c,a);return;
            case 'get_destination':return copy(c.follow||c.request||c.arc?c.destination:c.position);
            case 'get_velocity':return copy(c.landing||c.velocity);
            case 'set_velocity':if(N.finite(a))c.manual=copy(a);return;
            case 'get_desiredVelocity':return copy(c.desired);
            case 'get_steeringTarget':return copy(c.follow||c.request||c.arc?c.target:c.position);
            case 'get_remainingDistance':return c.remaining;
            case 'get_pathPending':return +c.pending;
            case 'get_isPathStale':return +c.stale;
            case 'get_hasPath':return +(!c.landing&&c.follow&&c.remaining>.01);
            case 'get_pathStatus':return c.path.status;
            case 'get_pathEndPosition':return copy(c.path.corners[c.path.corners.length-1]||c.position);
            case 'get_path':return c.arc?snapshot(c.path,c.index,c.arc.endPos,c.arc.to):
                snapshot(c.path,Math.max(0,c.index-1),c.position,c.sample?.cell);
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
            case 'ResetPath':finishLink(c);reset(c,true);c.stopped=false;return;
            case 'Warp':return +(c.on&&place(c,a,true));
            case 'Move':
                if(valid(c)&&N.finite(a)){
                    displace(c,a);
                    if(c.updatePosition)S.move(c.$node,body(c));
                    c.last=copy(position(c));
                }
                return;
            case 'CalculatePath':if(!valid(c)){N.clear(b);return 0}return +api.plan(atFeet(c),a,filter(c),b);
            case 'FindClosestEdge':return writeHit(a,valid(c)?api.wall(atFeet(c),filter(c)):N.miss());
            case 'Raycast':return writeHit(b,valid(c)?api.ray(atFeet(c),a,filter(c)):N.miss());
            case 'SamplePathPosition':return sampleAhead(c,a,b,result=>writeHit(d,result));
            case 'SetAreaCost':case 'SetLayerCost':setPrice(c,area(a),price(b));return;
            case 'GetAreaCost':case 'GetLayerCost':return c.costs[area(a)];
        }
        if(name.startsWith('get_'))return copy(c[key]);
        if(!name.startsWith('set_'))fail(name);
        if(key==='radius'||key==='height')c[key]=Math.max(.00001,a);
        else if(['speed','acceleration','stoppingDistance','angularSpeed'].includes(key))c[key]=Math.max(0,a);
        else if(key==='avoidancePriority')c[key]=clamp(a,0,99);
        else c[key]=copy(a);
        if(key==='agentTypeID'||key==='areaMask'){
            c.search=null;c.stale=c.filterChanged=c.follow;
            if(key==='agentTypeID'||!(a&c.sample?.cell.mask)||c.path.areas.some(area=>!(a&(1<<area))))c.revision=-1;
        }
        if(key==='updatePosition'&&a)c.last=copy(position(c));
        if(key==='baseOffset'&&c.updatePosition&&valid(c)){
            S.move(c.$node,body(c));c.last=copy(position(c));
        }
    }
    return {attach,enable,registered,tick,carve,call,linksChanged,areaCost};
}
