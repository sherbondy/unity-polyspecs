// Particle collision queries share the scene's swept shapes. Emitter
// positions may be local or world. Normals, radii, hit records and skin
// offsets are evaluated in world units throughout the contact step.
function polyParticleContacts(M,S,value){
    const {v,copy,add,sub,scale,dot,len,mul,div,rotate,inv,clamp,unit}=M;
    function hydrate(n,remap){
        const c=n.fx.cfg.contacts;
        if(c?.planes&&remap)c.planes=c.planes.map(id=>remap[id]||id);
    }
    function begin(f){
        f.events?.clear();
        f.pending=false;
    }
    function prepare(f,w){
        const c=f.cfg.contacts;
        if(!c?.enabled||!f.items.length)return null;
        let colliders,index;
        if(c.world){
            index=S.physics.indexed(c.mask,S.physics.domain(f.n,false));
            colliders=index.list;
        }else{
            colliders=[];
            for(const id of c.planes||[]){
                const plane=S.map[id];
                if(!plane||!S.active(plane))continue;
                const t=S.world(plane);
                colliders.push({n:plane,point:t.p,up:rotate(t.q,v(0,1))});
            }
        }
        if(!colliders.length)return null;
        const s=f.cfg.scale==='Shape'?v(1,1,1):f.cfg.scale==='Local'?f.n.s:w.s;
        return {c,colliders,index,w,iq:inv(w.q),s};
    }
    function first(space,start,direction,distance,radius){
        const {c,colliders}=space;
        let best=null;
        const sweep=c.world?S.physics.sweeps:null;
        const ball=sweep?sweep.capsule(start,start,radius):null;
        // A read phase can expose a shared index for all layers. Test
        // masks here as well, after the conservative swept-sphere query.
        const candidates=sweep?S.physics.subset(space.index,start,direction,distance,ball.h):colliders;
        for(const b of candidates){
            if(sweep){
                if(!((c.mask??-1)&(1<<b.n.layer))||b.source.trigger||(!c.dynamic&&b.owner))continue;
                const hit=sweep.single(ball,b,direction,distance);
                if(!hit||hit.distance>distance||dot(hit.normal,direction)>=-1e-7)continue;
                distance=hit.distance;
                best={n:b.n,collider:b.source.component,normal:hit.normal,distance,push:0};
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
    function remember(f,hit,center,v0,radius){
        const table=f.events||(f.events=new Map());
        let rows=table.get(hit.n);
        if(!rows){rows=[];table.set(hit.n,rows)}
        rows.push({$type:'ParticleCollisionEvent',$struct:true,colliderComponent:hit.collider,
            normal:copy(hit.normal),intersection:sub(center,scale(hit.normal,radius)),velocity:copy(v0)});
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
    function move(f,p,space,dt,t,dim){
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
            const hit=first(space,pos,d,dt*length,radius);
            if(!hit)break;
            pos=add(add(pos,scale(d,hit.distance)),scale(hit.normal,hit.push));
            if(c.messages)remember(f,hit,pos,speed,radius);
            dt=Math.max(0,dt-hit.distance/length);
            if(f.links?.enabled)S.particles.links.signal(f,p,1,pos,dt);
            const amount=(1+Math.max(0,value(c.bounce,t,p.k)))*dot(hit.normal,speed);
            const damp=1-clamp(value(c.dampen,t,p.k));
            speed=scale(sub(speed,scale(hit.normal,amount)),damp);
            const exit=len(speed);
            if(exit<c.minKillSpeed||exit>c.maxKillSpeed)return false;
            const loss=clamp(value(c.lifetimeLoss,t,p.k));
            if(loss>0){
                p.age+=p.life*loss;
                if(p.age>=p.life)return false;
            }
            pos=add(pos,scale(hit.normal,.000002));
        }
        if(previous===speed){p.p=add(p.p,scale(p.total,dt));return true}
        if(bounce<3)pos=add(pos,scale(speed,dt));
        p.p=world?pos:div(rotate(iq,sub(pos,w.p)),w.s);
        const next=world?speed:div(rotate(iq,speed),w.s);
        p.velocity=add(p.velocity,sub(next,p.total));
        p.total=next;
        return true;
    }
    return {hydrate,begin,prepare,move,flush,read};
}
