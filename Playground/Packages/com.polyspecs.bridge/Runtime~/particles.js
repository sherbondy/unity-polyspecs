// Burst and rate emitters in Unity units. All sprites using the same texture
// on an emitter share a dynamic mesh. Play to Lens sends Unity's simulation.
function polyParticles(M,S){
    const {v,vec,q,color,add,sub,mul,div,unit,len,scale,rotate,inv,mix,clamp,ar,cross}=M;
    const {evaluate,gradient}=S.curves;
    const active=new Set(),tau=2*Math.PI;
    const models=typeof polyParticleModels==='function'?polyParticleModels(M,S):null;
    const contacts=typeof polyParticleContacts==='function'?polyParticleContacts(M,S,value):null;
    const trails=typeof polyParticleTrails==='function'&&S.doc.particleTrails?
        polyParticleTrails(M,S,{value,tint,sizeAt,colorAt}):null;
    let used=0;
    function rand(f){
        f.state=(Math.imul(1664525,f.state)+1013904223)>>>0;
        return f.state/4294967296;
    }
    function value(raw,t,k){
        if(raw==null)return 0;
        if(typeof raw==='number')return raw;
        if(Array.isArray(raw))return mix(raw[0],raw[1],k);
        const max=evaluate(raw.max,t);
        return raw.factor*(raw.min?mix(evaluate(raw.min,t),max,k):max);
    }
    const sample=(raw,t)=>Array.isArray(raw)?color(...raw):gradient(raw,t);
    function tint(raw,t,k){
        if(Array.isArray(raw))return color(...raw);
        const a=sample(raw.a,raw.random?k:t);
        if(!raw.b)return a;
        const b=sample(raw.b,t);
        return color(mix(a.r,b.r,k),mix(a.g,b.g,k),mix(a.b,b.b,k),mix(a.a,b.a,k));
    }
    const times=(a,b)=>color(a.r*b.r,a.g*b.g,a.b*b.b,a.a*b.a);
    const fields=typeof polyParticleFields==='function'&&S.doc.particleFields?
        polyParticleFields(M,S,{value,sizeAt,colorAt}):null;
    const triggers=typeof polyParticleTriggers==='function'&&S.doc.particleTriggers?
        polyParticleTriggers(M,S,{sizeAt,retire}):null;
    const links=typeof polyParticleLinks==='function'&&S.doc.particleLinks?
        polyParticleLinks(M,S,{value,rand,times,sizeAt,colorAt,emit,fire}):null;
    const surfaces=typeof polySurfaceEmission==='function'?polySurfaceEmission(M,S,rand,times):null;
    // Particle buffers stay in simulation coordinates. A custom space can
    // move independently of the source transform between two draw calls.
    function spaceNode(f){
        const n=f.cfg.custom&&S.map[f.cfg.customSpace];
        return n&&!n.dead?n:f.n;
    }
    function space(f){return S.world(spaceNode(f))}
    function point(f,x){return f.cfg.world?x:S.project(spaceNode(f),x)}
    function local(w,x){return div(rotate(inv(w.q),sub(x,w.p)),w.s)}
    function toOwner(f,x,w){
        if(f.cfg.world)return local(w,x);
        return spaceNode(f)===f.n?x:local(w,point(f,x));
    }
    function vector(f,x){
        if(f.cfg.world)return x;
        const w=space(f);return rotate(w.q,mul(x,w.s));
    }
    const xyz=(raw,t,k)=>v(value(raw[0],t,k),value(raw[1],t,k),value(raw[2],t,k));
    function sphere(f,half=false){
        const z=half?rand(f):rand(f)*2-1,xy=Math.sqrt(1-z*z),a=rand(f)*tau;
        return v(xy*Math.cos(a),xy*Math.sin(a),z);
    }
    function distribution(f,s,edge,index,count){
        const mode=edge?s.radiusMode:s.arcMode;
        const spread=edge?s.radiusSpread:s.arcSpread;
        const extent=edge?1:s.arc/tau;
        if(extent<1e-8)return 0;
        let phase;
        if(mode===1||mode===2){
            const turns=(f.shapeTravel||0)/extent;
            phase=turns-Math.floor(turns);
            if(mode===2&&(Math.floor(turns)&1))phase=1-phase;
        }else if(mode===3){
            const wrap=!edge&&extent>=1-1e-6;
            phase=index/Math.max(1,wrap?count:count-1);
        }else phase=rand(f);
        if(spread>0)phase=Math.floor(phase/spread+1e-6)*spread;
        return clamp(phase);
    }
    function shape(f,index,count,frame){
        const s=f.cfg.shape;
        let p=v(),d=v(0,0,1),paint,uv;
        if(!s||s.enabled===false)return [p,d];
        const edge=s.type==='SingleSidedEdge';
        const along=distribution(f,s,edge,index,count);
        const a=along*s.arc,x=Math.cos(a),y=Math.sin(a);
        const shell=s.type.endsWith('Shell')||s.type==='CircleEdge';
        const inner=shell?1:1-s.thickness,r=Math.sqrt(mix(inner*inner,1,rand(f)));
        switch(s.type){
            case 'Mesh':case 'MeshRenderer':case 'SkinnedMeshRenderer':case 'Sprite':case 'SpriteRenderer':
                if(!frame)return null;
                [p,d,paint,uv]=surfaces.choose(f,s,frame);break;
            case 'Circle':case 'CircleEdge':d=v(x,y,0);p=scale(d,s.radius*r);break;
            case 'Sphere':case 'SphereShell':case 'Hemisphere':case 'HemisphereShell':
                d=sphere(f,s.type.startsWith('Hemisphere'));
                p=scale(d,s.radius*Math.cbrt(mix(inner**3,1,rand(f))));break;
            case 'Cone':case 'ConeShell':case 'ConeVolume':case 'ConeVolumeShell':{
                const theta=r*s.angle;
                const z=s.type.startsWith('ConeVolume')?rand(f)*s.length:0;
                const radius=s.radius*r+z*Math.tan(theta);
                p=v(x*radius,y*radius,z);
                d=v(x*Math.sin(theta),y*Math.sin(theta),Math.cos(theta));break;
            }
            case 'Donut':{
                const b=rand(f)*tau;d=v(x*Math.cos(b),y*Math.cos(b),Math.sin(b));
                p=add(v(x*s.radius,y*s.radius,0),scale(d,s.donut*r));break;
            }
            case 'Box':case 'Rectangle':p=v(rand(f)-.5,rand(f)-.5,s.type==='Box'?rand(f)-.5:0);break;
            case 'BoxShell':case 'BoxEdge':{
                const axes=[rand(f)-.5,rand(f)-.5,rand(f)-.5];
                const a=Math.floor(rand(f)*3);
                const edge=i=>{axes[i]=rand(f)<.5?.5:-.5};
                edge(a);
                if(s.type==='BoxEdge')edge((a+1+Math.floor(rand(f)*2))%3);
                // Shell and edge thickness act on all three coordinates
                // about the low corner, including unconstrained axes.
                const t=s.boxThickness;
                if(t&&(t[0]||t[1]||t[2]))
                    for(let j=0;j<3;j++)axes[j]-=(axes[j]+.5)*rand(f)*clamp(t[j]||0);
                p=v(...axes);break;
            }
            case 'SingleSidedEdge':p=v((along*2-1)*s.radius,0,0);d=v(0,1);break;
        }
        if(s.texture&&surfaces){
            paint=surfaces.texture(s,p,uv,paint);
            if(paint===false)return null;
        }
        if(s.scatter)p=add(p,scale(sphere(f),s.scatter*Math.cbrt(rand(f))));
        if(s.spherical)d=unit(add(scale(d,1-s.spherical),scale(unit(p),s.spherical)));
        if(s.random)d=unit(add(scale(d,1-s.random),scale(sphere(f),s.random)));
        const rot=vec(s.rotation),axes=vec(s.scale);
        // Stretch the particle direction with the shape, then normalize
        // before applying the main module's start speed.
        if(axes.x!==axes.y||axes.x!==axes.z||axes.x<0)d=unit(mul(d,axes));
        return [add(vec(s.offset),rotate(rot,mul(p,axes))),rotate(rot,d),paint];
    }
    const phaseOf=(range,speed)=>{
        const [a,b]=range;
        return b===a?+(speed>a):clamp((speed-a)/(b-a));
    };
    const enabled=c=>c&&c.enabled!==false;
    function sizeAt(c,p,t,visual=false){
        if(c.live)return v(p.width,p.height,p.depth??p.width);
        const dim=c.sizeLife===undefined||c.sizeOn===false?1:value(c.sizeLife,t,p.k);
        const axes=c.sizeAxes??(c.heightLife!==undefined);
        const y=axes&&c.sizeOn!==false?value(c.heightLife??1,t,p.k):dim;
        const z=axes&&c.sizeOn!==false?value(c.depthLife??1,t,p.k):dim;
        // The Noise module changes the rendered footprint. GetCurrentSize
        // and GetCurrentSize3D exclude that final visual adjustment.
        const gain=visual&&c.noise?.enabled?p.noiseScale??1:1;
        const size=v(p.width*dim*gain,p.height*y*gain,(p.depth??p.width)*z*gain);
        if(!enabled(c.sizeSpeed))return size;
        const at=phaseOf(c.sizeSpeed.range,len(p.total||p.velocity));
        const x=value(c.sizeSpeed.x,at,p.k);
        return c.sizeSpeed.separateAxes?mul(size,v(x,value(c.sizeSpeed.y,at,p.k),value(c.sizeSpeed.z,at,p.k))):scale(size,x);
    }
    // Particle color modules feed an 8-bit pipeline. The modulation
    // factor is an unsigned 8.8 step, so a white channel preserves every
    // input value while successive modules round independently.
    const channelByte=x=>Math.round(fp(clamp(x)*255));
    const attenuate=(a,b)=>(channelByte(a)*(channelByte(b)+1)>>8)/255;
    function modulate(a,b){
        return color(attenuate(a.r,b.r),attenuate(a.g,b.g),attenuate(a.b,b.b),attenuate(a.a,b.a));
    }
    function colorAt(c,p,t){
        let paint=!c.live&&c.colorLife&&c.colorOn!==false?modulate(p.base,tint(c.colorLife,t,p.u)):p.base;
        if(!c.live&&enabled(c.colorSpeed))
            paint=modulate(paint,tint(c.colorSpeed.tint,phaseOf(c.colorSpeed.range,len(p.total||p.velocity)),p.u));
        return paint;
    }
    const appearance=(c,p,t,tint)=>({dimensions:sizeAt(c,p,t,true),rgba:times(colorAt(c,p,t),tint)});
    function emit(f,count,phase,params,birth,source=null,explicit=false){
        // Emit(Particle) supplies an already aged particle. An expired
        // record cannot take up a ring slot or start a trail. EmitParams
        // supplies overrides for a new particle, including its initial life.
        if(explicit&&(params.startLifetime<=0||params.remainingLifetime<=0))return;
        allocate(f);
        const c=f.cfg,emitter=S.world(f.n),w=c.custom?space(f):emitter;
        count=Math.min(Math.max(0,Math.floor(count)),c.ringBufferMode?4096:Math.min(c.capacity-f.items.length,4096-used));
        const frame=!explicit&&count&&c.shape&&c.shape.enabled!==false&&surfaces?.source(c.shape)?surfaces.prepare(f,c.shape):null;
        for(let i=0;i<count;i++){
            const result=explicit?[v(),v()]:shape(f,i,count,frame);if(!result)continue;
            let [p,d,paint]=result;
            const t=rand(f),life=value(c.life,phase,t);
            const speed=value(c.speed,phase,rand(f));
            let velocity=scale(d,speed);
            if(c.world||c.custom&&emitter!==w){
                p=add(emitter.p,rotate(emitter.q,mul(p,emitter.s)));
                d=rotate(emitter.q,d);
                if(!c.world){
                    p=local(w,p);
                    d=rotate(inv(w.q),d);
                }
                velocity=scale(d,speed);
            }
            const width=value(c.size,phase,rand(f));
            const inherited=source?.velocity||f.motion;
            if(c.inherit?.enabled&&!c.inherit.mode&&inherited&&(c.world||source))
                velocity=add(velocity,scale(c.world?inherited:rotate(inv(w.q),inherited),value(c.inherit.curve,phase,t)));
            const item={p,d,velocity,age:0,life,width,height:c.height===undefined?width:value(c.height,phase,rand(f)),
                spin:value(c.spin,phase,rand(f))*(rand(f)<c.flip?-1:1),base:tint(c.tint,phase,rand(f)),
                gravity:value(c.gravity,phase,rand(f)),start:value(c.startFrame,phase,rand(f)),k:rand(f),u:rand(f)};
            if(paint)item.base=times(item.base,paint);
            if(c.size3D===false)item.height=width;
            if(c.size3D)item.depth=value(c.depth??c.size,phase,rand(f));
            if(c.rotate3D){
                item.spinX=value(c.spinX,phase,rand(f));item.spinY=value(c.spinY,phase,rand(f));
            }
            if(c.shape?.align&&c.shape.enabled!==false){
                item.spinX=(item.spinX||0)-Math.asin(clamp(d.y,-1,1));
                const yaw=Math.abs(d.y)>.999999?-Math.sign(d.y)*Math.PI/2:Math.atan2(d.x,d.z);
                item.spinY=(item.spinY||0)+yaw;
            }
            if(enabled(c.lifeSpeed)){
                const u=phaseOf(c.lifeSpeed.range,len(f.overrideMotion||f.motion||v()));
                item.life*=value(c.lifeSpeed.curve,u,item.k);
            }
            if(source)links.locate(c,item,w,source,c.custom?local(w,emitter.p):null);
            if(params)S.particleApi.override(item,params,c,w,c.custom?local(w,emitter.p):null);
            item.life=Math.max(.0001,item.life);
            setAge(item,explicit?params.remainingLifetime:undefined);
            if(birth)item.birthStep=fp(birth(i));
            if(c.ringBufferMode&&f.items.length>=c.capacity){
                const slot=f.cursor%c.capacity,old=f.items[slot];
                // A looping particle finishes its current life outside
                // the ring while its slot emits a new particle.
                if(c.ringBufferMode===2&&old&&old.age<old.life&&used<4096){
                    old.leaving=true;
                    f.items.push(old);used++;
                }
                f.items[slot]=item;f.cursor=(slot+1)%c.capacity;
            }else{
                if(used>=4096)break;
                f.items.push(item);used++;
            }
            if(c.trails?.enabled)trails?.born(f,item,w);
            if(f.links?.enabled)links.born(f,item);
        }
        f.highWater=Math.max(f.highWater||0,f.items.length);
        if(c.trails?.enabled&&c.ringBufferMode)trails?.step(f,0,w);
        if(f.items.length)active.add(f);
    }
    function clear(f){
        used-=f.items.length;
        f.items.length=0;f.cursor=0;f.events?.clear();
        triggers?.reset(f);
        contacts?.reset(f,true);
        if(f.history)trails.clear(f);
    }
    // PlaybackState describes the emitter, not its live particle buffer.
    // A reusable checkpoint owns copies of the previous origin and velocity
    // so resuming cannot change a saved state or a second emitter.
    const checkpoints=['clock','elapsed','wait','fraction','first','wrap','state','scroll','shapeTravel','cursor','serial'];
    function playback(f,saved){
        const write=saved!==undefined;
        const target=write?f:{$type:'ParticleSystem+PlaybackState',$struct:true};
        const source=write?saved:f;
        for(const k of checkpoints)target[k]=source[k]??(k==='first'||k==='wrap'?false:0);
        target.last=source.last?M.copy(source.last):null;
        target.motion=source.motion?M.copy(source.motion):null;
        if(write){
            if(f.emitterTable)f.emitterTable.cursor=source.sampleIndex||0;
            f.cursor%=Math.max(1,f.cfg.capacity);
        }else{
            target.sampleIndex=f.emitterTable?.cursor||0;
            return target;
        }
    }
    // These properties report attributes allocated for the current
    // simulation. Changing a module on a stopped emitter only updates
    // them when the simulation initializes again.
    function allocate(f){
        const c=f.cfg;
        f.axes=!!c.rotate3D||!!(enabled(c.rotationSpeed)&&c.rotationSpeed.separateAxes)||
            !!((c.rotationOn??(c.rotationLife!==undefined))&&(c.rotationAxes??(c.tiltX!==undefined)));
        f.widths=!!(c.size3D??(c.height!==undefined))||!!(enabled(c.sizeSpeed)&&c.sizeSpeed.separateAxes)||
            !!((c.sizeOn??(c.sizeLife!==undefined))&&(c.sizeAxes??(c.heightLife!==undefined)));
    }
    // The player recomputes procedural eligibility when an emitter
    // starts. A live module edit makes the current run stateful. Merely
    // reading a handle or changing a stopped configuration does not.
    function supportsProcedural(f){
        const c=f.cfg;
        const nonzero=x=>Array.isArray(x)?x.some(nonzero):!!(typeof x==='object'&&x?x.factor:x);
        return !(c.world||c.custom||nonzero(c.distance)||
            c.force&&c.forceOn!==false&&c.forceRandom||
            c.velocity&&c.velocityOn!==false&&(nonzero(c.orbit)||nonzero(c.radial))||
            c.limit?.enabled||enabled(c.rotationSpeed)||c.noise?.enabled||
            f.external?.enabled||c.contacts?.enabled||f.overlap?.enabled||
            f.links?.enabled||c.trails?.enabled);
    }
    function begin(f,restart=false,due=null){
        allocate(f);
        if(restart)clear(f);
        if(!restart&&f.paused){f.paused=false;f.running=true;active.add(f);return}
        if(f.running&&!restart)return;
        f.procedural=supportsProcedural(f);
        f.state=f.cfg.seed||((f.n.id*131071+f.serial++*7331)>>>0);
        f.culled=false;f.skipped=0;
        f.running=true;f.paused=false;f.elapsed=0;f.scroll=0;f.shapeTravel=0;
        if(f.emitterTable)f.emitterTable.cursor=0;
        f.clock=0;f.wait=Math.max(0,value(f.cfg.delay,0,rand(f)));f.fraction=0;f.first=true;f.wrap=false;
        f.last=S.world(f.n).p;f.motion=null;
        active.add(f);
        if(f.cfg.prewarm&&f.cfg.loop){
            if(due)return simulateSteps(f,f.cfg.duration,true,due);
            simulate(f,f.cfg.duration,true);
        }
    }
    function finish(f,notify=true){
        f.culled=false;f.skipped=0;
        f.running=f.paused=false;active.delete(f);
        if(!notify)return;
        if(f.cfg.stop==='Destroy')S.dispose(f.n);
        else if(f.cfg.stop==='Disable')S.enable(f.n,false);
        else if(f.cfg.stop==='Callback')S.hook(f.n,'OnParticleSystemStopped',[]);
    }
    // Unity's residual excess decays at a 30 Hz reference rate. Drag
    // subtracts speed after limiting. Size uses projected disc area.
    function limit(c,p,t,dt,w,speed){
        const l=c.limit,falloff=Math.pow(1-clamp(l.dampen),dt*30);
        const cap=(x,max)=>{
            const amount=Math.abs(x),bound=Math.max(0,max);
            return amount>bound?Math.sign(x)*(bound+(amount-bound)*falloff):x;
        };
        let result=speed;
        if(l.axes){
            const change=!!c.world!==!!l.world;
            const local=change?rotate(c.world?inv(w.q):w.q,speed):speed;
            const bounds=xyz(l.each,t,p.k);
            result=v(cap(local.x,bounds.x),cap(local.y,bounds.y),cap(local.z,bounds.z));
            if(change)result=rotate(c.world?w.q:inv(w.q),result);
        }else{
            const s=len(speed);
            if(s>1e-10)result=scale(speed,cap(s,value(l.speed,t,p.k))/s);
        }
        let drag=value(l.drag,t,p.k)*dt;
        if(drag){
            const speedNow=len(result);
            if(l.bySize){
                const size=p.width*(c.sizeLife!==undefined?value(c.sizeLife,t,p.k):1);
                drag*=Math.PI*.25*size*size;
            }
            if(l.bySpeed)drag*=speedNow*speedNow;
            if(speedNow>1e-10)result=scale(result,Math.max(0,1-drag/speedNow));
        }
        // Keep the animated part separate. Otherwise a nonzero velocity
        // curve gets integrated as acceleration on every subsequent frame.
        p.velocity=add(p.velocity,sub(result,speed));
        return result;
    }
    // Linear force and velocity each use their selected axes. Unity
    // anchors orbital and radial offsets in emitter space, including
    // in world simulation when the velocity module uses world axes.
    function swirl(c,p,w,t,dt){
        const center=c.orbitCenter?xyz(c.orbitCenter,t,p.u):v();
        const offset=c.world?sub(rotate(inv(w.q),sub(p.p,w.p)),center):sub(p.p,center);
        const push=value(c.radial,t,p.k);
        let extra=push?scale(unit(offset),push):v();
        if(c.orbit&&Math.abs(dt)>1e-10){
            const turn=scale(xyz(c.orbit,t,p.u),M.deg*dt);
            const next=rotate(M.euler(turn),push?add(offset,scale(extra,dt)):offset);
            extra=scale(sub(next,offset),1/dt);
        }
        return c.world?rotate(w.q,extra):extra;
    }
    // Unity advances particle age in percentage points. At the last step the
    // rounded value controls whether the particle moves, even when the
    // remaining seconds would round to zero in both cases.
    const fp=Math.fround;
    // Unity stores a reciprocal lifetime and advances age in percent.
    // A finite float close to MaxValue can round to +infinity on the
    // return trip. Handle that before multiplying by a normalized age.
    function setAge(p,remaining){
        const life=fp(p.life);
        p.inverse=life>0?fp(1/life):0;
        p.lifeStamp=p.life=life>0?fp(1/p.inverse):life;
        if(p.life===Infinity){
            p.percent=0;
            p.ageStamp=p.age=remaining===undefined&&Number.isFinite(p.age)?p.age:0;
            return;
        }
        if(!(life>0)){p.ageStamp=p.age=0;p.percent=100;return}
        if(remaining!==undefined){
            p.percent=fp(100*fp(1-Math.min(1,fp(fp(remaining)/life))));
            p.age=p.life-fp(fp(1-fp(p.percent*fp(.01)))*p.life);
        }else p.percent=p.age?fp(100*fp(p.age/life)):0;
        p.ageStamp=p.age;
    }
    function advanceAge(p,dt){
        if(p.life===Infinity){p.age+=dt;return 0}
        if(!(p.life>0))return Infinity;
        if(p.ageStamp!==p.age||p.lifeStamp!==p.life){
            setAge(p);
            if(p.life===Infinity){p.age+=dt;return 0}
        }
        p.percent=fp(p.percent+fp(fp(fp(dt)*100)*p.inverse));
        const t=fp(p.percent*fp(.01));
        p.ageStamp=p.age=p.life-fp(fp(1-t)*p.life);
        return p.percent;
    }
    // Unity fills a free slot from the last live particle. Append-only
    // ribbon order stays in the trail records, independent of array order.
    function retire(items,index){
        items[index]=items[items.length-1];items.pop();used--;
    }
    function updateData(c,p,t){
        // A script can read its edits immediately. A baked vertex stream
        // picks them up at the next simulation, after module evaluation.
        for(let i=0;i<2;i++){
            const channel=c.customEnabled&&c.customChannels?.[i];
            const key=i?'customData2':'customData1';
            if(channel?.mode===1){
                const a=p[key]?ar(p[key]):[0,0,0,0];
                for(let j=0;j<channel.count;j++)a[j]=value(channel.values[j],t,p.k);
                p[key]=q(...a);
            }else if(channel?.mode===2)p[key]=q(...ar(tint(channel.color,t,p.k)));
            if(p[key])p[i?'customRender2':'customRender1']=p[key];
        }
    }
    function advance(f,stepTime,w,batch,start=null){
        const c=f.cfg,items=f.items;
        if(start===null&&c.noise?.enabled){
            const phase=clamp(f.clock/Math.max(.0001,c.duration));
            f.scroll=(f.scroll||0)+stepTime*value(c.noise.scrollSpeed,phase,.5);
        }
        // Physics cannot advance between substeps of one simulation.
        // Delay the first lookup until after the first particle is born.
        const sources=f.external?.enabled&&items.length?fields.prepare(f):null;
        const space=contacts&&items.length&&(batch?
            (batch.space??=(contacts.prepare(f,w)||false)):contacts.prepare(f,w));
        for(let index=start??0;index<items.length;index++){
            const p=items[index],dt=p.birthStep??stepTime;
            if(p.birthStep!==undefined)p.birthStep=undefined;
            if(!dt)continue;
            // A trail can outlive its particle. Keep the final state
            // addressable by GetParticles, with a zero remaining lifetime.
            if(p.afterglow){
                if(!trails?.retain(f,p))retire(items,index--);
                continue;
            }
            const t=clamp(p.age/p.life);
            if(c.customEnabled||p.customData1||p.customData2)updateData(c,p,t);
            const percent=advanceAge(p,dt);
            if(p.leaving||!c.ringBufferMode){
                if(percent>100){
                    if(f.links?.enabled)links.signal(f,p,2,null,clamp(p.age-p.life,0,dt));
                    if(!c.trails?.enabled||!trails?.retain(f,p)){retire(items,index--);continue}
                    p.age=p.life;p.afterglow=true;
                    continue;
                }
            }else if(c.ringBufferMode===1||p.life===Infinity)p.age=Math.min(p.age,p.life);
            else{
                const [start,end]=c.ringBufferLoopRange||[0,1],low=p.life*start,high=p.life*end;
                if(p.age>=high-1e-8)p.age=high>low?low+Math.max(0,p.age-high)%(high-low):low;
            }
            const dir=(d,world)=>c.custom&&!world?
                rotate(inv(w.q),rotate(S.world(f.n).q,d)):
                !!world===!!c.world?d:rotate(c.world?w.q:inv(w.q),d);
            let acc=dir(scale(c.gravity2?v(S.gravity2.x,S.gravity2.y):S.gravity,p.gravity),true);
            if(c.force&&c.forceOn!==false)
                acc=add(acc,dir(xyz(c.force,t,c.forceRandom?rand(f):p.k),c.forceWorld));
            if(sources)acc=add(acc,fields.acceleration(f,p,w,sources,t,dt));
            p.velocity=add(p.velocity,scale(acc,dt));
            if(sources){p.velocity.x=fp(p.velocity.x);p.velocity.y=fp(p.velocity.y);p.velocity.z=fp(p.velocity.z)}
            let speed=p.velocity;
            if(c.world&&c.inherit?.enabled&&c.inherit.mode&&f.motion)
                speed=add(speed,scale(f.motion,value(c.inherit.curve,t,p.k)));
            // speedModifier changes the integration interval without
            // changing Particle.velocity or Particle.totalVelocity.
            let travel=dt;
            if(c.velocity&&c.velocityOn!==false){
                travel*=value(c.modifier??1,t,p.u);
                speed=add(speed,dir(xyz(c.velocity,t,p.u),c.velocityWorld));
                if(travel&&(c.orbit||c.radial))speed=add(speed,swirl(c,p,w,t,travel));
            }
            if(c.noise?.enabled)speed=add(speed,S.turbulence.sample(f,p,t,dt));
            if(c.limit?.enabled)speed=limit(c,p,t,dt,w,speed);
            p.total=speed;
            if(space&&travel>0){
                if(!contacts.move(f,p,space,travel,t,sizeAt(c,p,t),index)){
                    if(f.links?.enabled)links.signal(f,p,2);
                    retire(items,index--);continue;
                }
            }else p.p=add(p.p,scale(speed,travel));
            if(sources||c.trails?.enabled){
                p.p.x=Math.fround(p.p.x);p.p.y=Math.fround(p.p.y);p.p.z=Math.fround(p.p.z);
            }
            let x=p.angularX||0,y=p.angularY||0,z=p.angular||0;
            if(c.rotationLife!==undefined&&c.rotationOn!==false){
                x=y=0;
                z=value(c.rotationLife,t,p.k);
                if(c.rotationAxes??(c.tiltX!==undefined)){
                    x+=value(c.tiltX,t,p.k);y+=value(c.tiltY,t,p.k);
                }
            }
            if(enabled(c.rotationSpeed)){
                const b=c.rotationSpeed,phase=phaseOf(b.range,len(p.total));
                z+=value(b.z,phase,p.k);
                if(b.separateAxes){x+=value(b.x,phase,p.k);y+=value(b.y,phase,p.k)}
            }
            if(c.rotationOn!==false&&c.rotationLife!==undefined||enabled(c.rotationSpeed)){
                p.currentX=x;p.currentY=y;p.currentZ=z;
            }else if(p.currentZ!==undefined)p.currentX=p.currentY=p.currentZ=undefined;
            if(x)p.spinX=(p.spinX||0)+x*dt;
            if(y)p.spinY=(p.spinY||0)+y*dt;
            p.spin+=z*dt;
            if(f.links?.enabled)links.feed(f,p,dt);
        }
    }
    function fire(f,a,b,dist,remaining,frame,clock=f,source=null,duration=f.cfg.duration,span=null){
        const c=f.cfg,dur=fp(Math.max(.0001,duration)),phase=clamp(b/dur);
        if(c.emitting){
            const rate=Math.max(0,fp(value(c.rate,phase,rand(f))));
            const travel=Math.max(0,value(c.distance,phase,rand(f)))*dist;
            // Use the step supplied by the simulator. Subtracting two
            // absolute floats loses the fractional emission debt on long runs.
            const elapsed=span??fp(b-a);
            clock.fraction=fp(clock.fraction+fp(rate*elapsed)+travel);
            const count=Math.floor(clock.fraction);
            clock.fraction-=count;
            if(count){
                const interval=elapsed/fp(rate*elapsed+travel);
                // Rate births fill aligned groups before the partial group.
                // Keep Unity's order for GetParticles and for ribbon strips.
                const gap=Math.min(count,(4-(f.items.length&3))&3);
                emit(f,count,phase,null,i=>Math.min(frame,Math.max(frame*1e-6,remaining+(clock.fraction+(i+count-gap)%count)*interval)),source);
            }
            for(const burst of c.bursts){
                const start=clock.first?0:Math.max(0,Math.floor((a-burst.at)/Math.max(.0001,burst.every)));
                const end=Math.min((burst.cycles||Infinity)-1,start+1023);
                for(let i=start;i<=end;i++){
                    const when=fp(fp(burst.at)+fp(i*fp(Math.max(.0001,burst.every))));
                    if(when>=b||when>=dur)break;
                    if(when<a||rand(f)>=burst.probability)continue;
                    const tick=when/dur;
                    const age=clock.wrap&&when===0?frame:Math.min(frame,Math.max(0,fp(b-when)+remaining));
                    emit(f,Math.round(value(burst.count,tick,rand(f))),tick,null,()=>age,source);
                }
            }
        }
        clock.first=false;clock.wrap=false;
    }
    function step(f,dt,batch,manual=false){
        const c=f.cfg,emitter=S.world(f.n),w=c.custom?space(f):emitter,dur=fp(Math.max(.0001,c.duration));
        const displacement=f.last?sub(emitter.p,f.last):null;
        if(c.inherit?.enabled||enabled(c.lifeSpeed)||S.particleApi){
            const body=(c.motionMode??1)===1&&(S.physics.owner(f.n,false)||S.physics.owner(f.n,true));
            f.motion=f.overrideMotion||(c.motionMode===2?v():body?body.body.velocity:displacement?scale(displacement,1/dt):v());
        }
        f.last=emitter.p;
        if(c.shape&&c.shape.enabled!==false){
            const s=c.shape,edge=s.type==='SingleSidedEdge';
            const mesh=surfaces?.source(s),mode=mesh?s.meshSpawnMode:edge?s.radiusMode:s.arcMode;
            if(mode===1||mode===2)f.shapeTravel=(f.shapeTravel||0)+dt*value(
                (mesh?s.meshSpawnSpeed:edge?s.radiusSpeed:s.arcSpeed)??1,clamp(f.clock/dur),.5);
        }
        // Free expired slots before spawning. A ring replaces active slots,
        // so its new and retiring particles must be advanced together.
        if(!c.ringBufferMode)advance(f,dt,w,batch);
        const first=f.items.length;
        // A stopped emitter can still have particles draining, or be
        // stepped explicitly after Emit / SetParticles. Advancing its time
        // and scheduling new births are separate operations.
        // Only playback at the start of the cycle counts down startDelay.
        // Manually placed particles still age while their emitter is waiting.
        const waiting=f.wait>0;
        if((f.running||manual||f.items.length)&&(!waiting||f.running&&f.clock===0)){
            const elapsed=c.loop?dt:Math.min(dt,Math.max(0,dur-f.clock+(f.wait||0)));
            f.elapsed=(f.elapsed||0)+elapsed;
            const delta=displacement?len(displacement):0;
            let left=fp(dt);
            if(waiting){
                const skip=Math.min(f.wait,left);
                f.wait=fp(f.wait-skip);left=fp(left-skip);
            }
            for(let cycle=0;left>0&&cycle<128;cycle++){
                const a=fp(f.clock),end=fp(a+left);
                const b=Math.min(dur,end),span=fp(Math.min(left,dur-a));
                left=fp(Math.max(0,end-dur));
                if(f.running&&span>0)fire(f,a,b,delta*(b-a)/dt,left,dt,f,null,dur,c.loop?null:span);
                f.clock=b;
                if(b>=dur){
                    if(c.loop){f.clock=0;f.first=true;f.wrap=true}
                    else{f.running=false;break}
                }else break;
            }
        }
        if(c.ringBufferMode)advance(f,dt,w,batch);
        else if(f.items.length>first)advance(f,dt,w,batch,first);
        if(f.overlap?.enabled)triggers.step(f,w);
        if(c.trails?.enabled||f.history)trails?.step(f,dt,w);
        if(!manual&&!f.running&&!f.items.length){
            if(batch)batch.space=null; // a stop callback can move a collider and restart
            finish(f);
        }
    }
    function simulateGroup(root,t,restart,fixed,children){
        const group=[];
        each(root.n,children,f=>group.push(f));
        // Restart every child before the first parent burst. A linked
        // child has a buffer and lifetime but no independent startup rate.
        const limit=Math.max(.001,S.time.maximumParticleDeltaTime||.1);
        const duration=clamp(t,0,60);
        const dt=fixed?Math.max(.001,S.time.fixedDeltaTime):duration/Math.max(1,Math.ceil(fp(fp(duration)/fp(limit))));
        for(const fx of group){
            if(restart){
                if(links.linked(fx)){
                    clear(fx);fx.running=false;fx.clock=fx.wait=0;fx.elapsed=0;fx.state=fx.cfg.seed||1;
                }else begin(fx,true);
            }
            contacts?.begin(fx,true);triggers?.begin(fx);
        }
        let left=duration;
        while(left>1e-8){
            const d=Math.min(dt,left);
            for(const fx of group)if(!fx.n.dead)step(fx,d,null,true);
            left-=d;
        }
        for(const fx of group)if(!fx.n.dead){
            contacts?.flush(fx);triggers?.flush(fx);fx.paused=true;
        }
    }
    function simulate(f,t,fixed,manual=false){
        simulateSteps(f,t,fixed,null,manual).next();
    }
    // Only automatic prewarm inside a sliced scene switch can yield.
    // Ordinary Simulate, Play and the initial scene finish synchronously.
    function* simulateSteps(f,t,fixed,due,manual=false){
        contacts?.begin(f,manual);triggers?.begin(f);
        let left=Math.min(Math.max(t,0),60);
        const max=Math.max(.001,S.time.maximumParticleDeltaTime||.1);
        const dt=fixed?Math.max(.001,S.time.fixedDeltaTime):left/Math.max(1,Math.ceil(fp(fp(left)/fp(max))));
        const batch=contacts&&(left>dt||f.cfg.contacts)?{}:null;
        while(left>1e-8&&!f.n.dead&&(manual||f.items.length||f.running)){
            const d=Math.min(dt,left);step(f,d,batch,manual);left-=d;
            if(due&&left>1e-8&&due())yield;
        }
        contacts?.flush(f);triggers?.flush(f);
    }
    function attach(n,raw){
        const cfg=S.decode(raw),c=S.attach(n,'ParticleSystem');
        const f=n.fx={n,c,cfg,items:[],cursor:0,serial:1,state:cfg.seed||1,running:false,paused:false,
            clock:0,elapsed:0,fraction:0,first:true,wrap:false,
            wait:Math.max(0,value(cfg.delay,0,.5)),enabled:false};
        if(cfg.motion)f.overrideMotion=vec(cfg.motion);
        if(cfg.live)live(n,cfg.live);
    }
    function enable(n,on,due=null){
        const f=n.fx;
        if(f.enabled===on)return;
        f.enabled=on;
        if(f.cfg.live)return;
        if(!on){clear(f);finish(f,false)}
        else if(f.cfg.auto&&!links?.linked(f))return begin(f,false,due);
    }
    function release(n){
        const f=n.fx;
        fields?.retire(f);
        if(links)links.unlink(f);
        if(!f.cfg.live)clear(f);
        else if(f.history)trails.clear(f);
        active.delete(f);
    }
    // Include detached particles and trail points when evaluating a renderer.
    // The local emitter can leave the view while a world-space effect is
    // still visible. Explicit local or world bounds take precedence.
    function volume(f,base){
        if(!f.items.length&&!f.history)return base;
        const c=f.cfg,owner=S.world(f.n),stretch=c.mode==='Stretch'&&(c.stretchOptions||c.stretch);
        const size=c.scale==='Shape'?v(1,1,1):c.scale==='Local'?f.n.s:owner.s;
        const pivot=c.pivot||[0,0,0];
        let a=base.min.x,b=base.min.y,d=base.min.z,i=base.max.x,j=base.max.y,k=base.max.z;
        function include(p,r){
            a=Math.min(a,p.x-r);b=Math.min(b,p.y-r);d=Math.min(d,p.z-r);
            i=Math.max(i,p.x+r);j=Math.max(j,p.y+r);k=Math.max(k,p.z+r);
        }
        let radius=0;
        for(const p of f.items){
            const h=sizeAt(c,p,clamp(p.life>0?p.age/p.life:0),true);
            let r=Math.hypot((.5+Math.abs(pivot[0]))*h.x*size.x,(.5+Math.abs(pivot[1]))*h.y*size.y,
                ((c.mode==='Mesh'?.5:0)+Math.abs(pivot[2]||0))*h.z*size.z);
            if(stretch)r*=Math.max(1,Math.abs(stretch.length||0));
            if(stretch&&stretch.velocity)r+=Math.abs(stretch.velocity)*len(vector(f,p.total||p.velocity));
            radius=Math.max(radius,r);
            include(point(f,p.p),r);
        }
        if(f.history)for(const trace of f.history.records.values()){
            for(let t=trace.start;t<trace.points.length;t++){
                const p=trace.points[t].p;
                include(c.trails.worldSpace?p:point(f,p),radius);
            }
        }
        const min=v(a,b,d),max=v(i,j,k),span=sub(max,min);
        return {center:scale(add(min,max),.5),size:span,extents:scale(span,.5),min,max};
    }
    function pauses(c){
        const mode=c.cullingMode||0;
        return mode===1||mode===2||mode===0&&c.loop;
    }
    function visibility(){
        let views;
        for(const f of active){
            if(f.n.dead||f.paused||!f.enabled||!pauses(f.cfg)){
                f.culled=false;continue;
            }
            // A disabled renderer receives no visibility updates. Keep the
            // last decision, initially running for mesh-baked UI emitters.
            // forceRenderingOff still participates in camera culling.
            if(!f.n.visible)continue;
            if(!views)views=S.cameras.enabled().map(c=>S.targets.selection(c,S.targets.planesFor(c)));
            // A standalone data-only scene can have no virtual camera.
            f.culled=views.length>0&&!views.some(visible=>visible(f.n));
        }
    }
    function tick(){
        contacts?.frame(active,pauses);
        for(const f of active){
            if(f.paused||!f.enabled||f.n.dead)continue;
            const dt=(f.cfg.unscaled?S.time.unscaledDeltaTime:S.time.deltaTime)*f.cfg.speedScale;
            if(dt>0){
                if(f.culled&&pauses(f.cfg)){
                    if(f.cfg.cullingMode===1)f.skipped=(f.skipped||0)+dt;
                    continue;
                }
                const skipped=f.skipped||0;
                f.skipped=0;
                simulate(f,dt+skipped,false);
                if(S.particleJobs&&!f.n.dead)S.hook(f.n,'OnParticleUpdateJobScheduled',[]);
            }
        }
    }
    function live(n,rows){
        if(!Array.isArray(rows)||rows.length>256)throw Error('Bad live particle count');
        const before=n.fx.items;
        n.fx.items=rows.map(r=>{
            if(!Array.isArray(r)||r.length!==13&&r.length!==20||!r.every(Number.isFinite))throw Error('Bad live particle');
            const k=(r[12]>>>0)/4294967296;
            return {p:v(r[0],r[1],r[2]),width:r[3],height:r[4],spin:r[5],base:color(r[6]/255,r[7]/255,r[8]/255,r[9]/255),
                age:r[10],life:S.decode(r[11]),k,u:k,start:value(n.fx.cfg.startFrame,0,k),
                depth:r[13],spinX:r[14],spinY:r[15],total:v(r[16],r[17],r[18]),meshIndex:r[19]};
        });
        if(n.fx.cfg.trails?.enabled)trails?.stream(n.fx,before);
    }
    function each(n,include,fn,seen=null){
        if(n.fx&&!n.fx.graph){
            // A linked sub-emitter belongs to its parent's playback group
            // even when other transform children were excluded. Multiple
            // slots may point at the same system. Advance that clock once.
            if(seen?.has(n.fx))return;
            if(!include&&n.fx.links?.enabled&&!seen)seen=new Set();
            if(seen)seen.add(n.fx);
            fn(n.fx);
            if(!include&&n.fx.links?.enabled)for(const row of n.fx.links.slots){
                const child=row.child;
                if(child&&!child.n.dead)each(child.n,false,fn,seen);
            }
        }
        if(include)for(const child of S.childNodes(n))each(child,true,fn);
    }
    function call(type,name,x,args){
        const f=x.$node.fx,c=f.cfg,[a,b,d,fixed]=args;
        if(links&&(type==='ParticleSystem+SubEmittersModule'||name==='get_subEmitters'||name==='TriggerSubEmitter'))
            return links.call(f,name,args);
        const k=name.slice(4);
        if(type==='ParticleSystem+EmissionModule'){
            if(name==='get_enabled')return +c.emitting;
            c.emitting=!!a;return;
        }
        if(type==='ParticleSystem+MainModule'){
            const field=({playOnAwake:'auto',simulationSpeed:'speedScale',maxParticles:'capacity'})[k]||k;
            if(name.startsWith('get_'))return typeof c[field]==='boolean'?+c[field]:c[field];
            if(field==='capacity'){
                c.capacity=clamp(a|0,1,1024);
                f.cursor%=c.capacity;
                if(c.capacity<f.items.length){
                    used-=f.items.length-c.capacity;f.items.length=c.capacity;
                    if(f.history)trails.step(f,0,space(f));
                }
            }else c[field]=field==='speedScale'?Math.max(0,a):!!a;
            return;
        }
        switch(name){
            case 'get_main':case 'get_emission':return {$type:'ParticleSystem+'+(k==='main'?'Main':'Emission')+'Module',$node:f.n};
            case 'get_proceduralSimulationSupported':case 'get_automaticCullingEnabled':return +(f.procedural!==false);
            case 'get_particleCount':return f.items.length;
            case 'get_isPlaying':return +!!(!f.paused&&(f.running||f.items.length&&active.has(f)));
            case 'get_isEmitting':return +!!(c.emitting&&f.running&&!f.paused);
            case 'get_isPaused':return +f.paused;
            case 'get_isStopped':return +(!f.running&&!f.paused&&(!f.items.length||!active.has(f)));
            case 'get_totalTime':return fp(f.elapsed||0);
            case 'GetPlaybackState':return playback(f);
            case 'SetPlaybackState':return playback(f,a);
            case 'get_has3DParticleRotations':return +(!!f.axes||f.items.some(p=>p.euler||!!p.spinX||!!p.spinY));
            case 'get_hasNonUniformParticleSizes':return +(!!f.widths||
                f.items.some(p=>p.height!==undefined&&p.width!==p.height||p.depth!==undefined&&p.width!==p.depth));
            case 'get_time':return Math.max(0,f.clock);
            case 'set_time':{
                const time=Math.max(0,a);
                f.elapsed=c.loop?time:Math.min(time,c.duration);
                f.clock=c.loop&&c.duration>0?fp(time%c.duration):f.elapsed;
                return;
            }
            case 'get_randomSeed':return c.seed||f.state;
            case 'set_randomSeed':c.seed=f.state=a>>>0;return;
            case 'get_useAutoRandomSeed':return +!c.seed;
            case 'set_useAutoRandomSeed':c.seed=a?0:f.state||1;return;
            case 'Emit':
                // Manual emission resumes particles without resuming a
                // paused emission clock. Clear can then drain the system.
                if(f.paused){f.paused=false;f.running=false}
                emit(f,b===undefined?a:b,clamp(f.clock/c.duration),b===undefined?null:a,null,null,d===true);return;
            case 'Simulate':
                if(links&&(b===undefined||b||f.links?.enabled))return simulateGroup(f,a,d===undefined||d,fixed===undefined||fixed,b===undefined||b);
                each(f.n,b===undefined||b,fx=>{
                if(d===undefined||d)begin(fx,true);
                simulate(fx,a,fixed===undefined||fixed,true);fx.paused=true;
            });return;
        }
        let alive=false;
        each(f.n,a===undefined||a,fx=>{
            switch(name){
                case 'Play':
                    if(links?.linked(fx)){fx.paused=false;if(fx.items.length)active.add(fx)}
                    else begin(fx);
                    break;
                case 'Stop':fx.running=false;
                    if(b===0)clear(fx);
                    if(!fx.items.length)finish(fx);
                    break;
                case 'Pause':if(fx.running||fx.items.length&&active.has(fx))fx.paused=true;break;
                case 'Clear':clear(fx);if(!fx.running)finish(fx,false);break;
                case 'IsAlive':alive=alive||fx.running||fx.paused||!!fx.items.length;break;
            }
        });
        if(name==='IsAlive')return +alive;
    }
    function page(c,p,t,indexIn,includeFrame){
        const sheet=c.sheet;
        const base=c.image||c.frames[0];
        if(sheet&&!sheet.enabled)return base;
        const mask=sheet?.uvChannelMask??-1;
        const primary=mask&1,secondary=mask&2;
        const grid=sheet?(sheet.mode?null:[sheet.x,sheet.y]):c.tiles;
        const single=sheet?(sheet.animation?sheet.rowMode===2?-2:sheet.rowMode===1?-1:sheet.rowIndex:undefined):c.row;
        const range=sheet?(sheet.time===1?sheet.range:null):c.sheetRange;
        const fps=sheet?(sheet.time===2?sheet.fps:undefined):c.fps;
        const n=grid?Math.max(1,grid[0]*(single===undefined?grid[1]:1)):c.frames.length;
        const step=range?phaseOf(range,len(p.total||p.velocity||v())):t;
        const cycles=c.cycles??1;
        const clock=cycles===1?step:(step*cycles)%1;
        // The serialized curve already includes Unity's multiplier.
        // Re-apply the cycle to its input, leaving the start frame alone.
        const offset=p.start+(fps!==undefined?p.age*fps/n:value(c.frame,clock,p.k));
        const current=((offset*n)%n+n)%n,index=Math.floor(current),blend=current-index;
        if(!grid){
            const sprite=primary?c.frames[index]:base;
            if(!includeFrame)return sprite;
            return {...sprite,frame:current,blend,next:secondary?c.frames[(index+1)%n].uv:base.uv};
        }
        const [cols,rows]=grid;
        const row=i=>single===undefined?Math.floor(i/cols):single===-2?indexIn%rows:
            single<0?Math.floor(p.u*rows):single%rows;
        const tile=i=>{
            const x=i%cols,y=row(i);
            return [x/cols,1-(y+1)/rows,(x+1)/cols,1-y/rows];
        };
        const img={texture:base.texture,uv:primary?tile(index):base.uv};
        if(includeFrame){
            img.frame=single===undefined?current:row(index)*cols+current;
            img.blend=blend;img.next=secondary?tile(index+1):base.uv;
        }
        return img;
    }
    function frame(c,p,t,indexIn=0,includeFrame=false){
        const image=page(c,p,t,indexIn,includeFrame);
        if(!c.flipUV||c.mode==='Mesh')return image;
        const flip=input=>{
            const uv=input.slice();
            if(p.k<c.flipUV[0])[uv[0],uv[2]]=[uv[2],uv[0]];
            if(p.u<c.flipUV[1])[uv[1],uv[3]]=[uv[3],uv[1]];
            return uv;
        };
        return {...image,uv:flip(image.uv),next:image.next?flip(image.next):undefined};
    }
    // Sort the draw list without changing GetParticles order or ring
    // slot ownership. Back-to-front order is local to one texture batch.
    function ordered(n,right,up){
        const {items,cfg:c}=n.fx,mode=c.particleSort;
        if(!mode||items.length<2)return items;
        if(mode===2||mode===3){
            const sign=mode===2?1:-1;
            return items.slice().sort((a,b)=>sign*(a.age-b.age));
        }
        const camera=S.map[S.doc.camera],eye=camera?S.world(camera).p:v();
        const direction=unit(cross(right,up)),sign=mode===5||mode===6?1:-1;
        return items.map(p=>{
            const d=sub(point(n.fx,p.p),eye);
            return {p,key:M.dot(d,mode===4||mode===6?direction:d)};
        }).sort((a,b)=>sign*(a.key-b.key)).map(r=>r.p);
    }
    // The Arm reference uses a reciprocal-square-root estimate for
    // stretch relative to the unit vector. Preserve its two mantissa
    // ranges. A precise sqrt can shift a long tail by several pixels.
    function stretchInverse(squared){
        const base=2**(Math.floor(Math.log2(squared)/2)+1);
        const mantissa=squared/(base*base),bins=mantissa<.5?512:256;
        const middle=(Math.floor(mantissa*bins)+.5)/bins;
        return Math.round(256/Math.sqrt(middle))*2/(511*base);
    }
    // Width and height limits are fractions of the camera's horizontal
    // span at particle depth. Clamp the largest axis once, keeping the
    // particle's aspect ratio before spin, pivot and velocity stretching.
    function spriteView(c,camera,right,up){
        const view={forward:unit(cross(right,up)),min:c.minParticleSize||0,max:c.maxParticleSize??.5};
        if(camera?.projection&&S.cameras){
            const l=camera.projection,m=l.customProjection;
            const lens=m?null:S.cameras.optics(l);
            view.ortho=m?!!m.m33:l.ortho;
            view.span=m&&m.m00?2/Math.abs(m.m00):lens?
                2*lens.aspect*(l.ortho?l.size:Math.tan(lens.fov*M.rad*.5)):0;
            if(c.mode==='Stretch'&&c.cameraVelocityScale)
                view.motion=scale(S.cameras.call('get_velocity',camera,[]),c.cameraVelocityScale);
        }
        // Roll is applied after the facing basis for each billboard.
        if(c.allowRoll===false&&(!c.align||c.align==='View'||c.align==='Facing')&&c.mode==='Billboard'){
            const l=Math.hypot(right.y,up.y);
            if(l>1e-6)view.roll=[up.y/l,right.y/l];
        }
        return view;
    }
    function unroll(right,up,[c,s]){
        return [sub(scale(right,c),scale(up,s)),add(scale(up,c),scale(right,s))];
    }
    function sheetAxes(n,w,iq,c,p,point,eye,right,up,width,height,view,originalHeight){
        const face=unit(cross(right,up));
        const ray=eye&&len(sub(point,eye))>.00001?unit(sub(point,eye)):face;
        const source=vector(n.fx,p.total||p.velocity||v());
        const velocity=view.motion?sub(source,view.motion):source;
        const local=axis=>div(rotate(iq,axis),w.s);
        const length=len(velocity||v());
        const r=c.mode==='Stretch'?(c.stretchOptions||c.stretch||{length:2,velocity:0,free:false,rotate:true}):null;
        if(r&&!r.free){
            // Classic stretched sprites put the U=0 end at the head,
            // extend backward along velocity, and ignore startRotation.
            if(!(length>1e-18))return null;
            const direction=scale(velocity,1/length);
            const x=scale(velocity,-originalHeight*r.length*stretchInverse(Math.fround(M.dot(velocity,velocity)))-r.velocity);
            const edge=cross(direction,ray);
            const across=unit(sub(edge,scale(face,M.dot(edge,face))));
            return {x:local(x),y:local(scale(across,width)),shift:.5,classic:true,
                radius:len(x)+Math.abs(width)};
        }
        if(r&&!(length>1e-18))return null;
        let stretchDir=null,gain=0;
        const horizontal=c.mode==='HorizontalBillboard'||c.mode==='VerticalBillboard';
        if(r){
            const flat=sub(velocity,scale(ray,M.dot(velocity,ray)));
            const speed=len(flat);
            // Orient on the plane facing the viewer, then stretch
            // along the original three-dimensional motion. A particle
            // moving directly at the eye keeps its screen footprint.
            const tangent=speed>1e-6?scale(flat,1/speed):up;
            stretchDir=scale(velocity,1/length);
            const speedScale=1/stretchInverse(Math.fround(M.dot(velocity,velocity)));
            gain=r.length-1+speedScale*r.velocity/Math.max(1e-8,Math.abs(originalHeight));
            if(r.rotate){right=scale(tangent,-1);up=unit(cross(tangent,ray))}
            else{
                const q=M.look(ray,up);
                right=rotate(q,v(1));up=rotate(q,v(0,1));
            }
        }else if(horizontal){width*=Math.SQRT1_2;height*=Math.SQRT1_2}
        else if(c.align==='Facing'||c.align==='Velocity'&&length){
            const q=c.align==='Facing'?M.look(ray,up):M.look(velocity,v(0,0,1));
            right=rotate(q,v(1));up=rotate(q,v(0,1));
            if(c.align==='Facing'&&view.roll)[right,up]=unroll(right,up,view.roll);
        }
        const spin=eulerRotation(r||horizontal?0:p.spinX||0,r||horizontal?0:p.spinY||0,-p.spin);
        const forward=cross(right,up);
        function column(axis,extent){
            const u=rotate(spin,axis);
            // The fixed-plane modes scale the rotated unit square in
            // plane axes. View billboards instead rotate the sized quad.
            if(horizontal)return local(add(scale(right,u.x*width),scale(up,u.y*height)));
            let vec=add(add(scale(right,u.x),scale(up,u.y)),scale(forward,u.z));
            if(stretchDir)vec=add(vec,scale(stretchDir,M.dot(stretchDir,vec)*gain));
            return local(scale(vec,extent));
        }
        return {x:column(v(1),width),y:column(v(0,1),height),shift:0,
            radius:(1+Math.abs(gain))*Math.hypot(width,height)};
    }
    const eulerRotation=(x,y,z)=>M.euler(x*M.deg,y*M.deg,z*M.deg);
    // MeshBuilder consumes its input synchronously. Keep numeric staging
    // arrays only across uploads, never across script-visible mesh bakes.
    const vertices=[],indices=[];
    let maxVertices=4,maxIndices=4,retained=0,epoch=0;
    function restrict(stack,count){
        while(stack.length>count)retained-=stack.pop().length;
    }
    function bufferLimit(vCount,iCount){
        maxVertices=Math.max(0,vCount|0);maxIndices=Math.max(0,iCount|0);
        restrict(vertices,maxVertices);restrict(indices,maxIndices);
    }
    function resetBuffers(){
        epoch++;vertices.length=indices.length=retained=0;
    }
    function take(stack){
        if(!stack.length)return [];
        const row=stack.pop();retained-=row.length;row.length=0;
        return row;
    }
    function keep(stack,row,limit){
        // Bound retained numeric storage even for many textures or meshes.
        if(stack.length>=limit||retained+row.length>262144)return;
        retained+=row.length;stack.push(row);
    }
    const fresh=()=>({vertices:[],indices:[]});
    const staging=()=>({vertices:take(vertices),indices:take(indices)});
    function submit(n,right,up,write){
        const id=epoch,groups=geometry(n,right,up,staging);
        try{write(groups)}
        finally{
            if(epoch===id)for(const page of groups.values()){
                keep(vertices,page.vertices,maxVertices);
                keep(indices,page.indices,maxIndices);
            }
        }
    }
    function geometry(n,right=v(1),up=v(0,1),allocatePage=fresh){
        const data=faces(n,right,up,null,allocatePage);
        if(n.fx.cfg.trails?.enabled&&trails)trails.append(n,right,up,data,null,allocatePage);
        return data;
    }
    // A billboard's corner normals blend the rounded silhouette with
    // the facing direction. Preserve the opposite pairs for a shifted pivot.
    function corners(x,y,pivot,normalDirection,dead,right,up){
        // Work in the same precision as the renderer. At a fully flat
        // setting even the input rounding to cosf is visible in an RFloat bake.
        const corner=dx=>{
            const p=unit(add(scale(x,pivot[0]+dx),scale(y,pivot[1]+.5)));
            return v(fp(p.x),fp(p.y),fp(p.z));
        };
        const u=corner(-.5),r=corner(.5);
        const factor=fp(fp(Math.SQRT1_2)*fp(Math.cos(fp(fp(.5*Math.PI)*normalDirection))));
        const normal=dead?unit(cross(right,up)):scale(cross(u,r),fp(1-factor));
        const a=scale(u,factor),b=scale(r,factor);
        return [sub(normal,b),sub(normal,a),add(normal,b),add(normal,a)];
    }
    function faces(n,right,up,bake=null,allocatePage=fresh){
        const f=n.fx,c=f.cfg,batches=new Map(),w=S.world(n);
        if(!f.items.length||c.mode==='None')return batches;
        let items=ordered(n,right,up);
        if(!bake&&f.history)items=items.filter(p=>!p.afterglow&&p.age<p.life);
        if(c.mode==='Mesh')return c.models?.length&&models?models.geometry(n,right,up,frame,appearance,items,bake,allocatePage):batches;
        const pivot=c.pivot||[0,0,0],iq=inv(w.q);
        const camera=bake?.camera||S.map[S.doc.camera],eye=bake?.eye||(camera?S.world(camera).p:null);
        const view=spriteView(c,camera,right,up);
        if(c.mode==='HorizontalBillboard'){right=v(1);up=v(0,0,1)}
        else if(c.mode==='VerticalBillboard'){right=unit(v(right.x,0,right.z));up=v(0,1)}
        else if(c.align==='World'){right=v(1);up=v(0,1)}
        else if(c.align==='Local'){right=rotate(w.q,v(1));up=rotate(w.q,v(0,1))}
        else if(view.roll&&c.align!=='Facing')[right,up]=unroll(right,up,view.roll);
        const axes=bake?[right,up]:[div(rotate(iq,right),w.s),div(rotate(iq,up),w.s)];
        const size=c.scale==='Shape'?v(1,1,1):c.scale==='Local'?n.s:w.s;
        for(const p of items){
            const t=clamp(p.life>0?p.age/p.life:0),img=frame(c,p,t,0,!!bake?.indices);
            const center=bake?bake.place(p.p):toOwner(f,p.p,w);
            const dim=sizeAt(c,p,t,true);
            let width=dim.x*Math.abs(size.x),h=dim.y*Math.abs(size.y);
            const originalHeight=h;
            const aligned=c.mode==='HorizontalBillboard'||c.mode==='VerticalBillboard'||c.align==='Facing'||
                c.align==='Velocity'||c.mode==='Stretch'||p.spinX||p.spinY;
            const point=aligned||view.span||S.visibility?.enabled?(c.world?p.p:S.project(spaceNode(f),p.p)):null;
            if(view.span>0&&eye){
                const depth=view.ortho?1:M.dot(sub(point,eye),view.forward);
                const span=view.span*depth,extent=Math.max(Math.abs(width),Math.abs(h));
                if(span>0&&extent>0){
                    const bounded=Math.min(view.max*span,Math.max(view.min*span,extent));
                    if(bounded!==extent){const ratio=bounded/extent;width*=ratio;h*=ratio}
                }
            }
            const sheet=aligned?sheetAxes(n,w,iq,c,p,point,eye,right,up,width,h,view,originalHeight):null;
            if(aligned&&!sheet)continue;
            if(!bake&&S.visibility?.enabled){
                const radius=sheet?sheet.radius*(1+Math.hypot(...pivot)):
                    Math.hypot((.5+Math.abs(pivot[0]))*width,(.5+Math.abs(pivot[1]))*h);
                if(!S.visibility.sphere(point,radius,n.layer))continue;
            }
            const paint=colorAt(c,p,t);
            if(!bake&&(paint.a<=0||!width||!h))continue;
            const rgba=bake?paint:times(paint,n.parts[0].color);
            const cos=Math.cos(p.spin),sin=Math.sin(p.spin);
            const worldAxis=a=>rotate(w.q,mul(a,w.s));
            const x=sheet?(bake?worldAxis(sheet.x):sheet.x):scale(sub(scale(axes[0],cos),scale(axes[1],sin)),width);
            const y=sheet?(bake?worldAxis(sheet.y):sheet.y):scale(add(scale(axes[0],sin),scale(axes[1],cos)),h);
            const dead=p.afterglow||p.age>=p.life;
            // Classic streaks use a flat normal independent of the stretched length.
            const normals=sheet?.classic&&!dead?Array(4).fill(cross(unit(y),unit(x))):
                bake||c.normalDirection!==undefined?corners(x,y,pivot,c.normalDirection??1,dead,right,up):null;
            let part=batches.get(img.texture);
            if(!part){part=allocatePage();batches.set(img.texture,part)}
            const base=part.vertices.length/12;
            if(bake?.indices){
                const row={...bake.indices.get(p),size:dim,center,image:img};
                (part.samples||=[]).push(row,row,row,row);
            }
            if(bake?.tangents){
                const a=unit(x),tangent=q(a.x,a.y,a.z,-1);
                (part.tangents||=[]).push(tangent,tangent,tangent,tangent);
            }
            for(let i=0;i<4;i++){
                const a=i===1||i===2?1:0,b=i>1?1:0;
                const point=dead&&bake?center:add(center,add(scale(x,a-.5+pivot[0]+(sheet?.shift||0)),scale(y,b-.5+pivot[1])));
                const normal=normals?.[i];
                part.vertices.push(point.x,point.y,-point.z,normal?.x??0,normal?.y??0,normal?-normal.z:1,img.uv[2*a],img.uv[2*b+1],rgba.r,rgba.g,rgba.b,rgba.a);
            }
            part.indices.push(base,base+2,base+1,base,base+3,base+2);
        }
        return batches;
    }
    function replace(f,list,slots){
        const count=Math.min(list.length,f.cfg.capacity,4096-used+f.items.length);
        used+=count-f.items.length;
        if(f.history)for(let i=0;i<count;i++){
            // The particle array and its history can be restored separately.
            list[i].trailId=f.items[slots?slots[i]:i]?.trailId;
        }
        f.items=list.slice(0,count);f.cursor=0;
        f.highWater=Math.max(f.highWater||0,count);
        if(f.cfg.trails?.enabled)trails?.step(f,0,space(f));
        // Buffer edits preserve the emitter clock. A stopped system owns
        // live, renderable data without scheduling a simulation step.
    }
    return {spaceNode,space,point,toOwner,vector,attach,enable,call,live,release,tick,volume,visibility,geometry,submit,bufferLimit,resetBuffers,faces,trails,links,triggers,fields,replace,value,tint,times,models,surfaces,contacts,sizeAt,colorAt,setAge};
}
