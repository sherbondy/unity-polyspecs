// The simulation owns one Box2D world per scene runtime. Geometry queries
// share the exporter's Unity collider IDs with both solvers. Reuse bodies,
// fixtures and warm starts across ticks, including compound child colliders.
function polyWorld2D(M,S,api){
    const B=polyBox2D,{v,v2,rad,deg,euler,clamp}=M;
    const cfg=api.simulation,world=B.b2World.Create(S.gravity2);
    const ground=world.CreateBody(),bodies=new Map();
    function motion(body){
        body.polyTranslation=cfg.maxTranslation??100;
        body.polyRotation=(cfg.maxRotation??360)*rad;
    }
    motion(ground);
    const fields=S.doc.effectors2D?polyEffectors2D(M,S,B):null;
    const capsule=polyCapsules2D(B);
    const joints=polyJoints2D(M,S,B,world,ground);
    const iterations={velocityIterations:cfg.velocityIterations??8,positionIterations:cfg.positionIterations??3};
    const dynamic=t=>t&&!(t.bodyType??+!!t.kinematic);
    const planar=n=>n.body?.d2?n.body:null;
    const angle=w=>2*Math.atan2(w.q.z,w.q.w);
    const diff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
    let stamp=0,previous=new Map(),filtersChanged=false;
    function refilter(){filtersChanged=true}
    function syncFilters(){
        if(!filtersChanged)return;
        filtersChanged=false;
        for(const r of bodies.values()){
            for(const slot of r.slots.values())for(const f of slot.fixtures)f.Refilter();
            if(r.body.GetType()!==B.b2BodyType.b2_staticBody)r.body.SetAwake(true);
        }
        // Changing a mask must also discover stationary pairs this tick.
        world.m_newContacts=true;
    }
    function pair(f){return f.GetUserData().source.shape}
    const filter=new B.b2ContactFilter();
    filter.ShouldCollide=(a,b)=>api.allowed(pair(a),pair(b));
    world.SetContactFilter(filter);
    const listener=new B.b2ContactListener();
    const incoming=new WeakMap();
    function lock(a,b){
        if(!((a.source.receive??-1)&(1<<b.n.layer))||!((b.source.send??-1)&(1<<a.n.layer)))return 7;
        return a.owner?.body.constraints&3;
    }
    const va=new B.b2Vec2(),vb=new B.b2Vec2();
    listener.BeginContact=contact=>{
        incoming.delete(contact);
        if(fields)fields.begin(contact);
    };
    listener.PreSolve=contact=>{
        const fa=contact.GetFixtureA(),fb=contact.GetFixtureB();
        const first=pair(fa),second=pair(fb);
        const a=first.source,b=second.source;
        contact.polyLockA=lock(first,second);
        contact.polyLockB=lock(second,first);
        contact.SetRestitutionThreshold(cfg.bounceThreshold);
        contact.SetFriction(api.combineMaterial(fa.GetFriction(),fb.GetFriction(),a.frictionCombine??1,b.frictionCombine??1));
        contact.SetRestitution(api.combineMaterial(fa.GetRestitution(),fb.GetRestitution(),a.bounceCombine??4,b.bounceCombine??4));
        if(fields){
            fields.pre(contact,first,second,1);
            fields.pre(contact,second,first,-1);
        }
        // Save the incoming point velocities and separations before the
        // solver changes the poses. A spinning body has a different speed
        // at each point. Box2D can call this again for a TOI substep.
        let data=incoming.get(contact);
        if(!data){
            data={ws:new B.b2WorldManifold(),velocity:[v2(),v2()],normal:[0,0],tangent:[0,0],keys:[-1,-1]};
            incoming.set(contact,data);
        }
        contact.GetWorldManifold(data.ws);
        // The same contact may run both the ordinary and a continuous
        // solve this tick. Sum impulses by feature, even if clipping has
        // reordered the pair or replaced one of the points.
        const m=contact.GetManifold(),keys=data.keys;
        const prev0=keys[0],prev1=keys[1],n0=data.normal[0],n1=data.normal[1],t0=data.tangent[0],t1=data.tangent[1];
        keys[0]=keys[1]=-1;
        for(let i=0;i<m.pointCount;i++){
            const point=data.ws.points[i],speed=data.velocity[i];
            fa.GetBody().GetLinearVelocityFromWorldPoint(point,va);
            fb.GetBody().GetLinearVelocityFromWorldPoint(point,vb);
            speed.x=vb.x-va.x;speed.y=vb.y-va.y;
            const key=keys[i]=m.points[i].id.key,same=data.stamp===stamp;
            data.normal[i]=same&&key===prev0?n0:same&&key===prev1?n1:0;
            data.tangent[i]=same&&key===prev0?t0:same&&key===prev1?t1:0;
        }
        data.stamp=stamp;
    };
    listener.PostSolve=(contact,impulse)=>{
        const data=incoming.get(contact);
        if(!data)return;
        // Box2D reuses the callback object. TOI impulses in particular
        // are not stored in the persistent manifold used for warm starts.
        for(let i=0;i<impulse.count;i++){
            data.normal[i]+=impulse.normalImpulses[i];
            data.tangent[i]+=impulse.tangentImpulses[i];
        }
    };
    world.SetContactListener(listener);

    // GetShapes has already convex-decomposed the input. Recomputing the
    // hull with a weld tolerance erases shallow arcs and moves contacts.
    // Respect mirrored axes and validate every supporting half-plane before
    // taking the exact path. Fall back to cooking unordered runtime edits.
    function convex(shape,points){
        const n=points.length;
        let sign=0;
        for(let i=0;i<n;i++){
            const a=points[i],b=points[(i+1)%n],x=b.x-a.x,y=b.y-a.y;
            if(x*x+y*y<1e-10)return shape.Set(points);
            for(let j=0;j<n;j++){
                if(j===i||j===(i+1)%n)continue;
                const c=points[j],cross=x*(c.y-a.y)-y*(c.x-a.x);
                if(Math.abs(cross)<1e-10)return shape.Set(points);
                if(sign*cross<0)return shape.Set(points);
                sign=Math.sign(cross);
            }
        }
        if(sign<0)points.reverse();
        return shape.SetHull(points,n);
    }
    function put(record,slot){
        const {body}=record,b=slot.shape,c=b.source;
        const skin=c.skin2D??S.doc.skin2D??.01;
        // Unity serializes shortest round-tripping decimals. Restore the
        // float32 local coordinates before deciding overlap versus TOI.
        const origin=S.world(record.node).p;
        const local=p=>{
            const q=body.GetLocalVector(v2(p.x-origin.x,p.y-origin.y),v2());
            q.x=Math.fround(q.x);q.y=Math.fround(q.y);
            return q;
        };
        const make=(shape,cell=null)=>{
            if(record.fixtureCount>=16384)throw Error('Split 2D body with more than 16,384 convex pieces: '+b.n.name);
            const fixture=body.CreateFixture({shape,userData:{source:slot,cell},isSensor:!!c.trigger,
                density:c.density??1,friction:c.friction??.4,restitution:c.bounce||0,
                restitutionThreshold:cfg.bounceThreshold??1});
            slot.fixtures.push(fixture);
            record.fixtureCount++;
            return fixture.GetShape();
        };
        function box(center,x,y,a){
            if(x<=1e-7||y<=1e-7)return;
            const polygon=new B.b2PolygonShape().SetAsBox(x,y,center,a);
            // Unity's box edge radius is already in physics world units.
            polygon.m_radius=skin+(c.edge||0);
            const shape=make(polygon);
            // Only plain, axis-aligned boxes use the single-precision face
            // comparisons. The Box2D contact pass checks body rotation and
            // body type each tick, including after a runtime type change.
            if(!a)shape.polyBoxBody=body;
        }
        function cells(parts){
            for(const part of parts){
                const points=part.points.map(local);
                if(points.length===1){
                    if(part.padding>1e-7)make(new B.b2CircleShape(part.padding).Set(points[0]));
                    continue;
                }
                if(points.length===2&&part.kind===1){
                    if(part.padding>1e-7)make(capsule(points[0],points[1],part.padding));
                    continue;
                }
                if(points.length===2){
                    const segment=new B.b2EdgeShape().SetTwoSided(points[0],points[1]);
                    segment.m_radius=skin+part.padding;
                    // CreateFixture clones the shape. Leave the two-sided
                    // edge in place and attach neighbours to its stored copy.
                    // A circle can rest on both sides of an edge seam. Solve
                    // both contacts in reverse shape order, like the island's
                    // other decomposed cells, independent of BVH traversal.
                    make(segment,slot.fixtures.length);
                    const stored=slot.fixtures[slot.fixtures.length-1].GetShape();
                    if(part.before){stored.m_vertex0.Copy(local(part.before));stored.polyBefore=true}
                    if(part.after){stored.m_vertex3.Copy(local(part.after));stored.polyAfter=true}
                    continue;
                }
                // Convex runtime edits can exceed the Box2D vertex limit.
                // Split as a fan, keeping the shared side in both polygons.
                for(let start=1;start<points.length-1;start+=B.b2_maxPolygonVertices-2){
                    const p=new B.b2PolygonShape();
                    const hull=[points[0],...points.slice(start,start+B.b2_maxPolygonVertices-1)];
                    if(!convex(p,hull))continue;
                    p.m_radius=skin+(part.padding||0);make(p,slot.fixtures.length);
                }
            }
        }
        if(b.tree){cells(b.parts);return}
        const center=local(b.center);
        if(b.round){
            if(b.r<=1e-7)return;
            if(!b.span){make(new B.b2CircleShape(b.r).Set(center));return}
            make(capsule(local(b.a),local(b.b),b.r));
        }else box(center,b.half.x,b.half.y,Math.atan2(b.axis[0].y,b.axis[0].x)-body.GetAngle());
    }
    function clear(r,slot){
        for(const f of slot.fixtures)r.body.DestroyFixture(f);
        r.fixtureCount-=slot.fixtures.length;r.dirty=true;
        r.slots.delete(slot.shape.source);
    }
    function syncShape(r,b){
        const c=b.source,old=r.slots.get(c);
        if(old&&(old.bounce!==c.bounce||old.friction!==c.friction)){
            for(const fixture of old.fixtures){
                fixture.SetFriction(c.friction??.4);fixture.SetRestitution(c.bounce||0);
            }
            old.bounce=c.bounce;old.friction=c.friction;
            r.body.SetAwake(true);
        }
        if(old&&old.shape===b&&old.layer===b.n.layer&&old.trigger===c.trigger&&old.density===c.density){
            old.stamp=stamp;return;
        }
        const w=S.world(b.n),s=w.s;
        const attached=b.n===r.node;
        const p=attached?v2():r.body.GetLocalPoint(w.p,v2());
        const a=attached?0:angle(w)-r.body.GetAngle();
        const o=c.center,u=c.size;
        if(old&&old.paths===c.paths&&old.pieces===c.pieces&&old.edge===c.edge&&old.cap===c.capsule&&
            old.layer===b.n.layer&&old.trigger===c.trigger&&old.density===c.density&&
            old.sx===s.x&&old.sy===s.y&&old.cx===o.x&&old.cy===o.y&&old.w===u.x&&old.h===u.y&&
            Math.abs(p.x-old.x)<1e-7&&Math.abs(p.y-old.y)<1e-7&&Math.abs(diff(a,old.a))<1e-7){
            old.shape=b;old.stamp=stamp;return;
        }
        if(old)clear(r,old);
        const slot={shape:b,stamp,layer:b.n.layer,x:p.x,y:p.y,a,sx:s.x,sy:s.y,cx:o.x,cy:o.y,w:u.x,h:u.y,
            paths:c.paths,pieces:c.pieces,edge:c.edge,cap:c.capsule,trigger:c.trigger,density:c.density,bounce:c.bounce,friction:c.friction,fixtures:[]};
        r.slots.set(c,slot);
        put(r,slot);
        r.dirty=true;
    }
    function ensure(n,b){
        let r=bodies.get(n);
        if(r?.stamp===stamp)return r;
        const w=S.world(n),p=v2(Math.fround(w.p.x),Math.fround(w.p.y)),a=angle(w);
        const type=b?2-(b.bodyType??+!!b.kinematic):0;
        if(!r){
            const body=world.CreateBody({position:p,angle:a,type,fixedRotation:!!(b?.constraints&4),
                bullet:!!b?.continuous,allowSleep:b?.sleepMode!==0});
            motion(body);
            r={node:n,body,slots:new Map(),fixtureCount:0,fresh:true,dirty:true};
            bodies.set(n,r);
        }
        r.stamp=stamp;
        const body=r.body;
        if(r.pose!==w){
            const q=body.GetPosition(),t=body.GetAngle(),d=diff(a,t);
            if(q.x!==p.x||q.y!==p.y||Math.abs(d)>1e-8){
                body.SetTransformXY(p.x,p.y,t+d);
                if(type!==0)body.SetAwake(true);
            }
            r.pose=w;
        }
        if(body.GetType()!==type){
            body.SetType(type);
            // A type change destroys existing contacts and touches their
            // proxies. Find the new pairs before this frame's collision pass.
            world.m_newContacts=true;r.dirty=true;
        }
        if(b&&body.IsFixedRotation()!==!!(b.constraints&4)){body.SetFixedRotation(!!(b.constraints&4));r.dirty=true}
        return r;
    }
    function mass(r,b){
        const body=r.body;
        if(!r.dirty&&b.mass===r.mass&&b.autoMass===r.autoMass&&b.customInertia===r.inertia&&b.customCom===r.com)return;
        body.ResetMassData();
        const d=body.GetMassData(new B.b2MassData());
        if(b.autoMass)b.mass=Math.max(.0001,d.mass);
        const squared=c=>c.x*c.x+c.y*c.y;
        const computed=d.mass>0?Math.max(0,d.I/d.mass-squared(d.center))*b.mass:0;
        d.mass=Math.max(.0001,b.mass);
        if(b.customCom)d.center.Copy(b.customCom);
        else if(r.fresh&&b.com)d.center.Copy(b.com);
        const inertia=b.customInertia??(r.fresh&&b.inertia>0?b.inertia:computed);
        d.I=inertia>0?inertia+d.mass*squared(d.center):0;
        body.SetMassData(d);
        b.inertia=inertia;b.com=v2(d.center.x,d.center.y);
        r.mass=b.mass;r.autoMass=b.autoMass;r.inertia=b.customInertia;r.com=b.customCom;
        r.dirty=false;
    }
    function prepare(r,b,dt){
        const body=r.body;
        for(const slot of r.slots.values())if(slot.stamp!==stamp)clear(r,slot);
        if(!b||b.bodyType===2)return;
        motion(body);
        if(dynamic(b))mass(r,b);
        body.SetBullet(!!b.continuous);
        body.SetSleepingAllowed(b.sleepMode!==0);
        body.SetLinearDamping(b.moveTo?0:b.drag);
        body.SetAngularDamping(b.turnTo!=null?0:b.angularDrag);
        const axisLocked=body.polyLinearLocks=b.constraints&3;
        body.SetGravityScale(b.moveTo||axisLocked?0:b.gravity);
        const p=body.GetPosition(),u=body.GetLinearVelocity(),q=body.GetAngle();
        r.x=p.x;r.y=p.y;r.angle=q;
        let x=b.velocity.x,y=b.velocity.y,z=b.angular.z;
        if(dynamic(b)){
            const g=axisLocked?b.mass*b.gravity:0;
            const fx=(b.totalForce?.x||0)+g*S.gravity2.x;
            const fy=(b.totalForce?.y||0)+g*S.gravity2.y;
            if(!b.moveTo&&(fx||fy))
                body.ApplyForceToCenter(v2(axisLocked&1?0:fx,axisLocked&2?0:fy),!!b.totalForce);
            if(b.turnTo==null&&b.totalTorque&&!(b.constraints&4))body.ApplyTorque(b.totalTorque,true);
        }
        b.totalForce=null;b.totalTorque=0;
        if(b.moveTo){x=(b.moveTo.x-p.x)/dt;y=(b.moveTo.y-p.y)/dt}
        if(b.turnTo!=null)z=diff(b.turnTo*rad,q)/dt;
        if(b.constraints&1)x=0;
        if(b.constraints&2)y=0;
        if(b.constraints&4)z=0;
        if(x!==u.x||y!==u.y)body.SetLinearVelocity(v2(x,y));
        if(z!==body.GetAngularVelocity())body.SetAngularVelocity(z);
        if(b.sleep!=null||r.fresh&&b.sleepMode===2)body.SetAwake(b.sleep===false);
        b.sleep=null;
    }
    function read(r,b){
        if(r.written===stamp)return;
        r.written=stamp;
        // The solver order can differ from the Transform hierarchy. Apply
        // the parent's result first, even across intermediate grouping nodes.
        for(let p=S.map[r.node.parent];p;p=S.map[p.parent]){
            const ancestor=bodies.get(p);
            if(ancestor){read(ancestor,planar(p));break}
        }
        r.fresh=false;
        if(!b||b.bodyType===2)return;
        const body=r.body,n=r.node,p=body.GetPosition(),u=body.GetLinearVelocity();
        // A joint's position solver may still correct the relative anchor
        // after the velocity stage. Keep that correction on a frozen axis.
        const a=body.GetAngle(),x=p.x,y=p.y;
        const w=S.world(n);
        if(x!==w.p.x||y!==w.p.y)S.move(n,v(x,y,w.p.z));
        if(Math.abs(diff(a,angle(w)))>1e-8)S.turn(n,euler(0,0,a*deg));
        // MovePosition and MoveRotation replace velocity for a single
        // simulation step. Keep the game's velocity for the next step.
        const travel=b.moveTo?b.velocity:u;
        b.velocity=v(b.constraints&1?0:travel.x,b.constraints&2?0:travel.y);
        b.angular=v(0,0,b.constraints&4?0:b.turnTo!=null?b.angular.z:body.GetAngularVelocity());
        b.moveTo=b.turnTo=null;
        b.angle=a*deg;b.asleep=!body.IsAwake();
        r.pose=S.world(n);
    }
    const neg=p=>v(-p.x,-p.y);
    function events(dt){
        const current=new Map();
        for(let c=world.GetContactList();c;c=c.GetNext()){
            if(!c.IsTouching()||!c.IsEnabled())continue;
            const fa=c.GetFixtureA(),fb=c.GetFixtureB(),left=pair(fa),right=pair(fb);
            const swapped=left.n.instance>right.n.instance;
            const a=swapped?right:left,b=swapped?left:right;
            const key=a.n.instance+'_'+a.source.index+'_'+b.n.instance+'_'+b.source.index;
            const data=incoming.get(c);
            let pairInfo=current.get(key);
            if(!pairInfo){
                const vel=data?.velocity[0]||v();
                pairInfo={a,b,normal:v(),point:v(),relative:swapped?neg(vel):v(vel.x,vel.y),contacts:[]};
                current.set(key,pairInfo);
            }
            if(fa.IsSensor()||fb.IsSensor())continue;
            const manifold=c.GetManifold(),ws=new B.b2WorldManifold();
            c.GetWorldManifold(ws);
            const normal=swapped?v(ws.normal.x,ws.normal.y):neg(ws.normal);
            for(let i=0;i<manifold.pointCount&&pairInfo.contacts.length<64;i++){
                const saved=data?.ws||ws,pt=saved.points[i],local=manifold.points[i];
                const point=v2(pt.x,pt.y);
                if(!pairInfo.contacts.length){
                    pairInfo.normal=normal;pairInfo.point=point;
                    if(fields)pairInfo.solvedPoint=v2(ws.points[i].x,ws.points[i].y);
                }
                const speed=data?.velocity[i]||v2();
                pairInfo.contacts.push({point,normal:v2(normal.x,normal.y),separation:saved.separations[i],
                    relativeVelocity:swapped?v2(-speed.x,-speed.y):v2(speed.x,speed.y),
                    friction:c.GetFriction(),bounciness:c.GetRestitution(),
                    normalImpulse:data?.normal[i]??local.normalImpulse,tangentImpulse:data?.tangent[i]??local.tangentImpulse});
            }
        }
        function deliver(p,phase){
            const {a,b,normal,point}=p;
            if(a.n.dead||b.n.dead)return;
            if(phase==='Exit'&&!cfg.callbacksOnDisable&&(!a.source.enabled||!b.source.enabled||
                !S.active(a.n)||!S.active(b.n)||a.owner?.body.simulated===false||b.owner?.body.simulated===false))return;
            const hits=phase==='Exit'?[]:p.contacts,rel=phase==='Exit'?v():p.relative;
            api.notify(a,b,phase,normal,rel,point,hits);
            const other=hits.map(h=>({...h,normal:v2(-h.normal.x,-h.normal.y),
                relativeVelocity:v2(-h.relativeVelocity.x,-h.relativeVelocity.y)}));
            api.notify(b,a,phase,neg(normal),neg(rel),point,other);
        }
        if(fields)fields.finish(current,dt);
        const prior=previous;previous=current;
        for(const [key,p] of current)deliver(p,prior.has(key)?'Stay':'Enter');
        for(const [key,p] of prior)if(!current.has(key))deliver(p,'Exit');
    }
    function step(dt,layers,settings){
        ++stamp;
        world.SetGravity(S.gravity2);
        let kinematic=false,sensors=false,fresh=null;
        for(const n of S.physical){
            if(!api.owns(n,true))continue;
            const b=planar(n);
            if(!b||b.simulated===false||!S.active(n)||!(layers&(1<<n.layer)))continue;
            if(!bodies.has(n))(fresh||(fresh=[])).push(n);
            else ensure(n,b);
            if(b.kinematic&&b.bodyType!==2){kinematic=true;if(b.fullKinematic)sensors=true}
        }
        // Box2D pushes new bodies at the head of the island seed list.
        if(fresh){
            fresh.sort((a,b)=>(b.body.solverOrder||0)-(a.body.solverOrder||0));
            for(const n of fresh)ensure(n,n.body);
        }
        const shapes=api.all(true,layers).filter(b=>!b.owner||(layers&(1<<b.owner.layer)));
        for(const b of shapes){
            const n=b.owner||b.n;
            syncShape(ensure(n,planar(n)),b);
            if(b.source.trigger)sensors=true;
        }
        const kinematicShapes=kinematic&&sensors?shapes.filter(b=>!b.owner||!dynamic(b.owner.body)):null;
        const stale=[];
        for(const [n,r] of bodies){
            if(r.stamp!==stamp){bodies.delete(n);stale.push(r);continue}
            prepare(r,planar(n),dt);
        }
        // Destroy joints before their bodies, since Box2D frees attached
        // constraints automatically and scene components may return later.
        joints.prepare(bodies);
        for(const r of stale)world.DestroyBody(r.body);
        iterations.velocityIterations=clamp(settings.velocityIterations|0,1,128);
        iterations.positionIterations=clamp(settings.positionIterations|0,1,128);
        iterations.correction=settings.baumgarteScale;
        iterations.toiCorrection=settings.baumgarteTOIScale;
        iterations.maxLinear=settings.maxLinearCorrection;
        iterations.maxAngular=settings.maxAngularCorrection*rad;
        iterations.linearSleep=settings.linearSleepTolerance;
        iterations.angularSleep=settings.angularSleepTolerance*rad;
        iterations.sleepTime=settings.timeToSleep;
        syncFilters();
        if(fields)fields.prepare();
        const count=settings.subStepCount;
        // A force acts for the entire simulation call, not just its first
        // substep. A MovePosition target uses that same total duration.
        world.SetAutoClearForces(false);
        try{
            for(let i=0;i<count;i++){
                iterations.reuseContacts=i>0&&!settings.useSubStepContacts;
                world.Step(dt/count,iterations);
            }
        }finally{world.ClearForces()}
        for(const [n,r] of bodies)read(r,planar(n));
        api.remember(true);
        events(dt);joints.finish(dt);
        return kinematicShapes;
    }
    return {refilter,step,joints,fields,pairs:()=>previous.values()};
}
