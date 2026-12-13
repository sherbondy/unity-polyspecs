// Burst and rate emitters in Unity units. All sprites using the same texture
// on an emitter share a dynamic mesh. Play to Lens sends Unity's simulation.
function polyParticles(M,S){
    const {v,vec,q,color,add,sub,mul,div,unit,len,scale,rotate,inv,mix,clamp,ar,cross}=M;
    const {evaluate,gradient}=S.curves;
    const active=new Set(),tau=2*Math.PI;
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
    const xyz=(raw,t,k)=>v(value(raw[0],t,k),value(raw[1],t,k),value(raw[2],t,k));
    function sphere(f,half=false){
        const z=half?rand(f):rand(f)*2-1,xy=Math.sqrt(1-z*z),a=rand(f)*tau;
        return v(xy*Math.cos(a),xy*Math.sin(a),z);
    }
    function shape(f){
        const s=f.cfg.shape;
        let p=v(),d=v(0,0,1);
        if(!s)return [p,d];
        const a=rand(f)*s.arc,x=Math.cos(a),y=Math.sin(a);
        const inner=1-s.thickness,r=Math.sqrt(mix(inner*inner,1,rand(f)));
        switch(s.type){
            case 'Circle':d=v(x,y,0);p=scale(d,s.radius*r);break;
            case 'Sphere':case 'Hemisphere':
                d=sphere(f,s.type==='Hemisphere');
                p=scale(d,s.radius*Math.cbrt(mix(inner**3,1,rand(f))));break;
            case 'Cone':case 'ConeVolume':{
                const theta=r*s.angle;
                const z=s.type==='ConeVolume'?rand(f)*s.length:0;
                const radius=s.radius*r+z*Math.tan(theta);
                p=v(x*radius,y*radius,z);
                d=v(x*Math.sin(theta),y*Math.sin(theta),Math.cos(theta));break;
            }
            case 'Donut':{
                const b=rand(f)*tau;d=v(x*Math.cos(b),y*Math.cos(b),Math.sin(b));
                p=add(v(x*s.radius,y*s.radius,0),scale(d,s.donut*r));break;
            }
            case 'Box':case 'Rectangle':p=v(rand(f)-.5,rand(f)-.5,s.type==='Box'?rand(f)-.5:0);break;
            case 'SingleSidedEdge':p=v((rand(f)*2-1)*s.radius,0,0);break;
        }
        if(s.spherical)d=unit(add(scale(d,1-s.spherical),scale(unit(p),s.spherical)));
        if(s.random)d=unit(add(scale(d,1-s.random),scale(sphere(f),s.random)));
        const rot=vec(s.rotation);
        return [add(vec(s.offset),rotate(rot,mul(p,vec(s.scale)))),rotate(rot,d)];
    }
    function emit(f,count,phase,params){
        const c=f.cfg,w=S.world(f.n);
        count=Math.min(Math.max(0,Math.floor(count)),c.capacity-f.items.length,4096-used);
        for(let i=0;i<count;i++){
            let [p,d]=shape(f);
            const t=rand(f),life=value(c.life,phase,t);
            if(!(life>0))continue;
            const speed=value(c.speed,phase,rand(f));
            let velocity=scale(d,speed);
            if(c.world){
                p=add(w.p,rotate(w.q,mul(p,w.s)));
                velocity=rotate(w.q,velocity);d=rotate(w.q,d);
            }
            const width=value(c.size,phase,rand(f));
            if(c.world&&c.inherit?.enabled&&!c.inherit.mode&&f.motion)
                velocity=add(velocity,scale(f.motion,value(c.inherit.curve,phase,t)));
            const item={p,d,velocity,age:0,life,width,height:c.height===undefined?width:value(c.height,phase,rand(f)),
                spin:value(c.spin,phase,rand(f))*(rand(f)<c.flip?-1:1),base:tint(c.tint,phase,rand(f)),
                gravity:value(c.gravity,phase,rand(f)),start:value(c.startFrame,phase,rand(f)),k:rand(f),u:rand(f)};
            if(params)S.particleApi.override(item,params,c,w);
            f.items.push(item);
            used++;
        }
        if(f.items.length)active.add(f);
    }
    function clear(f){
        used-=f.items.length;
        f.items.length=0;
    }
    function begin(f,restart=false){
        if(restart)clear(f);
        if(!restart&&f.paused){f.paused=false;active.add(f);return}
        if(f.running&&!restart)return;
        f.state=f.cfg.seed||((f.n.id*131071+f.serial++*7331)>>>0);
        f.running=true;f.paused=false;f.scroll=0;
        f.clock=-Math.max(0,value(f.cfg.delay,0,rand(f)));f.fraction=0;f.first=true;
        f.last=S.world(f.n).p;f.motion=null;
        active.add(f);
        if(f.cfg.prewarm&&f.cfg.loop)simulate(f,f.cfg.duration,true);
    }
    function finish(f,notify=true){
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
    function advance(f,dt,w){
        const c=f.cfg,items=f.items;
        if(c.noise?.enabled){
            const phase=clamp(f.clock/Math.max(.0001,c.duration));
            f.scroll=(f.scroll||0)+dt*value(c.noise.scrollSpeed,phase,.5);
        }
        let write=0;
        for(const p of items){
            const t=clamp(p.age/p.life);
            p.age+=dt;
            if(p.age+1e-8>=p.life){used--;continue}
            const dir=(d,world)=>!!world===!!c.world?d:rotate(c.world?w.q:inv(w.q),d);
            let acc=dir(scale(S.gravity,p.gravity),true);
            if(c.force)acc=add(acc,dir(xyz(c.force,t,p.k),c.forceWorld));
            p.velocity=add(p.velocity,scale(acc,dt));
            let speed=p.velocity;
            if(c.world&&c.inherit?.enabled&&c.inherit.mode&&f.motion)
                speed=add(speed,scale(f.motion,value(c.inherit.curve,t,p.k)));
            if(c.velocity){
                speed=add(speed,dir(xyz(c.velocity,t,p.u),c.velocityWorld));
                speed=add(speed,scale(p.d,value(c.radial,t,p.k)));
            }
            if(c.noise?.enabled)speed=add(speed,S.turbulence.sample(f,p,t,dt));
            if(c.limit?.enabled)speed=limit(c,p,t,dt,w,speed);
            if(c.velocity)speed=scale(speed,value(c.modifier,t,p.u));
            p.total=speed;
            p.p=add(p.p,scale(speed,dt));
            if(p.angular)p.spin+=p.angular*dt;
            if(c.rotationLife!==undefined)p.spin+=value(c.rotationLife,t,p.k)*dt;
            items[write++]=p;
        }
        items.length=write;
    }
    function fire(f,a,b,dist){
        const c=f.cfg,dur=Math.max(.0001,c.duration),phase=clamp(b/dur);
        if(c.emitting){
            f.fraction+=Math.max(0,value(c.rate,phase,rand(f)))*(b-a)+Math.max(0,value(c.distance,phase,rand(f)))*dist;
            const count=Math.floor(f.fraction+1e-7);
            f.fraction-=count;
            if(count)emit(f,count,phase);
            for(const burst of c.bursts){
                const interval=Math.max(.0001,burst.every);
                const start=f.first?0:Math.max(0,Math.floor((a-burst.at+1e-8)/interval)+1);
                const end=Math.min((burst.cycles||Infinity)-1,start+1023,Math.floor((b-burst.at+1e-8)/interval));
                for(let i=start;i<=end;i++){
                    const eventTime=burst.at+i*interval;
                    if(eventTime>=dur||rand(f)>=burst.probability)continue;
                    emit(f,Math.round(value(burst.count,eventTime/dur,rand(f))),eventTime/dur);
                }
            }
        }
        f.first=false;
    }
    function step(f,dt){
        const c=f.cfg,w=S.world(f.n),dur=Math.max(.0001,c.duration);
        const displacement=f.last?sub(w.p,f.last):null;
        if(c.inherit?.enabled)f.motion=f.overrideMotion||(displacement?scale(displacement,1/dt):v());
        f.last=w.p;
        advance(f,dt,w);
        if(f.running){
            const delta=displacement?len(displacement):0;
            let left=dt;
            if(f.clock<0){
                const skip=Math.min(-f.clock,left);
                f.clock+=skip;left-=skip;
            }
            // Bound a malformed duration without running an unbounded loop.
            for(let cycle=0;left>1e-9&&cycle<128&&f.running;cycle++){
                const stop=Math.min(dur,f.clock+left);
                fire(f,f.clock,stop,delta*(stop-f.clock)/dt);
                left-=stop-f.clock;f.clock=stop;
                if(stop>=dur-1e-8){
                    if(c.loop){f.clock=0;f.first=true}
                    else f.running=false;
                }
            }
        }
        if(!f.running&&!f.items.length)finish(f);
    }
    function simulate(f,t,fixed){
        let left=Math.min(Math.max(t,0),60);
        const max=Math.max(.001,S.doc.particleStep||.1);
        const dt=fixed?Math.max(.001,S.time.fixedDeltaTime):left/Math.max(1,Math.ceil(left/max-1e-6));
        while(left>1e-8&&(f.items.length||f.running)){
            const d=Math.min(dt,left);step(f,d);left-=d;
        }
    }
    function attach(n,raw){
        const cfg=S.decode(raw),c=S.attach(n,'ParticleSystem');
        const f=n.fx={n,c,cfg,items:[],serial:1,state:cfg.seed||1,running:false,paused:false,clock:0,enabled:false};
        if(cfg.live)live(n,cfg.live);
    }
    function enable(n,on){
        const f=n.fx;
        if(f.enabled===on)return;
        f.enabled=on;
        if(f.cfg.live)return;
        if(!on){clear(f);finish(f,false)}
        else if(f.cfg.auto)begin(f);
    }
    function release(n){
        const f=n.fx;
        if(!f.cfg.live)clear(f);
        active.delete(f);
    }
    function tick(){
        for(const f of active){
            if(f.paused||!f.enabled||f.n.dead)continue;
            const dt=(f.cfg.unscaled?S.time.unscaledDeltaTime:S.time.deltaTime)*f.cfg.speedScale;
            if(dt>0)simulate(f,dt,false);
        }
    }
    function live(n,rows){
        if(!Array.isArray(rows)||rows.length>256)throw Error('Bad live particle count');
        n.fx.items=rows.map(r=>{
            if(!Array.isArray(r)||r.length!==13||!r.every(Number.isFinite))throw Error('Bad live particle');
            const k=(r[12]>>>0)/4294967296;
            return {p:v(r[0],r[1],r[2]),width:r[3],height:r[4],spin:r[5],base:color(r[6]/255,r[7]/255,r[8]/255,r[9]/255),
                age:r[10],life:r[11],k,u:k,start:value(n.fx.cfg.startFrame,0,k)};
        });
    }
    function each(n,include,fn){
        if(n.fx&&!n.fx.graph)fn(n.fx);
        if(include)for(const child of S.childNodes(n))each(child,true,fn);
    }
    function call(type,name,x,args){
        const f=x.$node.fx,c=f.cfg,[a,b,d,fixed]=args;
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
                if(c.capacity<f.items.length){used-=f.items.length-c.capacity;f.items.length=c.capacity}
            }else c[field]=field==='speedScale'?Math.max(0,a):!!a;
            return;
        }
        switch(name){
            case 'get_main':case 'get_emission':return {$type:'ParticleSystem+'+(k==='main'?'Main':'Emission')+'Module',$node:f.n};
            case 'get_particleCount':return f.items.length;
            case 'get_isPlaying':return +!!(!f.paused&&(f.running||f.items.length));
            case 'get_isEmitting':return +!!(c.emitting&&f.running&&!f.paused&&f.clock>=0);
            case 'get_isPaused':return +f.paused;
            case 'get_isStopped':return +(!f.running&&!f.items.length&&!f.paused);
            case 'get_time':return Math.max(0,f.clock);
            case 'set_time':f.clock=clamp(a,0,c.duration);return;
            case 'get_randomSeed':return c.seed||f.state;
            case 'set_randomSeed':c.seed=f.state=a>>>0;return;
            case 'get_useAutoRandomSeed':return +!c.seed;
            case 'set_useAutoRandomSeed':c.seed=a?0:f.state||1;return;
            case 'Emit':emit(f,b===undefined?a:b,clamp(f.clock/c.duration),b===undefined?null:a);return;
            case 'Simulate':each(f.n,b===undefined||b,fx=>{
                if(d===undefined||d)begin(fx,true);
                simulate(fx,a,fixed===undefined||fixed);fx.paused=true;
            });return;
        }
        let alive=false;
        each(f.n,a===undefined||a,fx=>{
            switch(name){
                case 'Play':begin(fx);break;
                case 'Stop':fx.running=fx.paused=false;
                    if(b===0)clear(fx);
                    if(!fx.items.length)finish(fx);
                    break;
                case 'Pause':if(fx.running||fx.items.length)fx.paused=true;break;
                case 'Clear':clear(fx);break;
                case 'IsAlive':alive=alive||fx.running||!!fx.items.length;break;
            }
        });
        if(name==='IsAlive')return +alive;
    }
    function frame(c,p,t){
        const grid=c.tiles,n=grid?Math.max(1,grid[0]*(c.row===undefined?grid[1]:1)):c.frames.length;
        const offset=p.start+(c.fps!==undefined?p.age*c.fps/n:value(c.frame,t,p.k)*(c.cycles||1));
        const index=((Math.floor(offset*n)%n)+n)%n;
        if(!grid)return c.frames[index];
        const [cols,rows]=grid,col=index%cols,row=c.row===undefined?Math.floor(index/cols):c.row<0?Math.floor(p.u*rows):c.row;
        return {texture:c.frames[0].texture,uv:[col/cols,1-(row+1)/rows,(col+1)/cols,1-row/rows]};
    }
    function geometry(n,right=v(1),up=v(0,1)){
        const f=n.fx,c=f.cfg,batches=new Map(),w=S.world(n);
        if(!f.items.length||c.mode==='None')return batches;
        const pivot=c.pivot||[0,0,0],iq=inv(w.q);
        if(c.mode==='HorizontalBillboard'){right=v(1);up=v(0,0,1)}
        else if(c.mode==='VerticalBillboard'){right=unit(v(right.x,0,right.z));up=v(0,1)}
        else if(c.align==='World'){right=v(1);up=v(0,1)}
        else if(c.align==='Local'){right=rotate(w.q,v(1));up=rotate(w.q,v(0,1))}
        const axes=[div(rotate(iq,right),w.s),div(rotate(iq,up),w.s)];
        const size=c.scale==='Shape'?v(1,1,1):c.scale==='Local'?n.s:w.s;
        for(const p of f.items){
            const t=clamp(p.life>0?p.age/p.life:0),img=frame(c,p,t);
            const center=c.world?div(rotate(iq,sub(p.p,w.p)),w.s):p.p;
            const dim=!c.live&&c.sizeLife!==undefined?value(c.sizeLife,t,p.k):1;
            const height=!c.live&&c.heightLife!==undefined?value(c.heightLife,t,p.k):dim;
            const gain=!c.live&&c.noise?.enabled?p.noiseScale??1:1;
            const width=p.width*dim*Math.abs(size.x)*gain,h=p.height*height*Math.abs(size.y)*gain;
            if(S.visibility?.enabled){
                const radius=Math.hypot((.5+Math.abs(pivot[0]))*width,(.5+Math.abs(pivot[1]))*h);
                const point=c.world?p.p:S.project(n,center);
                if(!S.visibility.sphere(point,radius,n.layer))continue;
            }
            const paint=!c.live&&c.colorLife?times(p.base,tint(c.colorLife,t,p.u)):p.base;
            if(paint.a<=0||!width||!h)continue;
            const rgba=times(paint,n.parts[0].color);
            const cos=Math.cos(p.spin),sin=Math.sin(p.spin);
            const x=scale(sub(scale(axes[0],cos),scale(axes[1],sin)),width);
            const y=scale(add(scale(axes[0],sin),scale(axes[1],cos)),h);
            let part=batches.get(img.texture);
            if(!part){part={vertices:[],indices:[]};batches.set(img.texture,part)}
            const base=part.vertices.length/12;
            for(let i=0;i<4;i++){
                const a=i===1||i===2?1:0,b=i>1?1:0;
                const point=add(center,add(scale(x,a-.5+pivot[0]),scale(y,b-.5+pivot[1])));
                part.vertices.push(point.x,point.y,-point.z,0,0,1,img.uv[2*a],img.uv[2*b+1],rgba.r,rgba.g,rgba.b,rgba.a);
            }
            part.indices.push(base,base+2,base+1,base,base+3,base+2);
        }
        return batches;
    }
    function replace(f,list){
        const count=Math.min(list.length,f.cfg.capacity,4096-used+f.items.length);
        used+=count-f.items.length;
        f.items=list.slice(0,count);
        if(count)active.add(f);
    }
    return {attach,enable,call,live,release,tick,geometry,replace,value,tint,times};
}
