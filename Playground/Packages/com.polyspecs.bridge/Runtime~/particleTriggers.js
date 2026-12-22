// Trigger slots are explicit collider references. They need neither
// collision response nor a Rigidbody. Snapshot the volume set once per
// substep, and deliver one callback for a complete simulation call.
function polyParticleTriggers(M,S,{sizeAt,retire}){
    const {v,clamp,sub,add,rotate,mul,len}=M;
    const keys=['inside','outside','enter','exit'];
    const module='ParticleSystem+TriggerModule',data='ParticleSystem+ColliderData';
    const invalid=(msg,type='ArgumentOutOfRangeException')=>{throw S.exception(msg,'System.'+type)};
    const checked=(list,i)=>i>=0&&i<list.length?list[i]:invalid('Trigger index outside the list');
    const get=f=>f.overlap||(f.overlap={enabled:false,inside:0,outside:0,enter:0,exit:0,
        radiusScale:1,colliderQueryMode:0,colliders:[]});
    function reset(f){
        f.triggerRows=null;
        f.triggerState=null;
    }
    function hydrate(n,remap){
        const raw=n.raw.particles?.overlap;
        if(!raw)return;
        n.fx.overlap={...raw,colliders:raw.colliders.map(c=>S.decode(c,remap))};
    }
    function begin(f){
        f.triggerRows=null;
    }
    function flush(f){
        if(f.triggerRows&&!f.n.dead&&f.triggerRows.some(rows=>rows.length))
            S.hook(f.n,'OnParticleTrigger',[]);
    }
    function record(f,id,p,hit){
        const rows=(f.triggerRows??=[[],[],[],[]])[id];
        rows.push({p,hit});
    }
    function step(f,w){
        const cfg=f.overlap;
        if(!cfg?.enabled||!f.items.length)return;
        const shapes=[];
        for(const c of cfg.colliders){
            if(!c?.shape?.enabled||c.$dead||c.$node.dead||c.shape.empty||!S.active(c.$node))continue;
            const box=S.physics.shape(c.$node,c.shape);
            if(!box.empty&&box.owner?.body?.simulated!==false)shapes.push(box);
        }
        const state=f.triggerState||(f.triggerState=new WeakMap());
        if(f.triggerRows){f.triggerRows[0].length=0;f.triggerRows[1].length=0}
        const scale=f.cfg.world?1:Math.max(Math.abs(w.s.x),Math.abs(w.s.y),Math.abs(w.s.z));
        for(let i=0;i<f.items.length;i++){
            const p=f.items[i];
            if(p.afterglow)continue;
            const pos=f.cfg.world?p.p:add(w.p,rotate(w.q,mul(p.p,w.s)));
            const size=sizeAt(f.cfg,p,clamp(p.age/p.life));
            const radius=Math.max(size.x,size.y,size.z)*.5*Math.max(0,cfg.radiusScale)*scale;
            const hit=[];
            let inside=false;
            for(const box of shapes){
                const point=box.d2?v(pos.x,pos.y):pos;
                const d=sub(S.physics.closest(box,point),point);
                if((box.d2?Math.hypot(d.x,d.y):len(d))>radius)continue;
                inside=true;
                if(cfg.colliderQueryMode)hit.push(box.source.component);
                if(cfg.colliderQueryMode!==2)break;
            }
            const before=state.get(p)??false;
            state.set(p,inside);
            const action=inside?cfg.inside:cfg.outside;
            const change=before===inside?0:inside?cfg.enter:cfg.exit;
            if(action===2)record(f,inside?0:1,p,hit);
            if(change===2)record(f,inside?2:3,p,hit);
            if(action||change){
                if(f.links?.enabled)S.particles.links.signal(f,p,3,pos);
                if(action===1||change===1){
                    if(f.links?.enabled)S.particles.links.signal(f,p,2,pos);
                    retire(f.items,i--);
                }
            }
        }
    }
    function component(f,name,args){
        if(name==='get_trigger')return {$type:module,$node:f.n};
        const cfg=get(f),[a,b]=args,slots=cfg.colliders;
        switch(name){
            case 'get_colliderCount':return slots.length;
            case 'GetCollider':return checked(slots,a);
            case 'AddCollider':slots.push(a);return;
            case 'RemoveCollider':{
                const index=typeof a==='number'?a:slots.indexOf(a);
                if(index>=0&&index<slots.length)slots.splice(index,1);
                return;
            }
            case 'SetCollider':
                if(a<0||a>65535)invalid('Invalid trigger slot');
                while(slots.length<=a)slots.push(null);
                slots[a]=b;return;
        }
        const k=name.slice(4);
        if(name.startsWith('get_'))return k==='enabled'?+cfg.enabled:cfg[k];
        if(k==='enabled'){
            if(cfg.enabled!==!!a)reset(f);
            cfg.enabled=!!a;return;
        }
        cfg[k]=a;
    }
    function info(data,name,args){
        const row=checked(data.hits||[],args[0]);
        return name==='GetColliderCount'?row.length:checked(row,args[1]);
    }
    function transfer(name,[system,id,particles,first,count]){
        const f=system.$node.fx;
        if(!Number.isInteger(id)||!keys[id])invalid('Invalid trigger event');
        if(name==='GetSafeTriggerParticlesSize')return Math.max(f.cfg.capacity,f.triggerRows?.[id]?.length||0);
        if(!particles)invalid('Missing particle list','ArgumentNullException');
        const rows=f.triggerRows?.[id]||[];
        if(name==='GetTriggerParticles'){
            if(first){
                if(id===1||id===3)invalid('Collider details require an Enter or Inside event','InvalidOperationException');
                S.write(first,{$type:data,$struct:true,hits:rows.map(e=>e.hit)});
            }
            particles.length=0;
            for(const {p} of rows)particles.push(S.particleApi.snapshot(p));
            particles.$version=(particles.$version||0)+1;
            return particles.length;
        }
        // Unity's ranged overload validates the source list differently
        // from the overload which writes all returned elements.
        if(first!==undefined&&(first<0||count<0||first>=particles.length||first+count>=particles.length))
            invalid('Trigger range outside the particle list');
        const offset=first??0,n=count??particles.length;
        for(let i=0;i<n&&offset+i<rows.length;i++){
            const item=rows[offset+i].p;
            Object.assign(item,S.particleApi.restore(particles[offset+i]));
        }
    }
    return {hydrate,reset,begin,flush,step,component,info,transfer};
}
