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
        const clip=f.clip,idx=Math.min(clip.frames.length-1,Math.floor(f.clock/clip.seconds));
        f.cfg.frames[0].uv=clip.frames[idx];
        f.count=Math.max(1,clip.counts[idx]||0);
    }
    function play(f){
        hide(f);f.stop=false;
        const clip=f.clip;
        if(!clip||!f.c.$enabled||!S.active(f.n))return;
        f.items.push({p:v(...clip.center),spin:0,width:clip.size[0],height:clip.size[1],
            age:0,life:1,start:0,k:0,base:color()});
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
                f.clock%=length;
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
        if(name==='Stop'||name==='SendEvent'&&key==='OnStop'){f.stop=true;return}
        if(name==='Play'||name==='SendEvent'||name==='Reinit')return play(f);
        if(name.startsWith('Has'))return +Object.prototype.hasOwnProperty.call(x.values,key);
        if(name.startsWith('Get'))return copy(x.values[key]??(name==='GetTexture'?null:0));
        if(name.startsWith('Set')){x.values[key]=copy(b);return}
        throw Error('Unknown effect command '+name);
    }
    return {attach,enable,tick,call,release:n=>hide(n.fx)};
}
