// The simulation owns one Box2D world per scene runtime. Geometry queries
// share the exporter's Unity collider IDs with both solvers. Reuse bodies,
// fixtures and warm starts across ticks, including compound child colliders.
function polyWorld2D(M,S,api){
    const B=polyBox2D,{v,v2,rad,deg,euler,clamp}=M;
    const cfg=S.doc.world2D,world=B.b2World.Create(S.gravity2);
    const ground=world.CreateBody(),bodies=new Map();
    function motion(body){
        body.polyTranslation=cfg.maxTranslation??100;
        body.polyRotation=(cfg.maxRotation??360)*rad;
    }
    motion(ground);
    const fields=S.doc.effectors2D?polyEffectors2D(M,S,B):null;
    const joints=polyJoints2D(M,S,B,world,ground);
    const iterations={velocityIterations:cfg.velocityIterations??8,positionIterations:cfg.positionIterations??3};
    const skin=S.doc.skin2D??.01;
    const dynamic=t=>t&&!(t.bodyType??+!!t.kinematic);
    const planar=n=>n.body?.d2?n.body:null;
    const angle=w=>2*Math.atan2(w.q.z,w.q.w);
    const diff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
    let stamp=0,previous=new Map();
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
    if(fields)listener.BeginContact=fields.begin;
    listener.PreSolve=contact=>{
        const fa=contact.GetFixtureA(),fb=contact.GetFixtureB();
        const first=pair(fa),second=pair(fb);
        const a=first.source,b=second.source;
        contact.polyLockA=lock(first,second);
        contact.polyLockB=lock(second,first);
        contact.SetFriction(api.combineMaterial(fa.GetFriction(),fb.GetFriction(),a.frictionCombine??1,b.frictionCombine??1));
        contact.SetRestitution(api.combineMaterial(fa.GetRestitution(),fb.GetRestitution(),a.bounceCombine??4,b.bounceCombine??4));
        if(fields){
            fields.pre(contact,first,second,1);
            fields.pre(contact,second,first,-1);
        }
        const va=fa.GetBody().GetLinearVelocity(),vb=fb.GetBody().GetLinearVelocity();
        incoming.set(contact,v(va.x-vb.x,va.y-vb.y));
    };
    world.SetContactListener(listener);

    function put(record,slot){
        const {body}=record,b=slot.shape,c=b.source;
        const local=p=>body.GetLocalPoint(p,v2());
        const make=(shape,density=1)=>{
            if(record.fixtureCount>=16384)throw Error('Split 2D body with more than 16,384 convex pieces: '+b.n.name);
            slot.fixtures.push(body.CreateFixture({shape,userData:{source:slot},isSensor:!!c.trigger,
                density:density*(c.density??1),friction:c.friction??.4,restitution:c.bounce||0,
                restitutionThreshold:cfg.bounceThreshold??1}));
            record.fixtureCount++;
        };
        function box(center,x,y,a,cap=false){
            if(x<=1e-7||y<=1e-7)return;
            const polygon=new B.b2PolygonShape().SetAsBox(x,y,center,a);
            // Unity's box edge radius is already in physics world units.
            // A capsule side joins its circular caps exactly, without a
            // polygon contact skin on top of the rounded outline.
            polygon.m_radius=cap?0:Math.max(skin,c.edge||0);
            make(polygon);
        }
        function cells(tree){
            if(!tree.parts){cells(tree.left);cells(tree.right);return}
            for(const part of tree.parts){
                const points=part.points.map(local);
                if(points.length===1){
                    if(part.padding>1e-7)make(new B.b2CircleShape(part.padding).Set(points[0]));
                    continue;
                }
                if(points.length===2&&part.kind===1){
                    const [p,q]=points,r=part.padding,dx=q.x-p.x,dy=q.y-p.y;
                    if(r<=1e-7)continue;
                    const h=Math.hypot(dx,dy)*.5;
                    if(h<=1e-7){make(new B.b2CircleShape(r).Set(p));continue}
                    box(v2((p.x+q.x)*.5,(p.y+q.y)*.5),h,r,Math.atan2(dy,dx),true);
                    make(new B.b2CircleShape(r).Set(p),.5);
                    make(new B.b2CircleShape(r).Set(q),.5);
                    continue;
                }
                if(points.length===2){
                    const segment=new B.b2EdgeShape().SetTwoSided(points[0],points[1]);
                    segment.m_radius=Math.max(skin,part.padding);
                    make(segment);continue;
                }
                // Convex runtime edits can exceed the Box2D vertex limit.
                // Split as a fan, keeping the shared side in both polygons.
                for(let start=1;start<points.length-1;start+=B.b2_maxPolygonVertices-2){
                    const p=new B.b2PolygonShape();
                    if(!p.Set([points[0],...points.slice(start,start+B.b2_maxPolygonVertices-1)]))continue;
                    p.m_radius=Math.max(skin,part.padding||0);make(p);
                }
            }
        }
        if(b.tree){cells(b.tree);return}
        const center=local(b.center);
        if(b.round){
            if(b.r<=1e-7)return;
            if(!b.span){make(new B.b2CircleShape(b.r).Set(center));return}
            // Box2D 2.4 has no capsule primitive. The two overlapping caps
            // each contribute half their mass. Events coalesce per collider.
            box(center,b.span,b.r,Math.atan2(b.dir.y,b.dir.x)-body.GetAngle(),true);
            make(new B.b2CircleShape(b.r).Set(local(b.a)),.5);
            make(new B.b2CircleShape(b.r).Set(local(b.b)),.5);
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
        const w=S.world(n),p=w.p,a=angle(w);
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
        if(body.GetType()!==type){body.SetType(type);r.dirty=true}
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
        if(dynamic(b))mass(r,b);
        body.SetBullet(!!b.continuous);
        body.SetSleepingAllowed(b.sleepMode!==0);
        body.SetLinearDamping(b.moveTo?0:b.drag);
        body.SetAngularDamping(b.turnTo!=null?0:b.angularDrag);
        const axisLocked=b.constraints&3;
        body.SetGravityScale(b.moveTo||axisLocked?0:b.gravity);
        const p=body.GetPosition(),u=body.GetLinearVelocity(),q=body.GetAngle();
        r.x=p.x;r.y=p.y;r.angle=q;
        let x=b.velocity.x,y=b.velocity.y,z=b.angular.z;
        if(dynamic(b)){
            if(b.totalForce){x+=b.totalForce.x*dt/b.mass;y+=b.totalForce.y*dt/b.mass}
            if(b.totalTorque&&b.inertia)z+=b.totalTorque*dt/b.inertia;
        }
        b.totalForce=null;b.totalTorque=0;
        if(b.moveTo){x=(b.moveTo.x-p.x)/dt;y=(b.moveTo.y-p.y)/dt}
        if(b.turnTo!=null)z=diff(b.turnTo*rad,q)/dt;
        if(!b.moveTo&&dynamic(b)&&axisLocked){
            x+=S.gravity2.x*b.gravity*dt;
            y+=S.gravity2.y*b.gravity*dt;
        }
        if(b.constraints&1)x=0;
        if(b.constraints&2)y=0;
        if(b.constraints&4)z=0;
        if(x!==u.x||y!==u.y)body.SetLinearVelocity(v2(x,y));
        if(z!==body.GetAngularVelocity())body.SetAngularVelocity(z);
        if(b.sleep!=null||r.fresh&&b.sleepMode===2)body.SetAwake(b.sleep===false);
        b.sleep=null;
    }
    function read(r,b){
        r.fresh=false;
        if(!b||b.bodyType===2)return;
        const body=r.body,n=r.node,p=body.GetPosition(),u=body.GetLinearVelocity();
        const a=body.GetAngle(),x=b.constraints&1?r.x:p.x,y=b.constraints&2?r.y:p.y;
        if(p.x!==x||p.y!==y)body.SetTransformXY(x,y,a);
        const w=S.world(n);
        if(x!==w.p.x||y!==w.p.y)S.move(n,v(x,y,w.p.z));
        if(Math.abs(diff(a,angle(w)))>1e-8)S.turn(n,euler(0,0,a*deg));
        b.velocity=v(b.moveTo||b.constraints&1?0:u.x,b.moveTo||b.constraints&2?0:u.y);
        b.angular=v(0,0,b.turnTo!=null||b.constraints&4?0:body.GetAngularVelocity());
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
            let pairInfo=current.get(key);
            if(!pairInfo){
                const vel=incoming.get(c)||v();
                pairInfo={a,b,normal:v(),point:v(),relative:swapped?neg(vel):vel,contacts:[]};
                current.set(key,pairInfo);
            }
            if(fa.IsSensor()||fb.IsSensor())continue;
            const manifold=c.GetManifold(),ws=new B.b2WorldManifold();
            c.GetWorldManifold(ws);
            const normal=swapped?v(ws.normal.x,ws.normal.y):neg(ws.normal);
            for(let i=0;i<manifold.pointCount&&pairInfo.contacts.length<64;i++){
                const pt=ws.points[i],local=manifold.points[i];
                const point=v2(pt.x,pt.y);
                if(!pairInfo.contacts.length){pairInfo.normal=normal;pairInfo.point=point}
                pairInfo.contacts.push({point,normal:v2(normal.x,normal.y),separation:ws.separations[i],
                    normalImpulse:local.normalImpulse,tangentImpulse:local.tangentImpulse});
            }
        }
        function deliver(p,phase){
            const {a,b,normal,point}=p;
            if(a.n.dead||b.n.dead)return;
            const hits=phase==='Exit'?[]:p.contacts,rel=phase==='Exit'?v():p.relative;
            api.notify(a,b,phase,normal,rel,point,hits);
            const other=hits.map(h=>({...h,normal:v2(-h.normal.x,-h.normal.y)}));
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
        let kinematic=false,sensors=false;
        for(const n of S.physical){
            const b=planar(n);
            if(!b||b.simulated===false||!S.active(n)||!(layers&(1<<n.layer)))continue;
            ensure(n,b);
            if(b.kinematic&&b.bodyType!==2){kinematic=true;if(b.fullKinematic)sensors=true}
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
        joints.prepare(bodies,dt);
        for(const r of stale)world.DestroyBody(r.body);
        iterations.velocityIterations=clamp(settings.velocityIterations|0,1,128);
        iterations.positionIterations=clamp(settings.positionIterations|0,1,128);
        if(fields)fields.prepare();
        world.Step(dt,iterations);
        for(const [n,r] of bodies)read(r,planar(n));
        events(dt);joints.finish(dt);
        return kinematicShapes;
    }
    return {step,joints,fields,pairs:()=>previous.values()};
}
