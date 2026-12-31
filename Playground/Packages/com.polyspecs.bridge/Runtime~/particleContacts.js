// Particle collision queries share the scene's swept shapes. Emitter
// positions may be local or world. Normals, radii, hit records and skin
// offsets are evaluated in world units throughout the contact step.
function polyParticleContacts(M,S,value){
    const {v,copy,add,sub,scale,dot,len,mul,div,rotate,inv,clamp,unit}=M;
    function hydrate(n,remap){
        const c=n.fx.cfg.contacts;
        if(c?.planes&&remap)c.planes=c.planes.map(id=>remap[id]||id);
    }
    // The global ray budget is shared across emitters. The planes are
    // local to one emitter and independent of its reusable particle slots.
    // Keep references to scene colliders out of playback and prefab copies.
    const caches=new WeakMap(),manual=new WeakSet(),quotas=new WeakMap();
    // Each emitter remembers world planes until its grid changes. A
    // removed shape must not keep an old GameObject alive in this cache.
    const identities=new WeakMap();
    let nextIdentity=0;
    function identity(collider){
        let key=identities.get(collider);
        if(!key)identities.set(collider,key=++nextIdentity);
        return key;
    }
    function reset(f,keepPlanes=false){if(!keepPlanes)caches.delete(f);quotas.delete(f)}
    function frame(active,pauses){
        // Share queries among emitters that can spend them on this tick.
        // Low quality searches every fifth tick. Both qualities may still
        // use existing planes between searches and on explicit Simulate.
        let sum=0;
        const work=[];
        for(const f of active){
            const c=f.cfg.contacts;
            if(!c?.enabled||!c.world||!c.quality||f.paused||!f.enabled||f.n.dead||
               (f.culled&&pauses(f.cfg))||!((f.cfg.unscaled?S.time.unscaledDeltaTime:S.time.deltaTime)*f.cfg.speedScale>0))continue;
            let share=quotas.get(f);
            if(!share){share={phase:0};quotas.set(f,share)}
            if(share.frame===S.time.frameCount)continue;
            share.frame=S.time.frameCount;
            share.left=0;
            share.phase=(share.phase+1)%5;
            if(c.quality===2&&share.phase)continue;
            share.items=Math.max(f.items.length,1);
            sum+=share.items;
            work.push(share);
        }
        if(!sum)return;
        const budget=S.doc.host?.quality&&S.host?
            S.host.quality('QualitySettings','get_particleRaycastBudget',null,[]):S.doc.particleRaycastBudget;
        let remaining=Math.max(0,budget??4096);
        for(const share of work){
            const rays=Math.ceil(remaining*share.items/sum);
            remaining-=rays;
            sum-=share.items;
            // The player works in four-particle packets. Advance even
            // when all rays miss so later live slots get a turn.
            const size=4*Math.ceil(share.items/4);
            share.left=Math.min(size,4*Math.ceil(rays/4));
            if(!share.used||share.used.length<size)share.used=new Uint8Array(size);
            else share.used.fill(0,0,size);
            share.start=(share.cursor||0)%size;
            share.cursor=(share.start+share.left)%size;
            share.size=size;
        }
    }
    function prepareCache(f,c,colliders){
        if(!c.world||!c.quality){reset(f);return null}
        const span=Math.max(.0001,c.voxelSize??.5);
        let state=caches.get(f);
        if(!state||state.span!==span||state.mode!==c.mode){
            state={span,mode:c.mode,cells:new Map()};
            caches.set(f,state);
        }
        const share=quotas.get(f);
        const quota=!manual.has(f)&&share?.frame===S.time.frameCount?share:null;
        return {cells:state.cells,span,quota,shapes:new Map(
            colliders.filter(b=>!b.owner&&!b.source.trigger).map(b=>[identity(b.source.component),b]))};
    }
    function approximate(space,start,direction,distance,radius,index){
        const {cells,span,quota,shapes}=space.cache;
        const keyAt=p=>Math.floor(p.x/span)+','+Math.floor(p.y/span)+','+
            (space.c.mode===1?0:Math.floor(p.z/span));
        const key=keyAt(start);
        const plane=cells.get(key);
        if(plane)return against(plane);
        if(!quota||!quota.left||(index+quota.size-quota.start)%quota.size>=quota.left||quota.used[index])return null;
        quota.used[index]=1;
        // A search can cache a surface several cells ahead, even when
        // there is no contact on the current step.
        const hit=first(space,start,direction,Math.max(distance,4*span-radius),radius);
        if(hit&&!hit.owner&&hit.collider&&shapes.has(identity(hit.collider))){
            const {normal,collider}=hit;
            const offset=dot(start,normal)+hit.distance*dot(direction,normal)+hit.push-radius;
            // Keep the most recent contacts on long moving emitters.
            if(cells.size>=4096)cells.delete(cells.keys().next().value);
            const found={id:identity(collider),normal,offset};
            cells.set(keyAt(add(start,scale(direction,hit.distance))),found);
            return against(found);
        }
        return hit&&hit.distance<=distance?hit:null;
        function against(plane){
            const normal=plane.normal;
            const closing=-dot(normal,direction);
            const gap=dot(normal,start)-plane.offset-radius;
            if(closing<=1e-7||gap>closing*distance+1e-7||gap< -radius*2)return null;
            const b=shapes.get(plane.id);
            return {n:b?.n,collider:b?.source.component,normal,
                distance:Math.max(0,gap/closing),push:Math.max(0,-gap)};
        }
    }
    function begin(f,explicit=false){
        if(explicit)manual.add(f);
        else manual.delete(f);
        f.events?.clear();
        f.pending=false;
    }
    function prepare(f,w){
        const c=f.cfg.contacts;
        if(!c?.enabled){reset(f);return null}
        if(!f.items.length)return null;
        let colliders,index;
        if(c.world){
            const two=c.mode===1;
            const domain=S.physics.domain(f.n,two);
            if(two)colliders=S.physics.all(true,c.mask,domain);
            else {index=S.physics.indexed(c.mask,domain);colliders=index.list}
            const budget=c.maxCollisionShapes??256;
            if(two||colliders.length>budget){
                const permitted=colliders.filter(b=>((c.mask??-1)&(1<<b.n.layer))&&!b.source.trigger&&(c.dynamic||!b.owner));
                if(!two&&permitted.length>budget){
                    const terrain=permitted.filter(b=>b.n.terrain);
                    colliders=terrain.concat(permitted.filter(b=>!b.n.terrain)).slice(0,budget);
                    index=null;
                }else colliders=permitted.slice(0,budget);
            }
        }else{
            colliders=[];
            for(const id of c.planes||[]){
                const plane=S.map[id];
                if(!plane||!S.active(plane))continue;
                const t=S.world(plane);
                colliders.push({n:plane,point:t.p,up:rotate(t.q,v(0,1))});
            }
        }
        if(!colliders.length&&!(c.world&&c.quality&&caches.has(f))){reset(f);return null}
        const s=f.cfg.scale==='Shape'?v(1,1,1):f.cfg.scale==='Local'?f.n.s:w.s;
        return {c,colliders,index,w,iq:inv(w.q),s,cache:prepareCache(f,c,colliders)};
    }
    function first(space,start,direction,distance,radius){
        const {c,colliders}=space;
        let best=null;
        if(c.world&&c.mode===1)return S.queries2D.particleCast(colliders,start,radius,direction,distance);
        const sweep=c.world?S.physics.sweeps:null;
        // The player sweeps a smaller sphere and advances its leading
        // point by the omitted radius along the velocity. A normal hit
        // still touches at full radius. Oblique travel reaches farther.
        const inset=sweep?radius*.151:0;
        const ball=sweep?sweep.capsule(start,start,radius-inset):null;
        // A read phase can expose a shared index for all layers. Test
        // masks here as well, after the conservative swept-sphere query.
        const candidates=sweep&&space.index?S.physics.subset(space.index,start,direction,distance+inset,ball.h):colliders;
        for(const b of candidates){
            if(sweep){
                if(!((c.mask??-1)&(1<<b.n.layer))||b.source.trigger||(!c.dynamic&&b.owner))continue;
                let hit=sweep.single(ball,b,direction,distance+inset);
                if(!hit)continue;
                const overlap=!!hit.initial;
                if(overlap){
                    // Unity resolves an initial overlap using the separating
                    // vector, including a tangential or departing particle.
                    // A backwards sweep cannot recover a deep penetration.
                    const separation=S.physics.penetration({...ball,source:{sphere:true}},b);
                    if(!separation||!Number.isFinite(separation.penetration))continue;
                    const push=separation.penetration+inset;
                    if(best?.overlap&&best.push>=push)continue;
                    best={n:b.n,owner:b.owner,collider:b.source.component,normal:separation.normal,
                        distance:0,push,overlap};
                    distance=0;
                    continue;
                }
                if(best?.overlap)continue;
                const travel=hit.distance-inset;
                if(travel>distance+1e-7||dot(hit.normal,direction)>=-1e-7)continue;
                distance=travel;
                best={n:b.n,owner:b.owner,collider:b.source.component,normal:hit.normal,distance,push:0,overlap};
            }else{
                const closing=-dot(b.up,direction);
                if(closing<1e-7)continue;
                const gap=dot(sub(start,b.point),b.up)-radius;
                if(gap>closing*distance||gap< -2*radius-.00001)continue;
                distance=Math.max(0,gap/closing);
                best={n:b.n,collider:null,normal:b.up,distance,push:Math.max(0,-gap)};
            }
        }
        return best;
    }
    function push(c,hit,center,speed,dim,s){
        if(!c.colliderForce||!hit.owner?.body)return;
        let strength=c.colliderForce;
        const incidence=-dot(hit.normal,unit(speed));
        if(c.multiplyColliderForceByCollisionAngle)strength*=clamp(incidence);
        if(c.multiplyColliderForceByParticleSize)strength*=Math.abs(dim.x*s.x);
        if(c.multiplyColliderForceByParticleSpeed)strength*=len(speed);
        if(!strength)return;
        const type=c.mode===1?'Rigidbody2D':'Rigidbody';
        const target=S.component(hit.owner,type);
        if(!target)return;
        let impulse=scale(hit.normal,-strength);
        if(c.mode===1){
            impulse=M.v2(impulse.x,impulse.y);
            center=M.v2(center.x,center.y);
        }
        S.call(type,'AddForceAtPosition',target,[impulse,center,1]);
    }
    function remember(f,hit,center,v0){
        const table=f.events||(f.events=new Map());
        let rows=table.get(hit.n);
        if(!rows){rows=[];table.set(hit.n,rows)}
        rows.push({$type:'ParticleCollisionEvent',$struct:true,colliderComponent:hit.collider,
            // A penetration query reports the incident surface toward
            // the emitter. The impulse always uses the separating normal.
            normal:hit.overlap?scale(hit.normal,-1):copy(hit.normal),intersection:copy(center),velocity:copy(v0)});
        f.pending=true;
    }
    function flush(f){
        if(!f.pending)return;
        f.pending=false;
        for(const n of Array.from(f.events.keys())){
            if(n.dead||f.n.dead)continue;
            S.hook(f.n,'OnParticleCollision',[n.components.GameObject]);
            if(!n.dead&&!f.n.dead&&n!==f.n)S.hook(n,'OnParticleCollision',[f.n.components.GameObject]);
        }
    }
    function read(name,args){
        const [system,other,data]=args;
        const f=system.$node.fx;
        if(name==='GetSafeCollisionEventSize'){
            let count=f.cfg.capacity;
            if(f.events)for(const rows of f.events.values())count=Math.max(count,rows.length);
            return count;
        }
        const events=f.events?.get(other?.$node)||[];
        if(name==='GetCollisionEvents'){
            data.length=0;
            for(const event of events)data.push(copy(event));
            data.$version=(data.$version||0)+1;
            return data.length;
        }
        throw Error('Unsupported particle contact operation '+name);
    }
    function move(f,p,space,dt,t,dim,index){
        const {w,iq,c,s}=space,world=f.cfg.world;
        const radius=Math.max(.000001,.5*Math.max(Math.abs(dim.x*s.x),Math.abs(dim.y*s.y),Math.abs(dim.z*s.z))*c.radiusScale);
        let pos=world?p.p:add(w.p,rotate(w.q,mul(p.p,w.s)));
        let speed=world?p.total:rotate(w.q,mul(p.total,w.s));
        const previous=speed;
        let bounce=0;
        for(;bounce<3&&dt>1e-8;bounce++){
            const length=len(speed);
            if(length<1e-8)break;
            const d=scale(speed,1/length);
            const hit=space.cache?(bounce?null:approximate(space,pos,d,dt*length,radius,index)):
                first(space,pos,d,dt*length,radius);
            if(!hit)break;
            pos=add(add(pos,scale(d,hit.distance)),scale(hit.normal,hit.push));
            if(c.messages&&hit.n)remember(f,hit,pos,speed);
            if(c.colliderForce)push(c,hit,sub(pos,scale(hit.normal,radius)),speed,dim,s);
            dt=Math.max(0,dt-hit.distance/length);
            if(f.links?.enabled)S.particles.links.signal(f,p,1,pos,dt);
            const spring=Math.max(0,value(c.bounce,t,p.k));
            const amount=(1+spring)*dot(hit.normal,speed);
            const damp=1-clamp(value(c.dampen,t,p.k));
            speed=scale(sub(speed,scale(hit.normal,amount)),damp);
            const exit=len(speed);
            if(exit<c.minKillSpeed||exit>c.maxKillSpeed)return false;
            const loss=clamp(value(c.lifetimeLoss,t,p.k));
            if(loss>0){
                p.age+=p.life*loss;
                if(p.age>=p.life)return false;
            }
            if(c.world){
                // Reflect the untravelled displacement relative to the
                // corrected time-of-impact center, including initial overlap.
                if(hit.push)pos=add(pos,scale(hit.normal,hit.push*spring*damp));
                if(hit.overlap)break;
            }else pos=add(pos,scale(hit.normal,.000002));
        }
        if(previous===speed){p.p=add(p.p,scale(p.total,dt));return true}
        if(bounce<3)pos=add(pos,scale(speed,dt));
        p.p=world?pos:div(rotate(iq,sub(pos,w.p)),w.s);
        const next=world?speed:div(rotate(iq,speed),w.s);
        p.velocity=add(p.velocity,sub(next,p.total));
        p.total=next;
        return true;
    }
    return {hydrate,begin,prepare,move,flush,read,reset,frame};
}
