// The simulation owns one Box2D world per scene runtime. Geometry queries
// share the exporter's Unity collider IDs with both solvers. Reuse bodies,
// fixtures and warm starts across ticks, including compound child colliders.
function polyWorld2D(M,S,api,steps={native:0,script:0}){
    const B=polyBox2D,{v,v2,rad,deg,euler,clamp}=M;
    const cfg=api.simulation,world=B.b2World.Create(S.gravity2);
    const ground=world.CreateBody(),bodies=new Map(),owners=new WeakMap();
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
    let proxySeq=0,stamp=0,previous=new Map(),filtersChanged=false;
    let fast=cfg.nativeStep&&S.adapter.openPlanar?polyPlanar(M,S,api,world,bodies,joints,fields):null;
    // Native contact reports stay valid until the next solve. Delay making
    // JS point/impulse objects in worlds with no event receivers. A contact
    // query, runtime solver switch or newly attached script materializes the
    // complete previous frame before any fixture is changed or discarded.
    let pending=false;
    function pairs(){
        if(pending){previous=fast.collect();pending=false}
        return previous.values();
    }
    function observers(){
        for(const n of S.physical)if(n.scripts.length||n.triggers||n.element)return true;
        return false;
    }
    function disable(reason){
        if(pending)pairs();
        fast.release();
        fast=null;
        S.adapter.log?.('Physics2D | script solver: '+reason);
    }
    function refilter(){
        filtersChanged=true;
        if(fast)fast.refilter();
    }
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
        // A disabled shallow CCD contact still participates in 2D callback
        // lifetime. Preserve the manifold for collision and contact readers.
        data.shallow=false;
        if(cfg.contactThreshold>0&&contact.IsEnabled()){
            // Unity 6.7 projects the depth onto the direction of motion
            // against a static surface. Resting, separating and glancing
            // contacts cannot be classified by penetration depth alone.
            const A=fa.GetBody(),Bdy=fb.GetBody(),fixed=B.b2BodyType.b2_staticBody;
            const moving=A.GetType()===fixed?Bdy:Bdy.GetType()===fixed?A:null;
            if(moving?.IsBullet()){
                const u=moving.GetLinearVelocity(),n=data.ws.normal;
                const length=Math.sqrt(u.x*u.x+u.y*u.y);
                if(length>=1.1920928955078125e-7){
                    const depth=(u.x*n.x+u.y*n.y)*(moving===A?1:-1)*cfg.contactThreshold/length;
                    const count=contact.GetManifold().pointCount,gaps=data.ws.separations;
                    data.shallow=count>0&&depth>0&&gaps[0]>-depth&&(count===1||gaps[1]>-depth);
                    if(data.shallow)contact.SetEnabled(false);
                }
            }
        }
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
        // A collider without a Rigidbody2D stores physics vertices in world space.
        // Moving an implicit body would subtract and re-add the transform in
        // single precision, changing the time of impact at a grazing contact.
        const origin=record.implicit?body.GetPosition():record.origin||S.world(record.node).p;
        const local=p=>{
            const q=body.GetLocalVector(v2(p.x-origin.x,p.y-origin.y),v2());
            q.x=Math.fround(q.x);q.y=Math.fround(q.y);
            return q;
        };
        const make=(shape,cell=null)=>{
            if(record.fixtureCount>=16384)throw Error('Split 2D body with more than 16,384 convex pieces: '+b.n.name);
            const fixture=body.CreateFixture({shape,userData:{source:slot,cell},isSensor:!!c.trigger,
                density:c.trigger?0:c.density??1,friction:c.friction??.4,restitution:c.bounce||0,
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
    function clear(r,slot,removed=false){
        if(fast){r.rebuildPlanar=true;fast.forget(slot,removed)}
        for(const f of slot.fixtures)r.body.DestroyFixture(f);
        r.fixtureCount-=slot.fixtures.length;r.dirty=true;
        if(owners.get(slot.shape.source)===r)owners.delete(slot.shape.source);
        r.slots.delete(slot.shape.source);
    }
    function syncShape(r,b){
        const c=b.source,old=r.slots.get(c);
        if(fast&&old&&(old.send!==c.send||old.receive!==c.receive||
            old.frictionCombine!==c.frictionCombine||old.bounceCombine!==c.bounceCombine)){
            fast.refilter();
            old.send=c.send;old.receive=c.receive;
            old.frictionCombine=c.frictionCombine;old.bounceCombine=c.bounceCombine;
        }
        if(old&&(old.bounce!==c.bounce||old.friction!==c.friction)){
            if(fast)fast.refilter();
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
        // Keep a fixed child offset stable in scene precision. Reading back
        // rounded physics transforms would move a child as its parent travels,
        // destroying the fixtures and throwing away warm-start impulses.
        let x=0,y=0,a=0;
        if(r.implicit){
            x=w.p.x;y=w.p.y;a=angle(w);
        }else if(b.n!==r.node){
            const root=S.world(r.node),theta=angle(root);
            const dx=w.p.x-root.p.x,dy=w.p.y-root.p.y;
            const cs=Math.cos(theta),sn=Math.sin(theta);
            x=dx*cs+dy*sn;y=dy*cs-dx*sn;a=angle(w)-theta;
        }
        const o=c.center,u=c.size;
        if(old&&old.paths===c.paths&&old.pieces===c.pieces&&old.edge===c.edge&&old.cap===c.capsule&&old.ball===c.sphere&&
            old.layer===b.n.layer&&old.trigger===c.trigger&&old.density===c.density&&
            old.sx===s.x&&old.sy===s.y&&old.cx===o.x&&old.cy===o.y&&old.w===u.x&&old.h===u.y&&
            Math.abs(x-old.x)<1e-7&&Math.abs(y-old.y)<1e-7&&Math.abs(diff(a,old.a))<1e-7){
            old.shape=b;old.stamp=stamp;return;
        }
        if(old)clear(r,old);
        const slot={shape:b,stamp,layer:b.n.layer,x,y,a,sx:s.x,sy:s.y,cx:o.x,cy:o.y,w:u.x,h:u.y,
            paths:c.paths,pieces:c.pieces,edge:c.edge,cap:c.capsule,ball:c.sphere,trigger:c.trigger,density:c.density,bounce:c.bounce,friction:c.friction,fixtures:[]};
        if(fast){
            slot.send=c.send;slot.receive=c.receive;
            slot.frictionCombine=c.frictionCombine;slot.bounceCombine=c.bounceCombine;
        }
        owners.set(c,r);
        r.slots.set(c,slot);
        if(fast)r.rebuildPlanar=true;
        if(!r.fixtureCount)r.proxySeq=++proxySeq;
        put(r,slot);
        r.dirty=true;
    }
    function ensure(n,b){
        let r=bodies.get(n);
        if(r?.stamp===stamp)return r;
        const w=S.world(n),implicit=!b,type=b?2-(b.bodyType??+!!b.kinematic):0;
        if(r&&r.implicit===implicit&&r.pose===w&&r.body.GetType()===type&&(!b||r.body.IsFixedRotation()===!!(b.constraints&4))){
            r.stamp=stamp;
            return r;
        }
        const p=b?v2(Math.fround(w.p.x),Math.fround(w.p.y)):v2(),a=b?angle(w):0;
        if(!r){
            // Native worlds own their dynamic tree. Script fixtures still
            // supply authoring data and masses, and create proxies on fallback.
            const body=world.CreateBody({position:p,angle:a,type,enabled:!fast,fixedRotation:!!(b?.constraints&4),
                bullet:!!b?.continuous,allowSleep:b?.sleepMode!==0});
            motion(body);
            r={node:n,body,implicit,slots:new Map(),fixtureCount:0,fresh:true,dirty:true};
            bodies.set(n,r);
        }
        r.stamp=stamp;
        const body=r.body;
        if(r.implicit!==implicit){
            for(const slot of r.slots.values())clear(r,slot);
            r.pose=null;r.implicit=implicit;r.fresh=true;
        }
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
        if(!r.dirty&&!b.massDirty&&b.mass===r.mass&&b.autoMass===r.autoMass&&b.customInertia===r.inertia&&b.customCom===r.com)return;
        // Switching off automatic mass retains the current distribution
        // until the next geometry edit. Rebuilt shapes in manual mode
        // contribute equal density, without losing their authored values.
        if(b.autoMass)b.uniformDensity=false;
        else if(b.massDirty||r.dirty&&r.fresh===false)b.uniformDensity=true;
        for(let f=body.GetFixtureList();f;f=f.GetNext()){
            const shape=pair(f).source;
            f.SetDensity(shape.trigger?0:b.uniformDensity?1:shape.density??1);
        }
        body.ResetMassData();
        const d=body.GetMassData(new B.b2MassData());
        if(b.autoMass)b.mass=Math.max(.0001,d.mass);
        const squared=c=>c.x*c.x+c.y*c.y;
        const computed=d.mass>0?Math.max(0,d.I/d.mass-squared(d.center))*b.mass:0;
        d.mass=Math.max(.0001,b.mass);
        if(b.customCom)d.center.Copy(b.customCom);
        else if(r.fresh&&!b.massDirty&&b.com)d.center.Copy(b.com);
        const inertia=b.customInertia??(r.fresh&&!b.massDirty&&b.inertia>0?b.inertia:computed);
        d.I=inertia>0?inertia+d.mass*squared(d.center):0;
        body.SetMassData(d);
        b.massDirty=false;b.inertia=inertia;b.com=v2(d.center.x,d.center.y);
        r.mass=b.mass;r.autoMass=b.autoMass;r.inertia=b.customInertia;r.com=b.customCom;
        r.dirty=false;
    }
    // Callers can read mass, center and inertia immediately after an
    // edit, including inside contact callbacks. Cook the same fixtures
    // off-world to keep active contacts, proxy order and velocities intact.
    let massWorld;
    function refreshMass(node){
        const b=node.body;
        if(!b?.d2||!dynamic(b))return;
        const w=S.physics.pose(node,true);
        if(!massWorld)massWorld=B.b2World.Create(v2());
        const body=massWorld.CreateBody({type:2,angle:angle(w),enabled:false,fixedRotation:!!(b.constraints&4)});
        const r={body,node,origin:w.p,dirty:true,fixtureCount:0};
        try{
            for(const item of S.physics.attached2D(node)){
                const shape=S.physics.shape(item.$node,item.shape);
                if(!shape.empty)put(r,{shape,fixtures:[]});
            }
            mass(r,b);
        }finally{massWorld.DestroyBody(body)}
    }
    function prepare(r,b,dt){
        const body=r.body;
        for(const slot of r.slots.values())if(slot.stamp!==stamp)clear(r,slot);
        // A source decomposed into convex pieces can share the same
        // Rigidbody2D with other sources. Recompute after runtime edits.
        body.polyCompound=r.slots.size>1&&r.fixtureCount>r.slots.size;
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
        let parentMoved=false;
        for(let p=S.map[r.node.parent];p;p=S.map[p.parent]){
            const ancestor=bodies.get(p);
            if(ancestor){read(ancestor,planar(p));parentMoved=true;break}
        }
        r.fresh=false;
        if(!b||b.bodyType===2)return;
        const body=r.body,n=r.node,p=body.GetPosition(),u=body.GetLinearVelocity();
        // A joint's position solver may still correct the relative anchor
        // after the velocity stage. Keep that correction on a frozen axis.
        const a=body.GetAngle(),x=p.x,y=p.y;
        // Sync captured this pose immediately before simulation. Only
        // an earlier parent write can alter it before this publication.
        const w=parentMoved?S.world(n):r.pose;
        if(x!==w.p.x||y!==w.p.y)S.move(n,v(x,y,w.p.z));
        if(a!==r.angle||parentMoved){
            const h=a*deg*rad*.5,s=Math.sin(h),c=Math.cos(h),z=w.q.z,t=w.q.w;
            // sin(half-angle error) from the two projected orientations.
            // Preserve the zero projection convention of atan2(0,0).
            const d=s*t-c*z,length=z*z+t*t;
            if(length?d*d>2.5e-17*length:Math.abs(diff(a,angle(w)))>1e-8)
                S.turn(n,M.q(0,0,s,c));
        }
        // MovePosition and MoveRotation replace velocity for a single
        // simulation step. Keep the game's velocity for the next step.
        const travel=b.moveTo?b.velocity:u;
        b.velocity=v(b.constraints&1?0:travel.x,b.constraints&2?0:travel.y);
        b.angular=v(0,0,b.constraints&4?0:b.turnTo!=null?b.angular.z:body.GetAngularVelocity());
        b.moveTo=b.turnTo=null;
        b.angle=Math.fround(a*deg);b.asleep=!body.IsAwake();
        if(n.character)r.pose=S.world(n);
    }
    const neg=p=>v(-p.x,-p.y);
    function append(current,c,fa,fb){
        const enabled=c.IsEnabled();
        const left=pair(fa),right=pair(fb);
        const swapped=left.n.instance>right.n.instance;
        const a=swapped?right:left,b=swapped?left:right;
        const key=a.n.instance+'_'+a.source.index+'_'+b.n.instance+'_'+b.source.index;
        const data=incoming.get(c);
        let pairInfo=current.get(key);
        if(!pairInfo){
            const vel=data?.velocity[0]||v();
            pairInfo={a,b,enabled,sensor:false,normal:v(),point:v(),relative:swapped?neg(vel):v(vel.x,vel.y),contacts:[]};
            current.set(key,pairInfo);
        }
        if(enabled)pairInfo.enabled=true;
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
            pairInfo.contacts.push({point,enabled:+enabled,normal:v2(normal.x,normal.y),separation:saved.separations[i],
                relativeVelocity:swapped?v2(-speed.x,-speed.y):v2(speed.x,speed.y),
                friction:c.GetFriction(),bounciness:c.GetRestitution(),
                normalImpulse:enabled?(data?.normal[i]??local.normalImpulse):0,tangentImpulse:enabled?(data?.tangent[i]??local.tangentImpulse):0});
        }
    }
    // Box2D leaves pairs without a dynamic body out of its contact graph.
    // Test real fixtures at the same poses as the solver. A visual bounds
    // check misses skin contacts, rotated edges and the final trigger pose.
    // The native solver mirrors its body transforms on these same fixtures.
    const scratch=new B.b2AABB();
    let factory=null;
    function region(slot){
        const fixtures=slot.fixtures,xf=fixtures[0].GetBody().GetTransform();
        const {p,q}=xf;
        let box=slot.region;
        if(box&&box.x===p.x&&box.y===p.y&&box.c===q.c&&box.s===q.s)return box;
        if(!box)slot.region=box={slot,source:slot.shape.source,owner:slot.shape.owner,min:v(),max:v()};
        box.x=p.x;box.y=p.y;box.c=q.c;box.s=q.s;
        const lo=box.min,hi=box.max;
        lo.x=lo.y=Infinity;hi.x=hi.y=-Infinity;
        // Passive contacts bypass Box2D's dynamic tree. Index the actual
        // cooked fixtures (including skin and decomposed fan pieces) so a
        // player touching one tile does not construct every possible pair.
        // Slot replacement invalidates the index on a geometry edit, and
        // region() rebuilds it when the owning body's transform changes.
        const entries=api.polygons&&fixtures.length>12?[]:null;
        for(const f of fixtures){
            f.GetShape().ComputeAABB(scratch,xf,0);
            if(entries){
                const a=scratch.lowerBound,b=scratch.upperBound;
                entries.push({fixture:f,ordinal:entries.length,min:v2(a.x,a.y),max:v2(b.x,b.y),
                    center:v2((a.x+b.x)*.5,(a.y+b.y)*.5)});
            }
            lo.x=Math.min(lo.x,scratch.lowerBound.x);lo.y=Math.min(lo.y,scratch.lowerBound.y);
            hi.x=Math.max(hi.x,scratch.upperBound.x);hi.y=Math.max(hi.y,scratch.upperBound.y);
        }
        if(entries)box.index=api.polygons.bounds(entries);
        // TestOverlap accepts two touching support points within 10 epsilon.
        lo.x-=1.2e-6;lo.y-=1.2e-6;hi.x+=1.2e-6;hi.y+=1.2e-6;
        return box;
    }
    function nearby(box,target){
        if(!box.index)return box.slot.fixtures;
        const hits=[];
        api.polygons.each(box.index,t=>api.polygons.overlap(t,target,1.2e-6),t=>hits.push(t));
        // Traversal order is spatial. Contact and callback order must stay
        // in fixture order even after rotation or a tile replacement.
        hits.sort((a,b)=>a.ordinal-b.ordinal);
        return hits.map(x=>x.fixture);
    }
    function passive(shapes,solids,sensors){
        const boxes=[];
        for(const b of shapes){
            const slot=owners.get(b.source)?.slots.get(b.source);
            if(slot?.fixtures.length)boxes.push(region(slot));
        }
        api.candidates(boxes,(firstBox,secondBox)=>{
            const left=firstBox.slot,right=secondBox.slot;
            const a=left.shape,b=right.shape,sensor=a.source.trigger||b.source.trigger;
            if(!sensor&&(!solids||!a.owner?.body.fullKinematic&&!b.owner?.body.fullKinematic))return;
            if(!api.allowed(a,b))return;
            const firsts=nearby(firstBox,secondBox);
            if(!firsts.length)return;
            const seconds=nearby(secondBox,firstBox);
            for(const fa of firsts)for(const fb of seconds){
                const xa=fa.GetBody().GetTransform(),xb=fb.GetBody().GetTransform();
                if(sensor){
                    if(!B.b2TestOverlap(fa.GetShape(),0,fb.GetShape(),0,xa,xb))continue;
                    addSensor(sensors,a,b);
                    return;
                }
                if(!factory)factory=new B.b2ContactFactory();
                const c=factory.Create(fa,0,fb,0);
                if(!c)continue;
                // No island, mass change or response. Use the same contact
                // material, incoming velocity and manifold representation.
                const A=c.GetFixtureA(),D=c.GetFixtureB(),m=c.GetManifold();
                const x=A.GetBody().GetTransform(),y=D.GetBody().GetTransform();
                const first=A.GetShape(),second=D.GetShape(),custom=first.polyContact||second.polyContact;
                if(custom)custom(m,first,x,second,y);
                else c.Evaluate(m,x,y);
                if(m.pointCount){
                    listener.BeginContact(c);
                    listener.PreSolve(c);
                    if(c.IsEnabled()||incoming.get(c)?.shallow)append(solids,c,A,D);
                }
                factory.Destroy(c);
            }
        });
    }
    function addSensor(target,a,b){
        if(a.n.instance>b.n.instance){const swap=a;a=b;b=swap}
        const key=a.n.instance+'_'+a.source.index+'_'+b.n.instance+'_'+b.source.index;
        if(!target.has(key))target.set(key,{a,b,enabled:true,sensor:true,normal:v(),point:v(),relative:v(),contacts:[]});
    }
    function events(current,started){
        for(let c=world.GetContactList();c;c=c.GetNext()){
            if(!c.IsEnabled()&&!incoming.get(c)?.shallow)continue;
            const fa=c.GetFixtureA(),fb=c.GetFixtureB();
            if(fa.IsSensor()||fb.IsSensor()){
                const end=B.b2TestOverlap(fa.GetShape(),c.GetChildIndexA(),fb.GetShape(),c.GetChildIndexB(),
                    fa.GetBody().GetTransform(),fb.GetBody().GetTransform());
                if(end)addSensor(current,pair(fa),pair(fb));
                else if(c.IsTouching())addSensor(started,pair(fa),pair(fb));
            }else if(c.IsTouching())append(current,c,fa,fb);
        }
    }
    function unobserved(c){
        const n=c.n,parent=c.owner;
        return !n.scripts.length&&!n.triggers&&!n.element&&(!parent||parent===n||
            !parent.scripts.length&&!parent.triggers&&!parent.element);
    }
    function deliver(p,phase){
        const {a,b,normal,point}=p;
        if(a.n.dead||b.n.dead||unobserved(a)&&unobserved(b))return;
        const hits=phase==='Exit'?[]:p.contacts,rel=phase==='Exit'?v():p.relative;
        const sensor=p.sensor;
        const other=hits.map(h=>({...h,normal:v2(-h.normal.x,-h.normal.y),
            relativeVelocity:v2(-h.relativeVelocity.x,-h.relativeVelocity.y)}));
        // Keep the pair identity independent of which receiver runs first.
        api.notify(b,a,phase,neg(normal),neg(rel),point,other,p.enabled,sensor);
        api.notify(a,b,phase,normal,rel,point,hits,p.enabled,sensor);
    }
    // Unity updates contact queries immediately on disable. A change from
    // inside Enter/Stay must finish notifying both receivers before Exit
    // can reuse their Collision2D. Exit handlers can retire more pairs.
    let delivering=false;
    const exits=[];
    function flush(){
        if(delivering||!exits.length)return;
        delivering=true;
        try{for(let i=0;i<exits.length;i++)deliver(exits[i],'Exit')}
        finally{exits.length=0;delivering=false}
    }
    function detach(shape,owner,notify){
        if(pending)pairs();
        // Drop the old proxy in component removal order, even if a pool
        // re-enables it before the next tick. Notifications run after Step
        // and hold snapshots, so the solver is unlocked here.
        const r=shape?owners.get(shape):bodies.get(owner);
        if(r){
            if(shape)clear(r,r.slots.get(shape),true);
            else for(const slot of r.slots.values())clear(r,slot,true);
        }
        for(const [key,p] of previous){
            if(shape?p.a.source!==shape&&p.b.source!==shape:p.a.owner!==owner&&p.b.owner!==owner)continue;
            previous.delete(key);
            if(notify)exits.push(p);
        }
        flush();
    }
    function dispatch(current,dt,started){
        if(fields)fields.finish(current,dt);
        const prior=previous;previous=current;
        for(const [key,p] of prior)if(!current.has(key))exits.push(p);
        delivering=true;
        try{
            // A new trigger can start in overlap and leave on its first
            // step. Publish both transitions without retaining a stale pair.
            if(started)for(const [key,p] of started)if(!prior.has(key)&&!current.has(key)){
                deliver(p,'Enter');exits.push(p);
            }
            for(const [key,p] of current)deliver(p,prior.has(key)?'Stay':'Enter');
        }
        finally{delivering=false;flush()}
    }
    // A fixture is expressed in body space. Its world bounds change on
    // every solver step but the fixture itself moves with the actor. Reuse
    // just the identity needed by the solver for ordinary rigid shapes.
    // Queries, effectors, kinematic pairs, child/edited shapes and changes
    // in scale always resolve the current geometry from the physics pose.
    function retained(n,c){
        if(!dynamic(n.body)||!n.body.d2||c.tileChanges||c.paths||c.bodyPaths)return;
        const r=bodies.get(n),old=r?.slots.get(c);
        if(!old||r.stamp!==stamp||old.shape.n!==n||old.shape.owner!==n||
            old.layer!==n.layer||old.trigger!==c.trigger||old.density!==c.density||
            old.edge!==c.edge||old.cap!==c.capsule||old.ball!==c.sphere)return;
        const s=r.pose.s;
        if(old.sx===s.x&&old.sy===s.y&&old.cx===c.center.x&&old.cy===c.center.y&&
            old.w===c.size.x&&old.h===c.size.y)return old.shape;
    }
    function step(dt,layers,settings){
        const deferred=!!fast&&!fields&&!observers();
        if(pending&&!deferred)pairs();
        if(deferred)pending=false;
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
        const shapes=api.all(true,layers,fields?null:retained).filter(b=>!b.owner||(layers&(1<<b.owner.layer)));
        // The player loads scene roots by serialized Transform order.
        // Keep sibling order and leave runtime-created shapes in place.
        if((stamp===1||fresh)&&S.doc.world2D?.playerOrder){
            const slots=[],loaded=[];
            for(let i=0;i<shapes.length;i++)if(shapes[i].owner&&shapes[i].source.loadOrder){
                slots.push(i);
                loaded.push(shapes[i]);
            }
            loaded.sort((a,b)=>a.source.loadOrder-b.source.loadOrder);
            for(let i=0;i<slots.length;i++)shapes[slots[i]]=loaded[i];
        }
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
        for(const r of stale){
            for(const slot of r.slots.values()){
                if(owners.get(slot.shape.source)===r)owners.delete(slot.shape.source);
                if(fast)fast.forget(slot);
            }
            world.DestroyBody(r.body);
        }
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
        const solids=kinematicShapes?new Map():null;
        const started=sensors?new Map():null;
        if(kinematicShapes)passive(kinematicShapes,solids,started);
        const count=settings.subStepCount;
        // A force acts for the entire simulation call, not just its first
        // substep. A MovePosition target uses that same total duration.
        world.SetAutoClearForces(false);
        try{
            if(fast){
                const reason=fast.solve(dt,settings,iterations,sensors);
                if(reason)disable(reason);
            }
            if(!fast)for(let i=0;i<count;i++){
                iterations.reuseContacts=i>0&&!settings.useSubStepContacts;
                world.Step(dt/count,iterations);
            }
            if(fast)steps.native++;else steps.script++;
        }finally{world.ClearForces()}
        for(const [n,r] of bodies)read(r,planar(n));
        api.remember(true,bodies);
        if(fast&&deferred&&!kinematicShapes){
            pending=true;
            if(previous.size)previous=new Map();
        }else{
            const current=fast?fast.collect(started):new Map();
            if(!fast)events(current,started);
            if(kinematicShapes){
                for(const [key,p] of solids)current.set(key,p);
                passive(kinematicShapes,null,current);
            }
            dispatch(current,dt,started);
        }
        joints.finish(dt);
    }
    return {refilter,step,joints,fields,pairs,detach,steps,refreshMass};
}
