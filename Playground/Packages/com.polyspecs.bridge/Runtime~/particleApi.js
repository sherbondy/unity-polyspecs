// Managed copies for EmitParams and Particle. Module handles keep the
// emitter reference. Reading a curve or a particle returns a value copy.
function polyParticleApi(M,S){
    const {v,color,copy,ar,add,sub,clamp,unit}=M;
    const fx=S.particles,curveType='ParticleSystem+MinMaxCurve',paintType='ParticleSystem+MinMaxGradient';
    const paramsType='ParticleSystem+EmitParams',particleType='ParticleSystem+Particle';
    const clear=()=>color(0,0,0,0);
    const rgba=c=>color(...ar(c).map(x=>x/255));
    const bytes=c=>color(...ar(c).map(x=>M.scalar('Round',[255*clamp(x)])));
    function curve(raw=0){
        const range={$type:curveType,$struct:true,mode:0,curveMultiplier:0,constantMin:0,constantMax:0,curveMin:null,curveMax:null};
        if(typeof raw==='number')range.constantMax=raw;
        else if(Array.isArray(raw)){range.mode=3;range.constantMin=raw[0];range.constantMax=raw[1]}
        else{range.mode=raw.min?2:1;range.curveMultiplier=raw.factor;range.curveMin=raw.min||null;range.curveMax=raw.max}
        return range;
    }
    function pack(c){
        if(typeof c==='number')return c;
        if(c.mode===0)return c.constantMax;
        if(c.mode===3)return [c.constantMin,c.constantMax];
        return {factor:c.curveMultiplier,max:c.curveMax,min:c.mode===2?c.curveMin:null};
    }
    function paint(raw=[0,0,0,0]){
        const range={$type:paintType,$struct:true,mode:0,colorMin:clear(),colorMax:clear(),gradientMin:null,gradientMax:null};
        if(Array.isArray(raw))range.colorMax=color(...raw);
        else if(Array.isArray(raw.a)){
            range.mode=2;range.colorMin=color(...raw.a);range.colorMax=color(...raw.b);
        }else{
            range.mode=raw.random?4:raw.b?3:1;
            range.gradientMin=raw.b?raw.a:null;range.gradientMax=raw.b||raw.a;
        }
        return range;
    }
    function colors(c){
        if(c.mode===0)return ar(c.colorMax);
        if(c.mode===2)return {a:ar(c.colorMin),b:ar(c.colorMax)};
        if(c.mode===3)return {a:c.gradientMin,b:c.gradientMax};
        return {a:c.gradientMax,random:c.mode===4};
    }
    function zero(type){
        if(type===curveType)return curve();
        if(type===paintType)return paint();
        if(type===paramsType)return {$type:type,$struct:true};
        return {$type:type,$struct:true,position:v(),velocity:v(),animatedVelocity:v(),remainingLifetime:0,startLifetime:0,
            startColor:clear(),randomSeed:0,startSize3D:v(),rotation3D:v(),angularVelocity3D:v()};
    }
    function range(type,name,target,x,args){
        const [a,b,d]=args;
        if(name==='.ctor'||name==='op_Implicit'){
            let result;
            if(type===curveType){
                if(args.length===1)result=curve(a);
                else if(typeof b==='number')result=curve([a,b]);
                else result=curve({factor:a,min:d?b:null,max:d||b});
            }else if(a.r!==undefined)result=paint(b?{a:ar(a),b:ar(b)}:ar(a));
            else result=paint({a,b});
            if(target?.$ref)S.write(target,result);
            return result;
        }
        if(name==='Evaluate')return type===curveType?fx.value(pack(x),a,b??1):fx.tint(colors(x),a,b??1);
        const key=name.slice(4),field=['constant','curve','color','gradient'].includes(key)?key+'Max':key;
        if(name.startsWith('get_'))return copy(x[field]);
        x[field]=copy(a);
    }
    function snapshot(p){
        const t=zero(particleType);
        t.position=copy(p.p);t.velocity=copy(p.velocity);t.startColor=bytes(p.base);
        t.animatedVelocity=p.total?sub(p.total,p.velocity):v();
        t.startLifetime=p.life;t.remainingLifetime=p.life-p.age;
        t.startSize3D=v(p.width,p.height,p.depth??p.width);
        t.rotation3D=v(0,0,p.spin*M.deg);t.angularVelocity3D=v(0,0,(p.angular||0)*M.deg);
        t.randomSeed=p.seed??(p.k*4294967296>>>0);
        t.state={...p};
        return t;
    }
    function override(p,data,c,w){
        const t=data.particle||data;
        if(t.position){
            const pos=copy(t.position);
            p.p=data.applyShapeToPosition?add(pos,c.world?sub(p.p,w.p):p.p):pos;
        }
        if(t.velocity){p.velocity=copy(t.velocity);p.d=unit(p.velocity)}
        if(t.startLifetime!==undefined)p.life=t.startLifetime;
        if(t.startColor)p.base=rgba(t.startColor);
        if(t.randomSeed!==undefined){p.seed=t.randomSeed>>>0;p.k=p.seed/4294967296}
        if(t.startSize3D){p.width=t.startSize3D.x;p.height=t.startSize3D.y;p.depth=t.startSize3D.z}
        if(t.rotation3D)p.spin=t.rotation3D.z*M.rad;
        if(t.angularVelocity3D)p.angular=t.angularVelocity3D.z*M.rad;
    }
    function restore(t){
        const p=t.state?{...t.state}:{start:0,gravity:0,k:0,u:0};
        override(p,t,{},null);
        p.total=add(p.velocity,t.animatedVelocity||v());
        p.age=p.life-t.remainingLifetime;
        return p;
    }
    function transfer(f,name,args){
        const [array,size=-1,offset=0]=args;
        const count=size<0?array.length:Math.min(size,array.length);
        if(offset<0)throw S.exception('Particle offset must be nonnegative');
        if(name==='GetParticles'){
            const n=Math.max(0,Math.min(count,f.items.length-offset));
            for(let i=0;i<n;i++)array[i]=snapshot(f.items[offset+i]);
            return n;
        }
        const list=f.items.slice(0,offset);
        for(let i=0;i<count&&list.length<f.cfg.capacity;i++){
            const item=array[i];
            if(item&&item.remainingLifetime>0)list.push(restore(item));
        }
        fx.replace(f,list);
    }
    function particle(type,name,x,a){
        if(name.startsWith('Reset')){
            let key=name[5].toLowerCase()+name.slice(6);
            if(['rotation','angularVelocity','startSize'].includes(key))key+='3D';
            delete x[key];return;
        }
        if(name==='GetCurrentColor'||name==='GetCurrentSize'||name==='GetCurrentSize3D'){
            const c=a.$node.fx.cfg,t=clamp(1-x.remainingLifetime/(x.startLifetime||1));
            if(name==='GetCurrentColor')return c.colorLife?bytes(fx.times(rgba(x.startColor),fx.tint(c.colorLife,t,x.state?.u??0))):copy(x.startColor);
            const k=x.state?.k??0,scale=c.sizeLife!==undefined?fx.value(c.sizeLife,t,k):1;
            const height=c.heightLife!==undefined?fx.value(c.heightLife,t,k):scale;
            const size=x.startSize3D;
            return name==='GetCurrentSize'?size.x*scale:v(size.x*scale,size.y*height,size.z*scale);
        }
        const k=name.slice(4),scalar=k==='startSize'||k==='rotation'||k==='angularVelocity';
        const key=scalar?k+'3D':k;
        if(name.startsWith('get_')){
            if(k==='totalVelocity')return add(x.velocity,x.animatedVelocity);
            if(scalar)return (x[key]||v())[k==='startSize'?'x':'z'];
            if(k==='particle'&&!x.particle)return Object.assign(zero(particleType),x,{$type:particleType});
            return copy(x[key]??zero(particleType)[key]??0);
        }
        if(k==='particle'){
            for(const key of Object.keys(a))if(!key.startsWith('$'))x[key]=copy(a[key]);
            return;
        }
        x[key]=scalar?(k==='startSize'?v(a,a,a):v(0,0,a)):copy(a);
    }
    const main={startSize:'size',startSizeX:'size',startSizeY:'height',startLifetime:'life',startSpeed:'speed',startDelay:'delay',gravityModifier:'gravity',startRotation:'spin',startRotationZ:'spin'};
    const emission={rateOverTime:'rate',rateOverDistance:'distance'};
    const limiter={limit:'speed',limitX:0,limitY:1,limitZ:2,drag:'drag'};
    const turbulence={strength:'strengthX',strengthX:'strengthX',strengthY:'strengthY',strengthZ:'strengthZ',
        remap:'remapX',remapX:'remapX',remapY:'remapY',remapZ:'remapZ',scrollSpeed:'scrollSpeed',
        positionAmount:'positionAmount',rotationAmount:'rotationAmount',sizeAmount:'sizeAmount'};
    const options={separateAxes:'axes',multiplyDragByParticleSize:'bySize',multiplyDragByParticleVelocity:'bySpeed'};
    function moduleCall(f,type,name,x,args){
        const c=f.cfg,read=name.startsWith('get_'),a=args[0],k=name.slice(4);
        let fields,settings=c;
        switch(type){
            case 'ParticleSystem+NoiseModule':
                fields=turbulence;
                settings=c.noise||(c.noise=S.turbulence.defaults());
                break;
            case 'ParticleSystem+LimitVelocityOverLifetimeModule':
                fields=limiter;
                settings=c.limit||(c.limit={enabled:false,speed:1,drag:0,dampen:0,bySize:true,bySpeed:true,axes:false,world:false});
                if(!settings.each)settings.each=[settings.speed,settings.speed,settings.speed];
                break;
            case 'ParticleSystem+InheritVelocityModule':
                fields={curve:'curve'};
                settings=c.inherit||(c.inherit={enabled:false,mode:0,curve:0});
                break;
            case 'ParticleSystem+EmissionModule':fields=emission;break;
            case 'ParticleSystem+MainModule':fields=main;break;
            default:throw Error('Invalid particle module '+type);
        }
        if(k==='startColor'){
            if(read)return paint(c.tint);
            c.tint=colors(a);return;
        }
        if(k==='simulationSpace'||k==='space'){
            if(read)return +!!settings.world;
            settings.world=a===1;return;
        }
        const field=fields[k.replace(/Multiplier$/,'')];
        if(field!==undefined){
            if(typeof field==='number')settings=settings.each;
            const raw=settings[field]??0;
            if(k.endsWith('Multiplier')){
                if(read)return typeof raw==='number'?raw:Array.isArray(raw)?raw[1]:raw.factor;
                if(typeof raw==='number')settings[field]=a;
                else if(Array.isArray(raw))settings[field]=[raw[1]?raw[0]*a/raw[1]:raw[0],a];
                else raw.factor=a;
            }else if(read)return curve(raw);
            else settings[field]=pack(a);
            return;
        }
        if(fields===turbulence){
            if(read)return typeof settings[k]==='boolean'?+settings[k]:settings[k];
            if(k==='quality'||k==='octaveCount')settings[k]=clamp(a|0,k==='quality'?0:1,k==='quality'?2:4);
            else if(k==='frequency'||k==='octaveScale'||k==='octaveMultiplier')settings[k]=Math.max(0,a);
            else settings[k]=!!a;
            return;
        }
        if(settings!==c){
            const key=options[k]||k;
            if(read)return typeof settings[key]==='boolean'?+settings[key]:settings[key];
            settings[key]=key==='dampen'?clamp(a):key==='mode'?a:!!a;return;
        }
        return fx.call(type,name,x,args);
    }
    function call(type,name,target,x,args){
        if(type===curveType||type===paintType)return range(type,name,target,x,args);
        if(type===paramsType||type===particleType)return particle(type,name,x,args[0]);
        const f=x.$node.fx;
        if(type!=='ParticleSystem')return moduleCall(f,type,name,x,args);
        if(name==='GetParticles'||name==='SetParticles')return transfer(f,name,args);
        if(name==='get_noise'||name==='get_limitVelocityOverLifetime'||name==='get_inheritVelocity'){
            return {$type:'ParticleSystem+'+name[4].toUpperCase()+name.slice(5)+'Module',$node:f.n};
        }
        if(name==='get_emitterVelocity')return copy(f.overrideMotion||f.motion||v());
        if(name==='set_emitterVelocity'){f.overrideMotion=copy(args[0]);return}
        return fx.call(type,name,x,args);
    }
    function decode(raw){
        if(raw.$range!==undefined)return curve(S.decode(raw.$range));
        if(raw.$paint)return paint(S.decode(raw.$paint));
        const p=raw.$particle;
        return {$type:particleType,$struct:true,position:v(...p[0]),velocity:v(...p[1]),animatedVelocity:v(...p[2]),
            remainingLifetime:p[3],startLifetime:p[4],startColor:color(...p[5]),randomSeed:p[6],
            startSize3D:v(...p[7]),rotation3D:v(...p[8]),angularVelocity3D:v(...p[9])};
    }
    return {call,override,zero,decode};
}
