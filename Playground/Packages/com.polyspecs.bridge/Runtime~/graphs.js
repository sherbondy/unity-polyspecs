// Baked planar VFX. No graph or executable shader data is deserialized on the
// device. A live effect uses one quad on the particle renderer, pooled on stop.
function polyGraphs(M,S){
    const {v,copy,color}=M;
    const active=new Set(),kind='VFX.VisualEffect';
    function attach(n,raw){
        const c=S.attach(n,kind),clip=S.doc.graphs[raw.key]?.clip;
        c.$enabled=raw.enabled!==false;
        c.pause=+!!raw.pause;c.playRate=raw.speed??1;c.startSeed=raw.seed||0;
        c.values=S.decode(raw.values||{});
        const cfg={align:'Local',scale:'Hierarchy',frames:[{texture:clip?.texture,uv:[0,0,1,1]}]};
        n.fx={n,c,cfg,clip,graph:true,auto:raw.auto!==false,items:[],clock:0,count:0,enabled:false,stop:false};
    }
    function hide(f){
        active.delete(f);f.items.length=0;f.count=0;f.clock=0;
    }
    function frame(f){
        if(f.clock<0){f.items.length=0;f.count=0;return}
        if(!f.items.length)f.items.push(f.quad);
        const clip=f.clip,idx=Math.min(clip.frames.length-1,Math.floor(f.clock/clip.seconds));
        f.cfg.frames[0].uv=clip.frames[idx];
        f.count=Math.max(0,clip.counts?.[idx]??1);
    }
    function play(f){
        hide(f);f.stop=false;
        const clip=f.clip;
        if(!clip||!f.c.$enabled||!S.active(f.n))return;
        f.clock=-(clip.delay||0);
        if(!f.quad)f.quad={p:v(...clip.center),spin:0,width:clip.size[0],height:clip.size[1],
            age:0,life:1,start:0,k:0,base:color()};
        active.add(f);frame(f);
    }
    function enable(n,on){
        const f=n.fx;
        on=!!(on&&f.c.$enabled);
        if(f.enabled===on)return;
        f.enabled=on;
        if(!on)hide(f);
        else if(f.auto)play(f);
    }
    function tick(){
        for(const f of active){
            if(f.n.dead){hide(f);continue}
            if(f.c.pause)continue;
            const length=f.clip.frames.length*f.clip.seconds;
            f.clock+=S.time.deltaTime*Math.max(0,f.c.playRate);
            if(f.clock>=length){
                if(!f.clip.loop||f.stop){hide(f);continue}
                const period=length+(f.clip.gap||0);
                f.clock-=(1+Math.floor((f.clock-length)/period))*period;
            }
            frame(f);
        }
    }
    function call(name,x,args){
        const f=x.$node.fx,[a,b]=args;
        if(name==='get_aliveParticleCount')return f.count;
        if(name==='get_culled')return +(!f.enabled||!f.n.visible);
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_')){x[name.slice(4)]=a;return}
        const key=S.visual.propertyName(a);
        if(name==='Stop'||name==='SendEvent'&&key==='OnStop'){
            f.stop=true;
            if(f.clock<0)hide(f);
            return;
        }
        if(name==='Play'||name==='SendEvent'||name==='Reinit')return play(f);
        if(name.startsWith('Has'))return +Object.prototype.hasOwnProperty.call(x.values,key);
        if(name.startsWith('Get'))return copy(x.values[key]??(name==='GetTexture'?null:0));
        if(name.startsWith('Set')){x.values[key]=copy(b);return}
        throw Error('Unknown effect command '+name);
    }
    function needsBackdrop(){
        for(const f of active)if(f.clip.flow&&f.items.length&&f.n.visible&&!f.n.culled)return true;
        return false;
    }
    return {attach,enable,tick,call,needsBackdrop,release:n=>hide(n.fx)};
}

// The first time a short or frequently repeated effect becomes visible
// can be the same frame its input is released. Prepare small sheets before
// that frame without creating a visible emitter or advancing its clock.
// Demand loads still run immediately. Mipmaps/driver memory are extra.
function polyGraphWarmup(doc,backdrop,start,resident){
    const plans=[];
    for(const row of Object.values(doc.graphs||{})){
        const clip=row.clip;
        if(!clip?.texture)continue;
        const sources=backdrop&&clip.flow?[clip.texture,clip.flow]:[clip.texture];
        const ids=Array.from(new Set(sources)),bytes=[];
        for(const id of ids){
            const m=doc.textureInfo?.[id];
            if(!m||!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width<1||m.height<1||!doc.textures?.[m.image||id])break;
            bytes.push(m.width*m.height*4);
        }
        if(bytes.length!==ids.length)continue;
        const size=bytes.reduce((a,b)=>a+b,0);
        const priority=clip.loop&&size<=1024*1024?0:!clip.loop?1:2;
        plans.push({ids,bytes,size,priority});
    }
    plans.sort((a,b)=>a.priority-b.priority||a.size-b.size);
    let remaining=6*1024*1024,index=0,pending=0;
    const ready=new Set(),queue=[];
    function tick(){
        while(index<plans.length){
            const plan=plans[index++];
            const cost=plan.ids.reduce((sum,id,i)=>ready.has(id)||resident(id)?sum:sum+plan.bytes[i],0);
            if(cost>remaining)continue;
            remaining-=cost;
            for(const id of plan.ids)if(!ready.has(id)&&!resident(id)){
                queue.push(id);ready.add(id);
            }
        }
        // At most one background submission per display frame and two
        // in flight. Skip sheets the foreground renderer requested first.
        if(pending<2)while(queue.length){
            const id=queue.shift();
            if(resident(id))continue;
            pending++;
            start(id,()=>{pending--});
            break;
        }
        return queue.length>0;
    }
    return tick;
}
