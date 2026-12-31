// Particle coordinates stay in the simulation space until a sample is taken.
// A world-space trail keeps that sample even when the emitter moves later.
function polyParticleTrails(M,S,fx){
    const {v,v2,color,copy,add,sub,mul,div,scale,rotate,inv,unit,len,dot,cross,clamp,mix}=M;
    const white=[1,1,1,1],pointLimit=16384,strokeLimit=256;
    let serial=0,used=0;
    const times=(a,b)=>color(a.r*b.r,a.g*b.g,a.b*b.b,a.a*b.a);
    const life=p=>clamp(p.life>0?p.age/p.life:1);
    const stride=p=>p.seed??(p.k*4294967296>>>0);
    function settings(f){
        return f.cfg.trails||(f.cfg.trails={
            enabled:false,mode:0,ratio:1,lifetime:1,minVertexDistance:.2,textureMode:0,textureScale:[1,1],
            worldSpace:false,dieWithParticles:true,sizeAffectsWidth:true,sizeAffectsLifetime:false,
            inheritParticleColor:true,colorOverLifetime:white.slice(),colorOverTrail:white.slice(),widthOverTrail:1,
            generateLightingData:false,ribbonCount:1,shadowBias:.5,splitSubEmitterRibbons:false,attachRibbonsToTransform:false,
            streams:[0,1,3,4]
        });
    }
    function option(f,k,read,a){
        const t=settings(f);
        if(read)return typeof t[k]==='boolean'?+t[k]:t[k];
        const next=k==='mode'?clamp(a|0,0,1):k==='textureMode'?clamp(a|0,0,4):
            k==='minVertexDistance'?Math.max(0,a):k==='ribbonCount'?Math.max(1,a|0):
            k==='ratio'||k==='shadowBias'?clamp(a):!!a;
        if(next===t[k])return;
        t[k]=next;
        if(k==='mode'||k==='worldSpace'){
            clear(f);
            if(t.enabled)step(f,0,S.particles.space(f));
        }
    }
    function warn(f){
        if(f.trailNotice)return;
        f.trailNotice=true;
        S.adapter.log?.('PS142 Trail history limit on '+f.n.name+'. Increase Min Vertex Distance or shorten the lifetime.');
    }
    function track(f){
        return f.history||(f.history={time:0,mark:0,records:new Map()});
    }
    function clear(f){
        if(f.history)for(const r of f.history.records.values())used-=r.points.length-r.start;
        f.history=null;
    }
    function point(f,p,w){
        return !f.cfg.world&&f.cfg.trails.worldSpace?add(w.p,rotate(w.q,mul(p.p,w.s))):copy(p.p);
    }
    function remove(r){
        r.start++;used--;
        if(r.start>32&&r.start*2>=r.points.length){
            r.points=r.points.slice(r.start);r.start=0;
        }
    }
    // GetTrails returns the size of Unity's point buffer. It grows for the
    // longest active path, in blocks of particle slots, and survives Clear.
    function reserve(f,count){
        let span=f.trailSpan||4,slots=f.trailSlots||32;
        while(span<count)span*=2;
        while(slots<f.items.length+3)slots+=32;
        f.trailSpan=span;f.trailSlots=slots;
    }
    function describe(f,r,p,w){
        const c=f.cfg,u=life(p);
        r.p=point(f,p,w);
        r.width=Math.abs(fx.sizeAt(c,p,u).x);
        r.paint=fx.colorAt(c,p,u);
        r.phase=u;
        r.dead=!!p.afterglow||p.age>=p.life;
    }
    function born(f,p,w){
        const h=track(f);
        // Never consume the particle system's random sequence to select trails.
        const id=++serial,seed=stride(p),chance=((Math.imul(seed^0x9e3779b9,0x9e3779b1))>>>0)/4294967296;
        const r={id,start:0,points:[],distance:0,mark:h.mark,chance,pick:p.u,seed};
        p.trailId=id;h.records.set(id,r);
        if(!f.cfg.trails.mode)reserve(f,0);
        describe(f,r,p,w);
        return r;
    }
    function emitting(r,t){
        return t.ratio>0&&r.chance<t.ratio;
    }
    function retain(f,p){
        const t=f.cfg.trails;
        if(!t?.enabled||t.dieWithParticles||t.mode)return false;
        const r=f.history?.records.get(p.trailId);
        return !!r&&(r.points.length>r.start||(!p.afterglow&&p.age<p.life&&emitting(r,t)));
    }
    function sample(f,r,p,w,now){
        const t=f.cfg.trails;
        const last=r.points.length>r.start?r.points[r.points.length-1]:null;
        const delta=last?len(sub(r.p,last.p)):0;
        if(!emitting(r,t))return;
        if(last&&(delta<1e-8||Math.fround(delta)<Math.fround(t.minVertexDistance)))return;
        if(r.points.length-r.start>=strokeLimit||used>=pointLimit){
            warn(f);
            if(!last)return;
            remove(r);
        }
        r.distance+=delta;
        r.points.push({p:r.p,at:now,d:r.distance});used++;
    }
    function step(f,dt,w){
        const t=f.cfg.trails;
        if(!t?.enabled)return;
        const h=track(f),now=(h.time+=Math.fround(dt)),mark=++h.mark;
        let longest=0;
        for(const p of f.items){
            let r=h.records.get(p.trailId);
            const startWidth=r?.width,startPhase=r?.phase;
            if(!r||r.mark===mark)r=born(f,p,w);
            else{r.mark=mark;describe(f,r,p,w)}
            if(t.mode)continue;
            const keep=fx.value(t.lifetime,r.phase,r.pick)*(t.sizeAffectsLifetime?r.width:1);
            const inverse=p.inverse??Math.fround(1/Math.fround(p.life));
            const duration=keep>0?Math.fround(Math.fround(keep)/inverse):0;
            const before=t.sizeAffectsLifetime?fx.value(t.lifetime,r.phase,r.pick)*(startWidth??r.width):keep;
            const cutoff=before>0?now-Math.fround(Math.fround(before)/inverse):now;
            // Retain the segment straddling the lifetime boundary. The last
            // rendered vertex slides along it as the trail shortens.
            r.cut=now-duration;
            while(r.start<r.points.length){
                const a=r.points[r.start],b=r.points[r.start+1];
                if((b||a).at>=cutoff)break;
                remove(r);
            }
            // The clock keeps sub-step precision, but the time in an
            // individual vertex is a float. Retire before adding the next
            // point so a gap longer than the lifetime cannot form a bridge.
            if((dt>0||f.cfg.live)&&!r.dead)sample(f,r,p,w,Math.fround(now));
            longest=Math.max(longest,r.points.length-r.start);
        }
        for(const [id,r] of h.records){
            if(r.mark===mark)continue;
            used-=r.points.length-r.start;h.records.delete(id);
        }
        if(!t.mode&&f.items.length)reserve(f,longest);
    }
    function stream(f,previous){
        // Live updates carry the particle seed and age. Slot order can change
        // whenever another particle retires. Preserve identity across swaps.
        const bySeed=new Map();
        for(const p of previous){
            const seed=stride(p);
            if(!bySeed.has(seed))bySeed.set(seed,[]);
            bySeed.get(seed).push(p);
        }
        let dt=0;
        for(const p of f.items){
            const group=bySeed.get(stride(p));
            if(!group)continue;
            const i=group.findIndex(q=>q.age<=p.age+1e-6);
            if(i<0)continue;
            const old=group.splice(i,1)[0];
            p.trailId=old.trailId;dt=Math.max(dt,p.age-old.age);
        }
        step(f,dt||(!f.items.length?Math.max(0,S.time.unscaledDeltaTime||0):0),S.particles.space(f));
    }
    function saved(r){
        return {...r,p:copy(r.p),paint:copy(r.paint),start:0,
            points:r.points.slice(r.start).map(x=>({...x,p:copy(x.p)}))};
    }
    function capture(f,ref){
        const old=ref&&ref.$ref?S.get(ref):null;
        const state={$type:'ParticleSystem+Trails',$struct:true,capacity:old?.capacity||0,entries:[]};
        const t=f.cfg.trails;
        let count=0;
        if(t?.enabled&&!t.mode){
            const h=f.history;
            if(h)for(const p of f.items){
                const r=h.records.get(p.trailId);
                state.entries.push(r?saved(r):null);
            }
            state.slots=f.trailSlots||0;state.span=f.trailSpan||0;
            count=state.slots*state.span;
            state.capacity=Math.max(state.capacity,count);
        }
        if(!ref)return state;
        S.write(ref,state);return count;
    }
    function restore(f,state,slots){
        if(!f.cfg.trails?.enabled||f.cfg.trails.mode)return;
        const previous=f.history,entries=state?.entries||[];
        clear(f);
        const h=track(f),w=S.particles.space(f);
        // A particle snapshot does not rewind the system clock.
        h.time=previous?.time||0;
        f.trailSlots=state?.slots||0;f.trailSpan=state?.span||0;
        for(let i=0;i<f.items.length;i++){
            const row=entries[slots?slots[i]:i],p=f.items[i];
            const r=born(f,p,w);
            if(!row)continue;
            const spare=Math.min(strokeLimit,pointLimit-used);
            if(spare<row.points.length)warn(f);
            r.points=row.points.slice(Math.max(0,row.points.length-spare)).map(x=>({...x,p:copy(x.p)}));
            r.cut=row.cut;r.distance=row.distance;
            used+=r.points.length;
        }
    }
    function chains(f,w,fn){
        const h=f.history,t=f.cfg.trails;
        if(!h||!t)return;
        if(t.mode===1){
            const groups=Math.min(t.ribbonCount,f.items.length);
            if(!groups)return;
            const joined=Array.from({length:groups},()=>[]);
            let index=0;
            for(const r of h.records.values())joined[index++%groups].push({p:r.p,r});
            for(const group of joined){
                if(t.attachRibbonsToTransform&&group.length)
                    group.push({p:f.cfg.world||t.worldSpace?w.p:v(),r:group[group.length-1].r,anchor:true});
                if(group.length>1)fn(group,group[0].r);
            }
            return;
        }
        for(const p of f.items){
            const r=h.records.get(p.trailId);
            if(!r||r.start>=r.points.length)continue;
            // The live head tracks the particle on every frame, independently of
            // Min Vertex Distance. History starts after the first simulation tick.
            const last=r.points[r.points.length-1],path=[];
            path.push({p:r.p,d:r.distance+len(sub(r.p,last.p))});
            for(let j=r.points.length-1;j>=r.start;j--){
                const x=r.points[j];
                if(j===r.start&&x.at<r.cut&&j+1<r.points.length){
                    const y=r.points[j+1],u=clamp((r.cut-x.at)/(y.at-x.at));
                    path.push({p:add(x.p,scale(sub(y.p,x.p),u)),d:mix(x.d,y.d,u)});
                }else path.push(x);
            }
            fn(path,r);
        }
    }
    // Filter consecutive projected directions over short edges, then
    // build a bounded miter. Long edges keep a crisp join.
    function form(sides,tangents,along,back,size){
        const last=sides.length-1;
        const raw=sides.slice(),weights=[];
        // Use the system's start size, independent of each particle's
        // animated width. Very small edges next to a jump share its axis.
        const lengths=[];
        let peak=0;
        for(let i=0;i<=last;i++){
            const d=along[i+1]-along[i];
            lengths.push(d);
            if(i&&d<.5*size&&10*d<peak)raw[i]=raw[i-1];
            else peak=d;
            if(i&&lengths[i-1]<.5*size&&10*lengths[i-1]<d)raw[i-1]=raw[i];
            weights.push(clamp(1-.5*d/size,0,.5));
        }
        let m=1;
        for(let i=0;i<=last;i++){
            const a=i?weights[i]:0,b=i<last?weights[i+1]:0;
            const previous=i?sides[i-1]:raw[i],next=i<last?raw[i+1]:raw[i];
            const w=a/(1-a);
            const dir=add(scale(add(scale(previous,w),scale(raw[i],(1-w)/m)),1-b),scale(next,b));
            m=len(dir);
            if(m>1e-7)sides[i]=scale(dir,1/m);
            else m=1;
            tangents[i]=cross(back,sides[i]);
        }
        const result=[sides[0]];
        for(let i=1;i<=last;i++){
            const a=sides[i-1],b=sides[i],d=clamp(dot(a,b),-1,1);
            const edge=clamp(100*(1-d));
            let bend=d<-.999999?a:add(a,scale(sub(scale(add(a,b),1/(1+d)),a),edge));
            const j=Math.max(0,i-2);
            const cap=Math.max(1,Math.min(3,(along[j+1]-along[j])*1.5/size));
            const strength=len(bend);
            if(strength>cap)bend=scale(bend,cap/strength);
            result.push(bend);
        }
        result.push(sides[last]);
        return result;
    }
    // Unity combines particle and module colors as packed Color32 values.
    const byte=x=>Math.round(255*clamp(x));
    function ink(p,age,tail){
        const channel=(x,a,b)=>((1+(((1+byte(a))*byte(x))>>8))*byte(b)>>8)/255;
        return color(channel(p.r,age.r,tail.r),channel(p.g,age.g,tail.g),
            channel(p.b,age.b,tail.b),channel(p.a,age.a,tail.a));
    }
    // A straight, constant-width strip with a single tint and distance UVs
    // has the same interpolants on one quad. Test the whole path, including
    // its direction, so a return stroke or a corner never disappears. Keep
    // the original samples for simulation, GetTrails and BakeTrailsMesh.
    function straight(path,scale){
        if(path.length<3)return false;
        const a=path[0].p,b=path[path.length-1].p;
        const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,d=x*x+y*y+z*z;
        if(!(d>1e-12))return false;
        // Allow integration roundoff up to 0.05 mm in scene space and
        // at most one part in 100,000 of the entire segment.
        const limit=Math.min(d*1e-10,2.5e-9/(scale*scale));
        let previous=0;
        for(let i=1;i<path.length-1;i++){
            const p=path[i].p,u=p.x-a.x,v=p.y-a.y,w=p.z-a.z;
            const fraction=(u*x+v*y+w*z)/d;
            if(fraction<previous||fraction>1)return false;
            const dx=u-x*fraction,dy=v-y*fraction,dz=w-z*fraction;
            if(!(dx*dx+dy*dy+dz*dz<=limit))return false;
            previous=fraction;
        }
        return true;
    }
    function append(n,right,up,map,bake=null,allocatePage=null){
        const f=n.fx,c=f.cfg,t=c.trails,material=n.parts[1];
        if(!f.history||!t||(!bake&&(!t.enabled||!material||material.hidden||material.passDisabled)))return;
        const w=S.world(n),iq=inv(w.q),world=c.world||t.worldSpace;
        const back=unit(cross(up,right)),normal=bake?back:unit(mul(rotate(iq,back),w.s));
        const size=c.scale==='Shape'?v(1,1,1):c.scale==='Local'?n.s:w.s;
        const scaleFactor=Math.cbrt(Math.abs(size.x*size.y*size.z));
        const uv=t.textureScale||[1,1],st=!bake&&(material?.material?.uv||material?.uv)||[1,1,0,0];
        const space=S.particles.space(f);
        const place=world||bake&&!(bake.flags&1)?p=>p:
            bake&&!(bake.flags&2)?p=>rotate(space.q,mul(p,space.s)):p=>add(space.p,rotate(space.q,mul(p,space.s)));
        const local=bake?p=>p:p=>div(rotate(iq,sub(p,w.p)),w.s);
        const camera=S.map[S.doc.camera];
        const eye=bake?.eye||(camera?S.world(camera).p:v());
        const reduce=!bake&&!t.mode&&typeof t.widthOverTrail==='number'&&Array.isArray(t.colorOverTrail)&&
            (t.textureMode===0||t.textureMode===1||t.textureMode===4);
        const stretch=world?1:Math.max(Math.abs(w.s.x),Math.abs(w.s.y),Math.abs(w.s.z));
        let part=null,page=0;
        chains(f,w,(path,owner)=>{
            const sourceCount=path.length;
            if(reduce&&straight(path,stretch))path=[path[0],path[sourceCount-1]];
            const count=path.length;
            const centers=[],along=[0],sides=[],tangents=[];
            let total=0;
            for(let i=0;i<count;i++){
                const p=place(path[i].p);
                if(i){
                    const d=sub(p,centers[i-1]),l=len(d);
                    total+=l;along.push(total);
                    // Project segment endpoints to the view plane. Keep the
                    // depth term for a trail moving toward the camera.
                    const ray=sub(p,eye),depth=-dot(ray,back);
                    const offset=dot(d,back);
                    const vector=depth===0&&offset===0?scale(d,-1):add(scale(d,depth),scale(ray,offset));
                    const side=cross(vector,back),s=len(side)>1e-10?unit(side):null;
                    sides.push(s);
                    tangents.push(s?cross(back,s):null);
                }
                centers.push(p);
            }
            if(!bake&&total<1e-8)return;
            for(let i=count-2;i>=0;i--){
                sides[i]??=sides[i+1]||sides[i-1]||scale(up,-1);
                tangents[i]??=tangents[i+1]||tangents[i-1]||scale(right,-1);
            }
            const faces=form(sides,tangents,along,back,Math.max(1e-6,Math.abs(fx.value(c.size,0,1))*scaleFactor));
            if(!part||part.vertices.length/12+count*2>65534){
                part=allocatePage?allocatePage():{vertices:[],indices:[]};
                part.trail=true;part.texture=material?.texture??null;
                if(bake&&(t.customStreams?t.streams.includes(2):t.generateLightingData))part.tangents=[];
                map.set('particle-trail-'+page++,part);
            }
            if(S.doc.host?.intervals)part.sourceTriangles=(part.sourceTriangles||0)+(sourceCount-1)*2;
            const vertices=part.vertices,indices=part.indices;
            for(let i=0;i<count;i++){
                const node=path[i],r=node.r||owner,center=centers[i];
                const fraction=Math.fround(i*Math.fround(1/(count-1)));
                const u=t.textureMode===2||t.textureMode===3?fraction:total>1e-8?along[i]/total:0;
                const width=fx.value(t.widthOverTrail,u,r.pick)*(t.sizeAffectsWidth?r.width:1)*scaleFactor;
                const half=scale(faces[i],.5*width);
                let col=ink(t.inheritParticleColor?r.paint:color(),fx.tint(t.colorOverLifetime,r.phase,r.pick),
                    fx.tint(t.colorOverTrail,u,r.pick));
                if(!bake&&material?.color)col=times(col,material.color);
                const s=t.textureMode===1?along[i]:t.textureMode===2?fraction:t.textureMode===3?Math.fround(fraction*(count-1)):
                    t.textureMode===4?-(node.d??total-along[i]):u;
                const x=s*uv[0]*st[0]+st[2],base=vertices.length/12;
                if(bake?.indices){
                    const source=bake.indices.get(r.id);
                    const row={...source,size:fx.sizeAt(c,source.p,r.phase),center:node.anchor?centers[i-1]:center,width,
                        fraction:t.mode?x:uv[0]?u/uv[0]:0,
                        next:centers[Math.min(i+1,count-1)],previous:centers[Math.max(i-1,0)]};
                    (part.samples||=[]).push(row,row);
                }
                for(let k=0;k<2;k++){
                    const p=local(k?sub(center,half):add(center,half));
                    const y=(.5+(.5-k)*uv[1])*st[1]+st[3];
                    vertices.push(p.x,p.y,-p.z,normal.x,normal.y,-normal.z,x,y,col.r,col.g,col.b,col.a);
                    if(part.tangents){
                        const a=tangents[Math.min(i,count-2)];
                        part.tangents.push(M.q(a.x,a.y,a.z,1));
                    }
                }
                if(i>0)indices.push(base-2,base-1,base,base-1,base+1,base);
            }
        });
    }
    // BakeMesh packs consecutive particle attributes into up to eight
    // TEXCOORD channels. Write the actual width, including a one-float
    // final channel, so C# can query the layout or read the raw vertex data.
    const texKeys=['uv','uv2','uv3','uv4','uv5','uv6','uv7','uv8'];
    function attributes(streams,row,x,y,paint,id,linear){
        const values=[],p=row.p;
        const vector=a=>values.push(a.x,a.y,a.z);
        const size=row.size;
        const velocity=p.total||p.velocity||v();
        const pair=(a,b)=>{
            const high=byte(linear?M.scalar('GammaToLinearSpace',[a]):a);
            return high+.999*byte(b)/255;
        };
        for(const key of streams){
            if(key<4)continue;
            if(key>=23&&key<=38){
                const axis=(key-23)%4;
                if(key<31){
                    // Independent random channels must not alter the next
                    // emission or the choice of a particle's trail.
                    let seed=stride(p)^(key<27?0:Math.floor(p.age*1000000));
                    for(let j=0;j<=axis;j++){
                        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
                        values.push(seed/4294967296);
                    }
                }else{
                    const data=key<35?p.customRender1:p.customRender2;
                    values.push(data?.x??0);
                    if(axis>0)values.push(data?.y??0);
                    if(axis>1)values.push(data?.z??0);
                    if(axis>2)values.push(data?.w??0);
                }
                continue;
            }
            if(key>=39&&key<=44){
                const noise=key<42?p.noiseSum:p.noiseImpulse,n=(key-39)%3;
                values.push(noise?.x??0);
                if(n>0)values.push(noise?.y??0);
                if(n>1)values.push(noise?.z??0);
                continue;
            }
            switch(key){
                case 4:values.push(x,y);break;
                case 5:{
                    const uv=row.image?.next;
                    if(!uv)values.push(x,y);
                    else values.push(uv[+(id===1||id===2)*2],uv[id<2?3:1]);
                    break;
                }
                case 6:case 7:values.push(0,0);break;
                case 8:values.push(row.image?.blend||0);break;
                case 9:values.push(row.image?.frame||0);break;
                case 10:vector(row.center);break;
                case 11:values.push(id);break;
                case 12:values.push(size.x);break;
                case 13:values.push(size.x,size.y);break;
                case 14:vector(size);break;
                case 15:values.push(p.spin||0);break;
                case 16:values.push(p.spinX||0,p.spinY||0,p.spin||0);break;
                case 17:values.push(p.currentZ??p.angular??0);break;
                case 18:values.push(p.currentX??p.angularX??0,p.currentY??p.angularY??0,p.currentZ??p.angular??0);break;
                case 19:vector(velocity);break;
                case 20:values.push(len(velocity));break;
                case 21:values.push(life(p));break;
                case 22:values.push(p.life?1/p.life:0);break;
                case 45:values.push(row.model||0);break;
                case 46:values.push(row.index);break;
                case 47:{
                    const r=paint.r,g=paint.g,b=paint.b;
                    values.push(pair(r,linear?M.scalar('GammaToLinearSpace',[g]):g),pair(b,paint.a));
                    break;
                }
                case 48:vector(p.axis||v(0,0,1));break;
                case 49:vector(row.next||row.center);break;
                case 50:vector(row.previous||row.center);break;
                case 51:values.push(row.fraction||0);break;
                case 52:values.push(row.width??size.x);break;
            }
        }
        return values;
    }
    function extraUV(mesh,values){
        const length=Math.min(32,values.length);
        for(let j=0;j<length;j+=4){
            const key=texKeys[j/4],width=Math.min(length-j,4);
            if(!mesh[key].length)mesh.layout.push([4+j/4,0,width,0]);
            const u=values[j],a=values[j+1]??0,b=values[j+2];
            mesh[key].push(width<3?v2(u,a):width===3?v(u,a,b):M.q(u,a,b,values[j+3]));
        }
    }
    // Each RFloat texel is a 32-bit vertex word. Keep the packed Color32
    // bits intact, including words which would otherwise be NaN floats.
    // Index textures use numeric floats, with the optional second channel
    // identifying the particle sharing the local index buffer.
    function textureWriter(args,map,stride,flags,billboard,trails,capacity){
        const compact=!!(flags&8)&&!trails,paired=!!(flags&16);
        const first=args[0],second=args[1]?.$ref?args[1]:null;
        let vertices=0,count=0;
        for(const data of map.values()){
            count+=data.indices.length;
            const size=data.vertices.length/12;
            if(!compact)vertices+=size;
            else if(billboard)vertices+=size/4;
            else for(let j=0;j<size;j++)if(data.samples[j].first===j)vertices++;
        }
        if(!vertices||!count)return null;
        // The player grows each target independently, in blocks of whole
        // records. One extra column and row are reserved even on exact
        // division. Grow at equality so the allocation retains a spare slot.
        const plan=(ref,elements,width,block,format)=>{
            const old=S.get(ref);
            if(old?.data&&!old.$dead&&old.width%width===0&&old.width*old.height>elements*width)
                return [old,old.width,old.height,format];
            const slots=Math.ceil(Math.max(elements,capacity)/block)*block;
            const columns=Math.floor(Math.sqrt(slots/width))+1;
            return [old,columns*width,Math.floor(slots/columns)+1,format];
        };
        const textures=[plan(first,vertices,stride,64,18)];
        if(second)textures.push(plan(second,count,1,trails?256:128,paired?19:18));
        const [vtex,itex]=S.pixels.outputs(textures);
        let at=0,next=0;
        function word(x){vtex.view.setFloat32(at,x,true);at+=4}
        function vector(p){word(p.x);word(p.y);word(p.z)}
        function rgba(c){
            const value=byte(c.r)|byte(c.g)<<8|byte(c.b)<<16|byte(c.a)<<24;
            vtex.view.setUint32(at,value,true);at+=4;
        }
        function index(i,owner){
            itex.view.setFloat32(next,i,true);next+=4;
            if(paired){itex.view.setFloat32(next,owner,true);next+=4}
        }
        function triangles(data,base){
            if(!itex)return;
            const ii=data.indices;
            // A billboard instance needs just one shared six-index quad.
            // Don't expose the unused tail of the renderer's allocation.
            if(compact&&billboard&&base)return;
            const end=compact&&billboard?6:ii.length;
            for(let j=0;j<end;j+=3){
                const x=ii[j],y=ii[j+2],z=ii[j+1];
                if(!paired){index(base+x);index(base+y);index(base+z);continue}
                if(billboard){
                    const start=x-x%4,owner=(base+start)/4;
                    if(j%6){index(2,owner);index(3,owner);index(0,owner)}
                    else{index(0,owner);index(1,owner);index(2,owner)}
                }else{
                    const row=data.samples[x],offset=row.first??-base;
                    index(x-offset,row.index);index(y-offset,row.index);index(z-offset,row.index);
                }
            }
        }
        function finish(){
            S.pixels.apply(vtex,false,false);
            if(itex)S.pixels.apply(itex,false,false);
            S.write(first,vtex);if(second)S.write(second,itex);
            return count;
        }
        return {compact,word,vector,rgba,triangles,finish};
    }
    function bake(n,trails,args,texture=false){
        const mesh=texture?null:args[0],model=n.fx.cfg.mode==='Mesh';
        if(!texture&&mesh?.$type!=='Mesh')throw S.exception('Expected a writable mesh','System.ArgumentNullException');
        const argc=texture&&args[1]?.$ref?2:1,explicit=args.length===argc+2;
        if(texture&&argc===1&&model)
            throw S.exception('Baking mesh particles to texture requires supplying an indices texture','System.InvalidOperationException');
        const camera=(explicit?args[argc]:S.cameras.main())?.$node;
        if(!camera)throw S.exception('Expected a camera for particle baking','System.ArgumentNullException');
        const flags=args[args.length-1]|0,w=S.particles.space(n.fx),view=S.cameras.motion(camera);
        if(mesh)S.meshes.call('Mesh','Clear',mesh,[0]);
        const right=rotate(view.q,v(1)),up=rotate(view.q,v(0,1));
        const c=n.fx.cfg,t=c.trails;
        const place=c.world||!(flags&1)?p=>p:flags&2?
            p=>add(w.p,rotate(w.q,mul(w.s,p))):p=>rotate(w.q,mul(w.s,p));
        const state=trails?t:c;
        const streams=state?.customStreams?state.streams:null;
        const normals=streams?streams.includes(1):!trails||t?.generateLightingData;
        const coords=!streams||streams.includes(4),colors=!streams||streams.includes(3);
        const tangents=streams?streams.includes(2):trails&&t?.generateLightingData;
        const extra=streams?.some(x=>x>4);
        const reverse=!trails&&!model;
        const samples=extra||texture&&!reverse&&!!(flags&24);
        const indices=samples?new Map(n.fx.items.map((p,i)=>[trails?p.trailId:p,{p,index:i}])):null;
        const request={flags,eye:view.p,camera,place,indices,tangents};
        const map=trails?new Map():S.particles.faces(n,right,up,request);
        if(trails)append(n,right,up,map,request);
        const linear=c.applyActiveColorSpace!==false&&(S.doc.linearPasses||S.doc.host?.quality?.activeColorSpace===1);
        const channel=(a,alpha=false)=>{
            const x=Math.round(255*clamp(a))/255;
            return linear&&!alpha?Math.round(255*M.scalar('GammaToLinearSpace',[x]))/255:x;
        };
        let writer=null;
        if(texture){
            const data=map.values().next().value;
            if(!data?.vertices.length)return 0;
            const size=extra?attributes(streams,data.samples[0],0,0,color(),0,linear).length:coords?2:0;
            const stride=3+(normals?3:0)+(tangents?4:0)+(colors?1:0)+size;
            writer=textureWriter(args,map,stride,flags,reverse,trails,n.fx.highWater||0);
            if(!writer)return 0;
        }else{
            mesh.layout=[];
            if(map.size){
                mesh.layout.push([0,0,3,0]);
                if(normals)mesh.layout.push([1,0,3,0]);
                if(tangents)mesh.layout.push([2,0,4,0]);
                if(colors)mesh.layout.push([3,2,4,0]);
                if(!extra&&coords)mesh.layout.push([4,0,2,0]);
            }
        }
        let base=0;
        for(const data of map.values()){
            const arr=data.vertices;
            for(let j=0;j<arr.length/12;j++){
                if(writer?.compact&&(reverse?j%4:j!==data.samples[j].first))continue;
                const i=(reverse?j^3:j)*12;
                let p=v(arr[i],arr[i+1],-arr[i+2]);
                if(!trails&&model)p=place(p);
                if(writer)writer.vector(p);else mesh.vertices.push(p);
                if(normals){
                    let normal=v(arr[i+3],arr[i+4],-arr[i+5]);
                    if(!trails&&model&&(flags&1))normal=unit(rotate(w.q,div(normal,w.s)));
                    if(writer)writer.vector(normal);else mesh.normals.push(normal);
                }
                if(data.tangents){
                    const a=data.tangents[j];
                    if(writer){writer.vector(a);writer.word(a.w)}
                    else mesh.tangents.push(a);
                }
                if(colors){
                    const rgba=color(channel(arr[i+8]),channel(arr[i+9]),channel(arr[i+10]),channel(arr[i+11],true));
                    if(writer)writer.rgba(rgba);else mesh.colors.push(rgba);
                }
                if(extra){
                    const row=data.samples[j],tint=color(arr[i+8],arr[i+9],arr[i+10],arr[i+11]);
                    const values=attributes(streams,row,arr[i+6],arr[i+7],tint,trails?base+j:reverse?j%4:j-row.first,linear);
                    if(writer)for(const value of values)writer.word(value);
                    else extraUV(mesh,values);
                }else if(coords){
                    if(writer){writer.word(arr[i+6]);writer.word(arr[i+7])}
                    else mesh.uv.push(v2(arr[i+6],arr[i+7]));
                }
            }
            const ii=data.indices;
            if(writer)writer.triangles(data,base);
            else for(let i=0;i<ii.length;i+=3)mesh.parts[0].indices.push(base+ii[i],base+ii[i+2],base+ii[i+1]);
            base+=arr.length/12;
        }
        if(writer)return writer.finish();
        mesh.vertexCount=mesh.vertices.length;
        S.meshes.measure(mesh);S.meshes.dirty(mesh,true);
    }
    // Flag-based APIs use a representative stream for each group. A
    // request adds an entire group only when its leader is absent.
    const groups=[[0],[1],[2],[3],[4],[5,8,9],[10,11],[14],[16],[19],[21,22],[34],[38],[25,27]];
    function flags(c,op,mask){
        const list=(c.streams||[0,1,3,4]).slice();
        let found=0;
        for(let i=0;i<groups.length;i++){
            const bit=1<<i,group=groups[i];
            if(!(mask&bit))continue;
            if(list.includes(group[0]))found|=bit;
            if(op==='EnableVertexStreams'&&!(found&bit))list.push(...group);
            if(op==='DisableVertexStreams'){
                // The old random flag removes StableRandomXYZW rather
                // than the StableRandomXYZ stream it tests and enables.
                for(const key of group){
                    const index=list.indexOf(key===25?26:key);
                    if(index>=0)list.splice(index,1);
                }
            }
        }
        if(op==='GetEnabledVertexStreams')return found;
        if(op==='AreVertexStreamsEnabled')return +(found===mask);
        c.streams=list;c.customStreams=true;
    }
    function renderer(n,name,args){
        const a=args[0],t=settings(n.fx);
        switch(name){
            case 'get_trailMaterial':return n.parts[1]&&!n.parts[1].hidden?S.visual.getMaterial(n.parts[1],false):null;
            case 'set_trailMaterial':{
                if(!a&&!n.parts[1])return;
                const part=n.parts[1]||{color:color(1,1,1,1),transparent:true};
                if(!a){
                    part.hidden=true;
                    if(part.material)part.material.users.delete(part);
                    part.material=null;
                    return;
                }
                part.hidden=false;
                n.parts[1]=part;
                if(n.paintParts)n.paintParts[1]=part;
                S.visual.setMaterial(part,a,false);return;
            }
            case 'BakeMesh':case 'BakeTrailsMesh':return bake(n,name==='BakeTrailsMesh',args);
            case 'BakeTexture':case 'BakeTrailsTexture':return bake(n,name==='BakeTrailsTexture',args,true);
            case 'EnableVertexStreams':case 'DisableVertexStreams':
            case 'GetEnabledVertexStreams':case 'AreVertexStreamsEnabled':
                return flags(n.fx.cfg,name,a);
            case 'get_activeVertexStreamsCount':case 'get_activeTrailVertexStreamsCount':
            case 'SetActiveVertexStreams':case 'GetActiveVertexStreams':
            case 'SetActiveTrailVertexStreams':case 'GetActiveTrailVertexStreams':{
                const state=name.includes('Trail')?t:n.fx.cfg;
                const streams=state.streams||[0,1,3,4];
                // The native API reserves a position entry even if the
                // list omits it. With other streams present it exposes
                // the stream enum's end marker in that slot (Unity 6.7).
                const extra=!streams.includes(0)&&!streams.includes(53);
                if(name.startsWith('get_'))return streams.length+Number(extra);
                if(!Array.isArray(a))throw S.exception('Expected a stream list','System.ArgumentNullException');
                if(name[0]==='S'){state.streams=a.slice();state.customStreams=true}
                else{
                    a.length=0;
                    for(const stream of streams)a.push(stream);
                    if(extra)a.push(streams.length?53:0);
                }
                return;
            }
        }
    }
    return {settings,option,born,retain,step,clear,stream,capture,restore,renderer,append};
}
