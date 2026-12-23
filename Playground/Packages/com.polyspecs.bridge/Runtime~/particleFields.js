// The component and the emitter module are distinct objects. A field can
// affect many systems, and a list can continue to reference a disabled field.
function polyParticleFields(M,S,{value,sizeAt,colorAt}){
    const {v,v2,ar,vec,add,sub,div,mul,scale,len,cross,unit,rotate,inv,clamp,color}=M;
    const type='ParticleSystemForceField',module='ParticleSystem+ExternalForcesModule';
    const curves=new Set(['directionX','directionY','directionZ','gravity','rotationSpeed',
        'rotationAttraction','drag','vectorFieldSpeed','vectorFieldAttraction']);
    const fields=new Set(),emitters=new Set();
    const alive=c=>c&&!c.$dead&&!c.$node.dead&&c.$node.components[type]===c;
    const visible=c=>alive(c)&&c.$enabled&&!c.$node.prefab&&S.active(c.$node);
    const component=id=>S.map[id]?.components[type]||null;
    const failure=(s,t='ArgumentOutOfRangeException')=>{throw S.exception(s,'System.'+t)};
    function attach(n,raw={}){
        if(n.field)return n.components[type];
        const c=S.attach(n,type);
        c.$enabled=raw.enabled!==false;
        const p=n.field={shape:0,startRange:0,endRange:1,length:1,gravityFocus:0,rotationRandomness:[0,0],
            gravity:1,vectorFieldSpeed:1,multiplyDragByParticleSize:true,multiplyDragByParticleVelocity:true,vectorField:null,...raw};
        for(const k of curves)p[k]??=0;
        if(p.vectorField?.$volume&&typeof p.vectorField.$volume==='string')
            p.vectorField=S.compute.images.asset(p.vectorField.$volume);
        fields.add(c);
        return c;
    }
    function remove(c){
        if(!c||!fields.has(c))return;
        fields.delete(c);
        delete c.$node.field;
        delete c.$node.components[type];
        c.$dead=true;
    }
    function snapshot(n,out){
        if(n.field){
            const p=n.field;
            out.field={...p,enabled:n.components[type].$enabled,rotationRandomness:p.rotationRandomness.slice()};
        }else delete out.field;
        const f=n.fx;
        if(!f||!out.particles)return;
        if(f.bulbs)out.particles={...out.particles,lights:{...f.bulbs,light:f.bulbs.light?.$node.id||0}};
        if(f.external)out.particles={...out.particles,external:{...f.external,
            influences:f.external.influences.map(c=>alive(c)?c.$node.id:0)}};
    }
    function access(c,name,args,curve,pack){
        const k=name.slice(4),read=name.startsWith('get_'),a=args[0],p=c.$node.field;
        if(curves.has(k)){
            if(read)return curve(p[k]);
            p[k]=pack(a);return;
        }
        if(k==='rotationRandomness'){
            if(read)return v2(...p[k]);
            p[k]=[a.x,a.y];return;
        }
        if(read)return typeof p[k]==='boolean'?+p[k]:p[k];
        if(k==='gravityFocus')p[k]=clamp(a);
        else if(k==='startRange'||k==='endRange'||k==='length')p[k]=Math.max(0,a);
        else if(k==='multiplyDragByParticleSize'||k==='multiplyDragByParticleVelocity')p[k]=!!a;
        else p[k]=a;
    }
    const settings=f=>f.external??={enabled:false,influenceMask:-1,influenceFilter:0,multiplierCurve:1,influences:[]};
    function hydrate(n,remap){
        const f=n.fx,r=f.cfg.external;
        if(f.cfg.lights){
            const b=f.cfg.lights;
            Object.assign(bulbs(f),b,{light:S.map[remap?.[b.light]??b.light]?.components.Light||null});
        }
        if(r)Object.assign(settings(f),r,{influences:(r.influences||[]).map(id=>component(remap?.[id]??id))});
    }
    function included(m,c){
        if(!visible(c))return false;
        return (m.influenceFilter!==1&&(m.influenceMask&(1<<c.$node.layer))!==0)||
            (m.influenceFilter!==0&&m.influences.includes(c));
    }
    function external(f,name,args,curve,pack){
        if(name==='get_externalForces')return {$type:module,$node:f.n};
        const m=settings(f),list=m.influences,[a,b]=args;
        function index(i){
            if((i|0)!==i||i<0||i>=list.length)failure('Influence index out of range');
            return i;
        }
        switch(name){
            case 'get_enabled':return +m.enabled;
            case 'set_enabled':m.enabled=!!a;return;
            case 'get_influenceCount':return list.length;
            case 'get_influenceFilter':return m.influenceFilter;
            case 'set_influenceFilter':m.influenceFilter=a|0;return;
            case 'get_influenceMask':return m.influenceMask;
            case 'set_influenceMask':m.influenceMask=a|0;return;
            case 'get_multiplierCurve':return curve(m.multiplierCurve);
            case 'set_multiplierCurve':m.multiplierCurve=pack(a);return;
            case 'get_multiplier':return factor(m.multiplierCurve);
            case 'set_multiplier':m.multiplierCurve=rescale(m.multiplierCurve,a);return;
            case 'IsAffectedBy':return +included(m,a);
            case 'AddInfluence':list.push(a);return;
            case 'GetInfluence':{const c=list[index(a)];return alive(c)?c:null}
            case 'RemoveInfluence':{
                if(typeof a==='number')list.splice(index(a),1);
                else for(let i=list.length-1;i>=0;i--)if(list[i]===a)list.splice(i,1);
                return;
            }
            case 'SetInfluence':list[index(a)]=b;return;
            case 'RemoveAllInfluences':list.length=0;return;
        }
    }
    function factor(r){return typeof r==='number'?r:Array.isArray(r)?r[1]:r.factor}
    function rescale(r,a){
        if(typeof r==='number')return a;
        if(Array.isArray(r))return [r[0],a];
        return {...r,factor:a};
    }
    // Resolve the selected components and the inverses of their poses
    // once per substep. A script can still change a filter between calls
    // to Simulate, including two calls in the same Update.
    function prepare(f){
        const m=f.external;
        if(!m?.enabled)return null;
        const rows=[];
        for(const c of fields){
            if(!visible(c)||!included(m,c))continue;
            const pose=S.world(c.$node),d=c.$node.field;
            if(!(d.endRange>d.startRange)||!pose.s.x||!pose.s.y||!pose.s.z)continue;
            rows.push({d,pose,undo:inv(pose.q)});
        }
        return rows.length?rows:null;
    }
    function radius(d,x){
        // Local Y is the cylinder axis and the hemisphere's up direction.
        if(d.shape===1&&x.y<0)return -1;
        if(d.shape===2)return Math.abs(x.y)>=d.length*.5?-1:Math.hypot(x.x,x.z);
        if(d.shape===3)return Math.max(Math.abs(x.x),Math.abs(x.y),Math.abs(x.z));
        return len(x);
    }
    function acceleration(f,p,w,rows,t,dt){
        const gain=value(f.external.multiplierCurve,t,p.k);
        if(!gain)return v();
        const world=f.cfg.world;
        const point=world?p.p:add(w.p,rotate(w.q,mul(p.p,w.s)));
        const velocity=world?p.velocity:rotate(w.q,mul(p.velocity,w.s));
        let total=v();
        for(const {d,pose,undo} of rows){
            const x=div(rotate(undo,sub(point,pose.p)),pose.s);
            const r=radius(d,x);
            if(r<d.startRange||r>d.endRange)continue;
            const u=(r-d.startRange)/(d.endRange-d.startRange);
            const read=k=>value(d[k],u,p.k);
            let force=mul(pose.s,v(read('directionX'),read('directionY'),read('directionZ')));
            const pull=read('gravity');
            // Gravity and tangential attraction use the field's 30 Hz
            // reference scale. At the focus itself, gravity points inward.
            if(pull&&r>0){
                const anchor=d.shape===2?v(x.x,0,x.z):x;
                const focus=d.startRange+(d.endRange-d.startRange)*d.gravityFocus;
                force=add(force,scale(unit(mul(pose.s,anchor)),pull*(r<focus?30:-30)));
            }
            const spin=read('rotationSpeed'),attract=read('rotationAttraction');
            if(spin&&attract){
                const a=d.rotationRandomness;
                const axis=unit(v((2*p.k-1)*a[0],1,(2*p.u-1)*a[1]));
                const tangent=unit(cross(axis,x));
                force=add(force,scale(sub(scale(tangent,spin),rotate(undo,velocity)),30*attract));
            }
            const volume=d.vectorField;
            if(volume&&!volume.$dead&&volume.levels&&S.compute){
                const uv=scale(x,.5/d.endRange);
                const rgb=S.compute.images.sample3D(volume,uv.x+.5,uv.y+.5,uv.z+.5);
                const flow=v(rgb.r,rgb.g,rgb.b);
                const delta=sub(flow,rotate(undo,velocity));
                force=add(force,add(scale(flow,read('vectorFieldSpeed')),scale(delta,read('vectorFieldAttraction'))));
            }
            let drag=read('drag');
            let part=rotate(pose.q,force);
            if(drag){
                const speed=len(velocity);
                if(d.multiplyDragByParticleSize)drag*=Math.PI*(.5*sizeAt(f.cfg,p,t).x)**2;
                if(d.multiplyDragByParticleVelocity)drag*=speed*speed;
                if(speed>0)part=sub(part,scale(velocity,Math.min(1/dt,drag/speed)));
            }
            total=add(total,part);
        }
        if(!world)total=div(rotate(inv(w.q),total),w.s);
        return scale(total,gain);
    }
    // Forward shading asks for lights just before ranking by range and
    // intensity. Keep pool entries stable and leave the scene graph alone.
    function bulbs(f){
        emitters.add(f);
        return f.bulbs??={enabled:false,ratio:1,light:null,useRandomDistribution:true,
            useParticleColor:true,sizeAffectsRange:true,alphaAffectsIntensity:true,range:1,intensity:1,maxLights:20};
    }
    function lights(f,name,args,curve,pack){
        if(name==='get_lights')return {$type:'ParticleSystem+LightsModule',$node:f.n};
        const d=bulbs(f),[a]=args,read=name.startsWith('get_'),k=name.slice(4);
        if(k==='intensity'||k==='range'){
            if(read)return curve(d[k]);
            d[k]=pack(a);return;
        }
        if(k==='rangeMultiplier'||k==='intensityMultiplier'){
            const field=k.slice(0,-10);
            if(read)return factor(d[field]);
            d[field]=rescale(d[field],a);return;
        }
        if(k==='light'){
            if(read)return d.light&&!d.light.$dead&&!d.light.$node.dead?d.light:null;
            d.light=a;return;
        }
        if(read)return typeof d[k]==='boolean'?+d[k]:d[k];
        if(k==='ratio')d.ratio=clamp(a);
        else if(k==='maxLights')d.maxLights=Math.max(0,a|0);
        else d[k]=!!a;
    }
    function retire(f){
        emitters.delete(f);
        for(const slot of f.glow||[])slot.dead=true;
    }
    function illuminate(send){
        for(const f of emitters){
            const b=f.bulbs,src=b.light?.$node,base=src?.light;
            if(!b.enabled||!b.ratio||!f.enabled||f.n.prefab||f.n.dead||!base||
                src.dead||b.light.$dead||!['Point','Spot'].includes(base.type))continue;
            const w=S.particles.space(f),pool=f.glow??=[];
            let lit=0;
            for(let i=0;i<f.items.length&&lit<b.maxLights;i++){
                const p=f.items[i];
                if(p.afterglow)continue;
                // The choice is made once per particle, without advancing
                // the emission RNG or changing how many particles are born.
                if(p.lightKey===undefined)p.lightKey=f.lightSerial=(f.lightSerial||0)+1;
                if(b.useRandomDistribution?p.u>=b.ratio:
                    Math.ceil((p.lightKey-1)*b.ratio)===Math.ceil(p.lightKey*b.ratio))continue;
                const t=clamp(p.age/p.life),paint=colorAt(f.cfg,p,t);
                const brightness=base.intensity*value(b.intensity,t,p.k)*(b.alphaAffectsIntensity?paint.a:1);
                const reach=base.range*value(b.range,t,p.u)*(b.sizeAffectsRange?sizeAt(f.cfg,p,t,true).x:1);
                if(!(reach>0&&brightness>0))continue;
                const tint=base.color,slot=pool[lit]??={};
                slot.light={...base,enabled:true,range:reach,intensity:brightness,
                    color:b.useParticleColor?color(tint.r*paint.r,tint.g*paint.g,tint.b*paint.b,tint.a):tint};
                const point=f.cfg.world?p.p:add(w.p,rotate(w.q,mul(p.p,w.s)));
                send(slot,{p:point,q:S.world(src).q});
                lit++;
            }
        }
    }
    return {attach,remove,snapshot,hydrate,access,external,prepare,acceleration,lights,retire,illuminate};
}
