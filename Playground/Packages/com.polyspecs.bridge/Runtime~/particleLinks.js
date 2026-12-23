// ParticleSystem sub-emitters. Each birth link has its own emission clock
// per parent particle. Child particles live in the ordinary renderer and
// simulation buffers, sharing their capacity, random stream and callbacks.
function polyParticleLinks(M,S,{value,rand,times,sizeAt,colorAt,emit,fire}){
    const {v,add,sub,mul,div,rotate,inv,clamp,len,scale}=M;
    const clocks=new WeakMap();
    const module='ParticleSystem+SubEmittersModule';
    const get=f=>f.links||(f.links={enabled:false,slots:[]});
    const fail=(message,type='ArgumentException')=>{throw S.exception(message,'System.'+type)};
    function link(f,row,child){
        if(child){
            let n=S.map[child.n.parent];
            while(n&&n!==f.n)n=S.map[n.parent];
            if(!n||child===f)fail('A sub-emitter must be a child particle system');
        }
        if(row.child)row.child.owners?.delete(row);
        row.child=child;
        if(child){
            if(!child.owners)child.owners=new Set();
            child.owners.add(row);
        }
        row.epoch=(row.epoch||0)+1;
    }
    function hydrate(n,remap){
        const f=n.fx,raw=f.cfg.subEmitters;
        if(!raw)return;
        const m=get(f);m.enabled=raw.enabled;
        for(const data of raw.slots){
            const row={type:data.type,flags:data.flags,chance:data.chance};
            link(f,row,S.map[remap?.[data.id]??data.id]?.fx||null);
            m.slots.push(row);
        }
    }
    function unlink(f){
        if(f.links)for(const row of f.links.slots)link(f,row,null);
        if(f.owners)for(const row of f.owners)link(null,row,null);
    }
    const linked=f=>!!f.owners?.size;
    function origin(f,p){
        if(f.cfg.world)return p.p;
        const w=S.particles.space(f);
        return add(w.p,rotate(w.q,mul(p.p,w.s)));
    }
    function source(f,p,row,position){
        const t=p.life>0?clamp(p.age/p.life):0;
        let velocity=p.total||p.velocity;
        if(!f.cfg.world)velocity=rotate(S.particles.space(f).q,velocity);
        return {position:position||origin(f,p),velocity,flags:row.flags,
            color:row.flags&1?colorAt(f.cfg,p,t):null,
            size:row.flags&2?sizeAt(f.cfg,p,t):null,
            spin:p.spin,spinX:p.spinX,spinY:p.spinY,life:p.life};
    }
    function locate(c,item,w,data,offset=null){
        if(c.world)item.p=add(data.position,sub(item.p,w.p));
        else item.p=add(offset?sub(item.p,offset):item.p,div(rotate(inv(w.q),sub(data.position,w.p)),w.s));
        if(data.color)item.base=times(item.base,data.color);
        if(data.size){
            item.width*=data.size.x;item.height*=data.size.y;
            if(item.depth!=null)item.depth*=data.size.z;
        }
        if(data.flags&4){
            item.spin+=data.spin||0;
            if(data.spinX)item.spinX=(item.spinX||0)+data.spinX;
            if(data.spinY)item.spinY=(item.spinY||0)+data.spinY;
        }
        if(data.flags&8)item.life*=data.life;
    }
    function available(row){
        const child=row.child;
        return child&&child.enabled&&!child.n.dead&&!child.c.$dead&&child.cfg.emitting;
    }
    function succeeds(f,chance){return chance>=1||chance>0&&rand(f)<chance}
    function burst(f,p,row,position,delay){
        if(!available(row)||!succeeds(f,row.chance))return;
        const target=row.child,b=target.cfg.bursts?.[0];
        if(!b||!succeeds(target,b.probability??1))return;
        const count=Math.round(value(b.count,0,rand(target)));
        if(!count)return;
        emit(target,count,0,null,delay==null?null:()=>delay,source(f,p,row,position));
    }
    function signal(f,p,kind,point=null,remaining=0){
        if(!f.links?.enabled)return;
        for(const row of f.links.slots)if(row.type===kind)burst(f,p,row,point,remaining);
    }
    function born(f,p){
        if(!f.links?.enabled)return;
        let streams;
        for(const row of f.links.slots){
            if(row.type||!available(row)||!succeeds(f,row.chance))continue;
            if(!streams)clocks.set(p,streams=[]);
            const child=row.child,c=child.cfg;
            streams.push({row,epoch:row.epoch,owner:child,first:true,fraction:0,wrap:false,
                duration:row.flags&16&&Number.isFinite(p.life)?p.life:c.duration,
                time:-Math.max(0,value(c.delay,0,rand(child))),last:origin(f,p)});
        }
    }
    function feed(f,p,elapsed){
        const streams=clocks.get(p);
        if(!streams||!f.links?.enabled)return;
        const point=origin(f,p);
        for(const stream of streams){
            const {row,owner:child}=stream;
            if(stream.epoch!==row.epoch||row.type!==0||!available(row)||stream.done)continue;
            const dt=elapsed*child.cfg.speedScale;
            if(!(dt>0))continue;
            const distance=len(sub(point,stream.last));
            stream.last=point;
            let left=dt;
            if(stream.time<0){
                const delay=Math.min(-stream.time,dt);
                left-=delay;stream.time+=delay;
            }
            if(left<=0)continue;
            const duration=Math.max(.0001,stream.duration);
            const data=source(f,p,row,point);
            for(let turn=0;left>0&&turn<128;turn++){
                const end=Math.min(duration,stream.time+left);
                const delta=end-stream.time;
                left=Math.max(0,left-delta);
                fire(child,stream.time,end,distance*delta/dt,left,dt,stream,data,duration);
                if(end<duration){stream.time=end;break}
                if(!child.cfg.loop){stream.done=true;break}
                stream.time=0;stream.wrap=stream.first=true;
            }
        }
    }
    function call(f,name,args){
        const m=get(f),rows=m.slots,[a,b,d,chance]=args;
        const child=item=>item?.$node?.fx||null;
        switch(name){
            case 'get_subEmitters':return {$type:module,$node:f.n};
            case 'get_enabled':return +m.enabled;
            case 'set_enabled':m.enabled=!!a;return;
            case 'get_subEmittersCount':return rows.length;
            case 'AddSubEmitter':{
                if(!child(a))fail('A sub-emitter is required','ArgumentNullException');
                const entry={type:b,flags:d,chance:clamp(chance??1)};
                link(f,entry,child(a));rows.push(entry);return;
            }
            case 'RemoveSubEmitter':{
                const index=typeof a==='number'?a:rows.findIndex(r=>r.child===child(a));
                if(index>=0&&index<rows.length)link(f,rows.splice(index,1)[0],null);
                return;
            }
        }
        const row=rows[a];
        if(!row)fail('Sub-emitter index out of range','ArgumentOutOfRangeException');
        switch(name){
            case 'GetSubEmitterSystem':return row.child?.c||null;
            case 'GetSubEmitterType':return row.type;
            case 'GetSubEmitterProperties':return row.flags;
            case 'GetSubEmitterEmitProbability':return row.chance;
            case 'SetSubEmitterSystem':return link(f,row,child(b));
            case 'SetSubEmitterType':row.type=b;row.epoch++;return;
            case 'SetSubEmitterProperties':row.flags=b;return;
            case 'SetSubEmitterEmitProbability':row.chance=clamp(b);return;
            case 'TriggerSubEmitter':{
                if(!m.enabled||row.type!==4||!available(row))return;
                if(args.length<2||b==null){
                    for(const p of f.items)if(!p.afterglow)burst(f,p,row);
                }else{
                    const particles=Array.isArray(b)?b:[S.get(b)];
                    for(const data of particles)burst(f,S.particleApi.restore(data),row);
                }
                return;
            }
        }
        fail('Unknown sub-emitter operation '+name,'NotSupportedException');
    }
    return {hydrate,unlink,linked,locate,born,feed,signal,call};
}
