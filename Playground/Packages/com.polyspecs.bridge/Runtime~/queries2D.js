// 2D casts and distance queries operate on convex pieces from the same
// geometry snapshot as raycasts. Hull points preserve their source pair for
// the two witness points, including off-centre casts and rounded targets.
function polyQueries2D(M,S){
    const P=S.physics,{v,v2,rad,deg,clamp,copy,euler}=M,skin=S.doc.skin2D??.01;
    const length=p=>Math.hypot(p.x,p.y);
    const dot=(a,b)=>a.x*b.x+a.y*b.y;
    const point=(a,b,t=1)=>v2(a.x+b.x*t,a.y+b.y*t);
    const minus=(a,b)=>v2(a.x-b.x,a.y-b.y);
    const scale=(p,x)=>v2(p.x*x,p.y*x);
    const unit=p=>{const d=length(p);return d>1e-10?scale(p,1/d):v2()};
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const at=(a,b,t)=>point(a,minus(b,a),t);
    const emptyHit=()=>S.zero('RaycastHit2D');
    const shapeCache=new WeakMap(),leafCache=new WeakMap();
    function part(p,margin){
        let item=leafCache.get(p);
        if(!item){
            item={points:p.points,r:p.kind<2?p.padding:margin+(p.padding||0)};
            leafCache.set(p,item);
        }
        return item;
    }
    // A tilemap can own thousands of convex pieces. Its outer bounds only
    // reject a cast outside the map. Visit the cells intersecting the swept
    // bounds in the same order used by a full traversal, including ties.
    function candidatesIn(b,x,y,u,w,margin){
        if(!b.tree||b.custom)return parts(b);
        const found=[],radius=b.source.skin2D??skin;
        const pad=Math.max(margin,skin*.5)+1e-8;
        x-=pad;y-=pad;u+=pad;w+=pad;
        function intersects(p){
            return p.max.x>=x&&p.max.y>=y&&p.min.x<=u&&p.min.y<=w;
        }
        function visit(t){
            if(!intersects(t))return;
            if(t.parts){
                for(const cell of t.parts)if(intersects(cell))found.push(part(cell,radius));
            }else{visit(t.left);visit(t.right)}
        }
        visit(b.tree);
        return found;
    }
    function pieces(b){
        if(shapeCache.has(b))return shapeCache.get(b);
        const out=[],margin=b.source.skin2D??(b.n?skin:P.simulation.defaultContactOffset);
        if(b.tree){
            function visit(t){
                if(t.parts)for(const p of t.parts)out.push(part(p,margin));
                else{visit(t.left);visit(t.right)}
            }
            visit(b.tree);
        }else if(b.round)out.push({points:b.span?[b.a,b.b]:[b.center],r:b.r});
        else{
            const x=scale(b.axis[0],b.half.x),y=scale(b.axis[1],b.half.y);
            const l=minus(b.center,x),h=point(b.center,x);
            out.push({points:[minus(l,y),minus(h,y),point(h,y),point(l,y)],r:margin+(b.source.edge||0)});
        }
        shapeCache.set(b,out);return out;
    }
    function hull(a,b){
        const sorted=[];
        for(const x of a.points)for(const y of b.points)
            sorted.push({x:y.x-x.x,y:y.y-x.y,a:x,b:y});
        if(sorted.length===1)return sorted;
        sorted.sort((u,w)=>u.x-w.x||u.y-w.y);
        const half=(start,end,step)=>{
            const out=[];
            for(let i=start;i!==end;i+=step){
                const p=sorted[i];
                while(out.length>1&&cross(out[out.length-2],out[out.length-1],p)<=1e-11)out.pop();
                out.push(p);
            }
            out.pop();return out;
        };
        return half(0,sorted.length,1).concat(half(sorted.length-1,-1,-1));
    }
    function separation(h,offset,a,b,initialCast=false){
        let inside=h.length>=3,best=Infinity,i0=0,t0=0,delta;
        for(let i=0;i<h.length;i++){
            const p=h[i],q=h[(i+1)%h.length],e=minus(q,p),d=minus(offset,p);
            if(inside&&cross(p,q,offset)<0)inside=false;
            const t=clamp(dot(e,d)/(dot(e,e)||1)),f=point(d,e,-t),s=dot(f,f);
            // The first reference face wins an equal-depth polygon cast
            // starting inside another polygon. Box2D starts on the +X
            // face of the moving box. Keep segment and disk ties separate.
            if(initialCast&&a.points.length>2&&b.points.length>2&&Math.abs(best-s)<1e-10){
                const edge=minus(a.points[1],a.points[0]),bias=dot(minus(f,delta),edge);
                if(bias<0||bias===0&&f.y<=delta.y)continue;
            }else if(s>=best)continue;
            best=s;delta=f;t0=t;i0=i;
        }
        const p=h[i0],q=h[(i0+1)%h.length],radius=a.r+b.r;
        const len=Math.sqrt(best),distance=(inside?-len:len)-radius;
        let n=len>1e-8?scale(delta,(inside?-1:1)/len):unit(v2(q.y-p.y,p.x-q.x));
        if(length(n)<.5)n=v2(1,0);
        const pointA=point(point(at(p.a,q.a,t0),offset),n,-a.r),pointB=point(at(p.b,q.b,t0),n,b.r);
        return {$struct:true,$type:'ColliderDistance2D',pointA,pointB,distance,normal:distance<0?scale(n,-1):n,
            isValid:1,isOverlapped:+(distance<0),axis:n};
    }
    // Particles solve the first time of impact and apply the position
    // correction of a single moving body. Keep this distinct from query
    // casts, whose output is rounded to the public hit centroids.
    function particleTOI(h,a,b,offset,dir,limit,radius,contact){
        const goal=radius-a.r-b.r,slop=skin*.5,tol=slop*.25;
        // Both shapes translate, without rotating, within a substep.
        // Separation on each witness plane is therefore linear in time.
        let t=0;
        for(let pass=0;pass<20;pass++){
            const gap=contact.distance-goal;
            if(gap<=tol+1e-8){
                const push=.2*clamp(-contact.distance-slop,0,20*skin);
                return {distance:t,normal:contact.axis,pointA:contact.pointA,pointB:contact.pointB,push};
            }
            const speed=-dot(dir,contact.axis);
            if(speed<1e-9||gap-speed*(limit-t)>tol)return null;
            const remaining=limit-t;
            let dt=gap/speed;
            if(gap-speed*remaining>=-tol)dt=remaining;
            else if(Math.abs(gap-speed*remaining*.5)<tol)dt=remaining*.5;
            if(dt<1e-10)return null;
            t+=dt;
            contact=separation(h,point(offset,dir,t),a,b);
        }
        return null;
    }
    // Ray against the rounded difference hull. Test offset edges and their
    // circular joins separately, without stepping or sampling the path.
    function sweep(a,b,offset,dir,maxDistance,particle=false){
        const h=hull(a,b),radius=Math.max(skin*.5,a.r+b.r-skin*1.5);
        const initial=separation(h,offset,a,b,!particle);
        if(particle)return particleTOI(h,a,b,offset,dir,maxDistance,radius,initial);
        let best=Infinity;
        if(initial.distance<=radius-a.r-b.r+1e-8)best=0;
        else for(let i=0;i<h.length;i++){
            const p=h[i],q=h[(i+1)%h.length],rel=minus(offset,p);
            const along=dot(rel,dir),disc=along*along-dot(rel,rel)+radius*radius;
            if(along<=0&&disc>=0){
                const root=-along-Math.sqrt(disc);
                if(root>=0&&root<best)best=root;
            }
            if(h.length===1)continue;
            const edge=minus(q,p),normal=unit(v2(edge.y,-edge.x)),speed=dot(dir,normal);
            if(speed>=-1e-10)continue;
            const t=(radius-dot(rel,normal))/speed;
            if(t<0||t>=best)continue;
            const proj=dot(point(rel,dir,t),edge);
            if(proj>=-1e-9&&proj<=dot(edge,edge)+1e-9)best=t;
        }
        if(!Number.isFinite(best))return null;
        // Box2D's finite sweep accepts the endpoint itself when its
        // separation is within one quarter of linear slop on either side
        // of the target. An exact infinite ray test alone loses ground
        // contacts just before landing on a flat surface.
        if(best>0&&Number.isFinite(maxDistance)&&maxDistance<3e38){
            const tolerance=skin*.125;
            const approach=-dot(dir,initial.axis);
            if(approach>0&&Math.abs(best-maxDistance)*approach<=tolerance+1e-8){
                const end=separation(h,point(offset,dir,maxDistance),a,b);
                if(dot(dir,end.axis)<0&&Math.abs(end.distance+a.r+b.r-radius)<=tolerance)
                    return {distance:maxDistance,pointA:end.pointA,pointB:end.pointB,normal:end.axis};
            }
        }
        if(best>maxDistance+1e-8)return null;
        // Unity can return the last safe approach point on a rounded
        // corner. Advance on separating planes up to its contact tolerance.
        let hit=initial,t=0;
        for(let i=0;i<20&&t<best;i++){
            const gap=hit.distance+a.r+b.r-radius;
            if(gap<=skin*.125)break;
            const speed=-dot(dir,hit.axis);
            t=speed<=1e-8?best:Math.min(best,t+gap/speed);
            hit=separation(h,point(offset,dir,t),a,b);
        }
        return {distance:t,pointA:hit.pointA,pointB:hit.pointB,normal:hit.axis};
    }
    // A separating vertex is a unique witness, but parallel faces have
    // an interval of valid witnesses. Unity returns the middle of the
    // clipped contact manifold. Interpolating two unrelated support
    // vertices instead makes a sliding contact drift along the surface.
    function faceWitness(a,b,offset,dir,hit,witness){
        if(a.points.length<2||b.points.length<2)return witness;
        const n=hit.normal,t=v2(-n.y,n.x);
        function support(points,sign,shift){
            let limit=-Infinity,lo,hi;
            for(const p of points){
                const projection=sign*dot(p,n);
                if(projection>limit+1e-8){
                    limit=projection;
                    lo=hi=dot(p,t)+shift;
                }else if(projection>=limit-1e-8){
                    const x=dot(p,t)+shift;
                    lo=Math.min(lo,x);hi=Math.max(hi,x);
                }
            }
            return hi>lo+1e-8?[lo,hi]:null;
        }
        const from=support(a.points,-1,dot(offset,t)+dot(dir,t)*hit.distance);
        if(!from)return witness;
        const to=support(b.points,1,0);
        if(!to)return witness;
        // Polygon clipping expands the reference edge by both margins.
        // Capsules and edges clip their centre segments directly.
        const margin=a.points.length>2&&b.points.length>2?a.r+b.r:0;
        const lo=Math.max(from[0]-margin,to[0]),hi=Math.min(from[1]+margin,to[1]);
        return lo<hi?point(witness,t,(lo+hi)*.5-dot(witness,t)):witness;
    }
    function within(x,lo,hi,outside){
        const inside=x>=Math.min(lo,hi)&&x<=Math.max(lo,hi);
        return outside?!inside:inside;
    }
    function filterName(f,k,arg){
        if(k==='Trigger')return !!arg.shape.trigger&&!f.useTriggers;
        if(k==='LayerMask')return !!f.useLayerMask&&!(f.layerMask&(1<<arg.$node.layer));
        if(k==='Depth')return !!f.useDepth&&!within(S.world(arg.$node).p.z,f.minDepth,f.maxDepth,f.useOutsideDepth);
        if(!f.useNormalAngle)return false;
        const angle=typeof arg==='number'?arg:Math.atan2(arg.y,arg.x)*deg;
        return !within((angle%360+360)%360,f.minNormalAngle,f.maxNormalAngle,f.useOutsideNormalAngle);
    }
    function filter(layers=-1,low=-Infinity,high=Infinity){
        return {$type:'ContactFilter2D',$struct:true,useTriggers:S.doc.queriesHitTriggers2D!==false,
            layerMask:layers,useLayerMask:layers!==-1,minDepth:low,maxDepth:high,useDepth:low!==-Infinity||high!==Infinity,
            minNormalAngle:0,maxNormalAngle:359.9999};
    }
    function filterCall(f,name,a,b){
        if(name==='get_noFilter'||name==='NoFilter')return {...filter(),useTriggers:1};
        if(name==='get_isFiltering')return +!!(!f.useTriggers||f.useDepth||f.useLayerMask||f.useNormalAngle);
        if(name.startsWith('IsFiltering'))return +filterName(f,name.slice(11),a);
        if(name.startsWith('Clear')){f['use'+name.slice(5)]=0;return}
        if(name==='SetLayerMask'){f.useLayerMask=1;f.layerMask=a;return}
        const key=name.slice(3);
        if(key==='NormalAngle'){a=clamp(a,0,359.9999);b=clamp(b,0,359.9999)}
        f['use'+key]=1;f['min'+key]=Math.min(a,b);f['max'+key]=Math.max(a,b);
    }
    const accepted=(item,f)=>!filterName(f,'Trigger',item)&&!filterName(f,'LayerMask',item)&&!filterName(f,'Depth',item);
    const mask=f=>f.useLayerMask?f.layerMask:-1;
    function output(buffer,items,flags){
        if(!buffer)return 0;
        if(flags&1){buffer.length=0;buffer.$version=(buffer.$version||0)+1;for(const x of items)buffer.push(x);return items.length}
        const size=Math.min(buffer.length,items.length);
        for(let i=0;i<size;i++)buffer[i]=items[i];
        return size;
    }
    // Unity can move a query shape independently of its Transform
    // only when the shape belongs to a Rigidbody2D (including static).
    function requireBody(obj,operation){
        if(obj?.shape&&!P.owner(obj.$node,true))
            throw S.exception('Cannot perform a Collider '+operation+
                (operation==='Cast'?' from':' at')+' a specific position and angle if the Collider is not attached to a Rigidbody2D.',
                'System.InvalidOperationException');
    }
    function gap(a,b,pa,ra,pb,rb){
        if(!a||!b)throw S.exception('Collider cannot be null.','System.ArgumentNullException');
        if(a===b)throw S.exception('Cannot calculate the distance between the same collider.','System.ArgumentException');
        if(!pa&&!a.shape&&b.shape&&P.owner(b.$node,true)===a.$node)
            throw S.exception('The collider cannot be attached to the Rigidbody2D being searched.','System.ArgumentException');
        if(pa){requireBody(a,'Distance');requireBody(b,'Distance')}
        const index=a.shape&&b.shape?null:P.planarIndex();
        return distance(sources(a,pa,ra,null,true,index),sources(b,pb,rb,null,true,index));
    }
    function sources(obj,position,rotation,selected,includeTriggers=true,index=null){
        let src;
        if(obj.shape){
            const b=P.shape(obj.$node,obj.shape);
            src=b.empty?[]:[b];
        }else src=P.planarSources(index||P.planarIndex(),obj.$node);
        if(selected||!includeTriggers)src=src.filter(b=>(!selected||b.source.component===selected)&&(includeTriggers||!b.source.trigger));
        if(position){
            const w=P.pose(obj.$node,true,src[0]?.owner),a=rotation*rad-2*Math.atan2(w.q.z,w.q.w),c=Math.cos(a),s=Math.sin(a);
            const rotate=p=>{
                const x=p.x-w.p.x,y=p.y-w.p.y;
                return v2(position.x+c*x-s*y,position.y+s*x+c*y);
            };
            src=src.map(b=>({...b,center:rotate(b.center),custom:pieces(b).map(p=>({r:p.r,points:p.points.map(rotate)}))}));
        }
        return src;
    }
    const parts=b=>b.custom||pieces(b);
    function distance(a,b){
        let best=null;
        for(const first of a)for(const second of b)for(const u of parts(first))for(const w of parts(second)){
            const result=separation(hull(u,w),v2(),u,w);
            if(!best||result.distance<best.distance)best=result;
        }
        return best||{$struct:true,$type:'ColliderDistance2D',pointA:v2(),pointB:v2(),distance:0,normal:v2(),isValid:0,isOverlapped:0};
    }
    function scan(src,offset,direction,limit,f,siblings=true,slide=false,candidates=null,perShape=false,index=null){
        const dir=direction&&unit(direction);
        const found=[];
        if(dir&&(length(dir)<.5||limit<0))return found;
        let x=Infinity,y=Infinity,x1=-Infinity,y1=-Infinity;
        for(const b of src)for(const a of parts(b))for(const p of a.points){
            x=Math.min(x,p.x+offset.x-a.r);x1=Math.max(x1,p.x+offset.x+a.r);
            y=Math.min(y,p.y+offset.y-a.r);y1=Math.max(y1,p.y+offset.y+a.r);
        }
        if(dir){
            const dx=dir.x?dir.x*limit:0,dy=dir.y?dir.y*limit:0;
            x+=Math.min(0,dx);y+=Math.min(0,dy);x1+=Math.max(0,dx);y1+=Math.max(0,dy);
        }
        const layers=mask(f);
        const boxes=candidates||(index||S.spatialRead?
            P.planarCandidates(index||P.planarIndex(),x,y,x1,y1):P.all(true,layers));
        for(const box of boxes){
            if(!candidates&&!(layers&(1<<box.n.layer)))continue;
            const item=box.source.component;
            if(!accepted(item,f))continue;
            const margin=(box.source.skin2D??skin)+(box.source.edge||0);
            if(box.max.x+margin<x||box.max.y+margin<y||box.min.x-margin>x1||box.min.y-margin>y1)continue;
            const targets=candidatesIn(box,x,y,x1,y1,margin);
            if(!targets.length)continue;
            let closest=null;
            for(const b of src){
                if(b.source===box.source||siblings&&b.owner&&b.owner===box.owner)continue;
                if(slide&&b.n&&!P.allowed(b,box))continue;
                for(const a of parts(b))for(const target of targets){
                    if(!dir){
                        if(separation(hull(a,target),offset,a,target).distance<=1e-8)closest=item;
                        continue;
                    }
                    // The contact tolerance applies at the caller's endpoint,
                    // not at the current best hit on a different child edge.
                    const h=sweep(a,target,offset,dir,limit,!!candidates);
                    if(!h||filterName(f,'NormalAngle',h.normal)||slide&&dot(dir,h.normal)>=-1e-8)continue;
                    // Suppress origin hits per convex piece. A collider
                    // with a disjoint second path can still be hit later.
                    if(!h.distance&&!slide&&!candidates&&S.doc.queriesStartInColliders===false)continue;
                    if(!closest||h.distance<closest.distance){
                        // The public hit reports travel between the two
                        // single-precision centroids. Keep the sweep and
                        // slide solver in their original precision.
                        const start=point(b.center,offset),fraction=limit===Infinity?h.distance:limit>0?h.distance/limit:0;
                        const center=point(start,dir,h.distance),round=Math.fround;
                        let centroid=center,distance=h.distance,witness=at(h.pointA,h.pointB,.5);
                        if(!slide&&!candidates){
                            // Interpolate between the original sweep endpoints.
                            // Converting distance to a direction offset first
                            // loses the rounding of each weighted endpoint.
                            const f=round(fraction),u=round(1-f);
                            const weighted=(p,d,x)=>limit<3e38?
                                round(round(round(p)*u)+round(round(p+round(d*limit))*f)):round(x);
                            centroid=v2(weighted(start.x,dir.x,center.x),weighted(start.y,dir.y,center.y));
                            distance=round(Math.hypot(centroid.x-round(start.x),centroid.y-round(start.y)));
                            const contact=(a,b,x,y)=>round(.5*(round(a+(x-y))+round(b)));
                            witness=v2(contact(h.pointA.x,h.pointB.x,centroid.x,center.x),contact(h.pointA.y,h.pointB.y,centroid.y,center.y));
                            witness=faceWitness(a,target,offset,dir,h,witness);
                        }
                        closest={$type:'RaycastHit2D',$struct:true,normal:h.normal,point:witness,centroid,distance,
                            fraction,collider:item,rigidbody:S.component(box.owner,'Rigidbody2D'),
                            transform:S.component(box.owner||box.n,'Transform')};
                        if(candidates)closest.push=h.push;
                    }
                }
                // Rigidbody2D.Cast can hit one object with several attached
                // colliders. Keep one nearest witness for each collider pair.
                if(perShape&&closest){found.push(closest);closest=null}
            }
            if(closest)found.push(closest);
        }
        return found.sort(dir?(a,b)=>a.distance-b.distance:(a,b)=>S.world(a.$node).p.z-S.world(b.$node).p.z);
    }
    function intersection(name,args,flags){
        const ray=args[0],legacy=Array.isArray(args[1]);
        const buffer=legacy?args[1]:Array.isArray(args[2])?args[2]:null;
        const limit=args[legacy?2:1]??Infinity,mask=args[buffer?3:2]??-5,hits=[];
        const o=ray.origin,d=ray.direction,len=Math.hypot(d.x,d.y,d.z);
        const planar=Math.hypot(d.x,d.y);
        if(Math.abs(d.z)>1e-10&&len>1e-10&&limit>0){
            for(const b of P.planarRay(o,d,(limit+1e-7)/len,mask)){
                if(!(mask&(1<<b.n.layer)))continue;
                if(b.source.trigger&&S.doc.queriesHitTriggers2D===false)continue;
                // A 3D ray meets each 2D collider at its actual Z plane.
                // The centroid and normal describe the projected XY cast.
                const t=(S.world(b.n).p.z-o.z)/d.z,distance=len*t;
                if(t<=0||distance>limit+1e-7)continue;
                const at=v2(o.x+d.x*t,o.y+d.y*t);
                if(!P.overlapPoint(b.n,b.source,at))continue;
                const origin=v2(o.x,o.y);
                const cast=planar>1e-9?P.cast({origin,direction:v2(d.x,d.y)},t*planar+1e-6,
                    mask,0,true,-Infinity,Infinity,[b],true)[0]:null;
                hits.push({$struct:true,$type:'RaycastHit2D',point:at,centroid:cast?.point||origin,
                    normal:cast?.normal||v2(),distance,fraction:limit===Infinity?distance:distance/limit,
                    collider:b.source.component,rigidbody:S.component(b.owner,'Rigidbody2D'),
                    transform:S.component(b.owner||b.n,'Transform')});
            }
            hits.sort((a,b)=>a.distance-b.distance);
        }
        if(buffer)return output(buffer,hits,flags);
        return name.endsWith('All')?hits:hits[0]||emptyHit();
    }
    function query(name,args,flags,scene=false){
        if(name.startsWith('GetRayIntersection'))return intersection(name,args,flags);
        const overlap=name.startsWith('Overlap'),line=name.startsWith('Linecast'),ray=line||name.startsWith('Raycast');
        const box=name.includes('Box'),cap=name.includes('Capsule'),area=name.includes('Area'),pt=name.includes('Point');
        let p=args[0],i=pt?1:cap?4:box?3:2,size=args[1],rotation=cap?args[3]:box?args[2]:0;
        if(area){p=at(args[0],args[1],.5);size=v2(Math.abs(args[0].x-args[1].x),Math.abs(args[0].y-args[1].y))}
        const direction=overlap?null:line?minus(args[1],p):ray?args[1]:args[i++];
        // PhysicsScene2D puts distance ahead of filter/buffer. The static
        // Physics2D overloads place it after them.
        const early=scene&&!overlap&&!line,reach=early?args[i++]??Infinity:0;
        const custom=args[i]?.$type==='ContactFilter2D';
        const f=custom?args[i++]:null;
        const buffer=Array.isArray(args[i])?args[i++]:null;
        const distance=overlap?0:line?length(direction):early?reach:args[i++]??Infinity;
        const check=f||filter(args[i]??-5,args[i+1],args[i+2]);
        let hits=[];
        if(ray){
            hits=P.cast({origin:p,direction},distance,mask(check),check.useTriggers?2:1,true)
                .filter(h=>accepted(h.collider,check)&&!filterName(check,'NormalAngle',h.normal));
            if(line)for(const hit of hits){
                const f=Math.fround,t=f(hit.fraction);
                const x=f(p.x+direction.x*t),y=f(p.y+direction.y*t);
                hit.point=v2(x,y);hit.centroid=v2(x,y);
            }
        }else if(pt){
            // Point queries exclude the contact margin, including the
            // ContactFilter2D overload that writes into a supplied buffer.
            hits=P.overlap(p,0,mask(check),check.useTriggers?2:1,true).filter(c=>accepted(c,check));
        }else{
            const round=!box&&!area&&!cap,r=size;
            const raw={size:round?v(r*2,r*2,1):v(size.x,size.y,1),center:v(),sphere:round,d2:true};
            if(cap)raw.capsule=args[2]===0?1:0;
            const shape=P.capsule({p:v(p.x,p.y),s:v(1,1,1),q:euler(0,0,rotation)},raw);
            if(!round||r>0)hits=scan([shape],v2(),direction,distance,check);
        }
        if(buffer)return output(buffer,hits,flags);
        return name.endsWith('All')?hits:hits[0]||(overlap?null:emptyHit());
    }
    function contacts(obj,name,args,flags){
        const k=args.find(a=>a?.$type==='ContactFilter2D')||filter(name==='IsTouchingLayers'?args[0]:-1);
        const other=args.find(a=>a?.shape);
        const matches=(b,c)=>c.shape?b.source.component===c:b.owner===c.$node;
        const hits=[];
        for(const pair of P.pairs2D()){
            // Single-body GetContacts returns the manifold even if CCD
            // suppresses resolution. IsTouching and the explicit collider
            // pair only count contacts participating in the solve.
            if(pair.enabled===false&&(name!=='GetContacts'||other))continue;
            const invert=matches(pair.b,obj);
            if(!invert&&!matches(pair.a,obj))continue;
            const a=invert?pair.b:pair.a,b=invert?pair.a:pair.b;
            const collider=b.source.component;
            const explicit=other&&name==='GetContacts';
            // Unity filters explicit manifolds by their registered first
            // collider for layers and depth, independently of query order.
            // Single-collider queries and IsTouching filter the peer.
            const candidate=explicit?pair.a.source.component:collider;
            if(other&&!matches(b,other)||!accepted(candidate,k)||!P.captured(a,b))continue;
            const sign=invert?-1:1,normal=scale(pair.normal,sign);
            // Paired queries return normals pointing at the second argument,
            // but evaluate the normal filter relative to the first.
            if(filterName(k,'NormalAngle',explicit?scale(normal,-1):normal))continue;
            // A paused body is no longer touching. A trigger's cached
            // collider list survives until the next simulation. Non-trigger
            // manifolds are invalidated on body or sensor mode changes.
            const paused=a.owner?.body?.simulated===false||b.owner?.body?.simulated===false;
            if(name!=='GetContacts'){if(!paused)return 1;continue}
            const sensor=pair.sensor??(a.source.trigger||b.source.trigger);
            if(!sensor&&(paused||a.source.trigger||b.source.trigger||
                (!a.owner||a.owner.body?.kinematic&&!a.owner.body?.fullKinematic)&&
                (!b.owner||b.owner.body?.kinematic&&!b.owner.body?.fullKinematic)))continue;
            if(flags&2){if(!hits.includes(collider))hits.push(collider);continue}
            if(sensor)continue;
            for(const hit of pair.contacts||[{point:pair.point,normal:pair.normal}]){
                if(other&&hit.enabled===0)continue;
                hits.push({...hit,normal:scale(hit.normal,sign),collider,otherCollider:a.source.component,
                    enabled:1,relativeVelocity:scale(hit.relativeVelocity||pair.relative||v2(),sign),
                    rigidbody:S.component(b.owner,'Rigidbody2D'),otherRigidbody:S.component(a.owner,'Rigidbody2D')});
            }
        }
        return name==='GetContacts'?output(args.find(Array.isArray),hits,flags):0;
    }
    function attached(obj,name,args,flags){
        if(name==='GetContacts'||name.startsWith('IsTouching'))return contacts(obj,name,args,flags);
        if(name==='Distance')return args.length===1?gap(obj,args[0]):
            gap(obj,args[2],args[0],args[1],args[3],args[4]);
        if(name==='ClosestPoint'){
            let best=args[0],d=Infinity;
            for(const b of sources(obj)){
                const p=P.closest(b,v(args[0].x,args[0].y)),m=length(minus(p,args[0]));
                if(m<d){best=v2(p.x,p.y);d=m}
            }
            return best;
        }
        if(name==='OverlapPoint')return +sources(obj).some(b=>P.overlapPoint(b.n,b.source,args[0]));
        const cast=name==='Cast'||name==='Raycast',placed=typeof args[1]==='number'&&args[0]?.x!==undefined;
        let i=placed?2:0;
        const direction=cast?args[i++]:null;
        const f=args[i]?.$type==='ContactFilter2D'?args[i++]:null;
        const buffer=args[i++],limit=args[i++]??Infinity;
        if(name==='Raycast'){
            const w=S.world(obj.$node),test=f||filter(args[i]??-5,args[i+1],args[i+2]);
            const hits=P.cast({origin:w.p,direction},limit,mask(test),test.useTriggers?2:1,true)
                .filter(h=>h.collider!==obj&&accepted(h.collider,test)&&!filterName(test,'NormalAngle',h.normal));
            return output(buffer,hits,flags);
        }
        if(placed)requireBody(obj,cast?'Cast':'Overlap');
        const rule=f||filter(),multi=cast&&!obj.shape;
        const index=obj.shape?null:P.planarIndex();
        const src=sources(obj,placed?args[0]:null,placed?args[1]:0,null,!multi||!!rule.useTriggers,index);
        const result=scan(src,v2(),direction,limit,rule,args[i]===undefined||!!args[i],false,null,multi,index);
        return output(buffer,result,flags);
    }
    function movement(){
        return {$type:'Rigidbody2D+SlideMovement',$struct:true,maxIterations:3,surfaceSlideAngle:90,gravitySlipAngle:90,
            surfaceUp:v2(0,1),surfaceAnchor:v2(0,-1),gravity:v2(0,-9.81),startPosition:v2(),selectedCollider:null,
            layerMask:-1,useLayerMask:0,useStartPosition:0,useNoMove:0,useSimulationMove:0,useAttachedTriggers:0};
    }
    function slide(body,velocity,dt,m){
        const node=body.$node,w=P.pose(node,true),base=v2(w.p.x,w.p.y);
        let pos=m.useStartPosition?copy(m.startPosition):base;
        const f=filter(m.useLayerMask?m.layerMask:-1);f.useTriggers=false;
        const index=P.planarIndex(),src=sources(body,null,0,m.selectedCollider,!!m.useAttachedTriggers,index);
        const up=unit(m.surfaceUp||v2()),slope=normal=>length(up)?Math.acos(clamp(dot(normal,up),-1,1))*deg:0;
        const result={$type:'Rigidbody2D+SlideResults',$struct:true,position:pos,iterationsUsed:0,remainingVelocity:v2(),
            slideHit:emptyHit(),surfaceHit:emptyHit()};
        const sweepBy=delta=>{
            const hit=scan(src,minus(pos,base),delta,length(delta),f,true,true,null,false,index)[0];
            // Slide reports the swept body origin, even for an offset sensor.
            if(hit)hit.centroid=point(pos,unit(delta),hit.distance);
            return hit;
        };
        function travel(delta,gravity){
            let remain=delta;
            const max=clamp(m.maxIterations|0,1,128);
            for(let i=0;i<max;i++){
                const dist=length(remain);
                if(!gravity)result.iterationsUsed++;
                if(dist<=1e-7)return;
                const h=sweepBy(remain);
                if(!h){pos=point(pos,remain);return}
                if(gravity)result.surfaceHit=h;
                else result.slideHit=h;
                const angle=slope(h.normal);
                // 6.7 moves up to a steep face before cancelling tangential
                // motion. Earlier players cancel the entire iteration.
                const stop=!gravity&&angle>m.surfaceSlideAngle+.00001;
                if(stop&&!(S.doc.physicsVersion>=67))return;
                const t=clamp((h.distance-skin)/dist);
                pos=point(pos,remain,t);
                if(stop)return;
                if(gravity&&(length(velocity)>1e-7||length(up)&&angle<=m.gravitySlipAngle))return;
                // Gravity's extra slip spends the full cast distance. The
                // contact separation itself isn't downhill travel.
                const fraction=gravity?clamp(h.distance/dist):t;
                remain=scale(point(remain,h.normal,-dot(remain,h.normal)),1-fraction);
                if(length(remain)<1e-7)return;
                // The public remainder uses the unused cast length along
                // the tangent. Actual movement uses its projected component.
                if(!gravity&&i===max-1)result.remainingVelocity=scale(unit(remain),dist*(1-t));
            }
        }
        if(dt>0){
            travel(scale(velocity,dt),false);
            if(m.surfaceAnchor&&length(m.surfaceAnchor)>1e-7){
                const hit=sweepBy(m.surfaceAnchor);
                if(hit){
                    result.surfaceHit=hit;
                    pos=point(pos,unit(m.surfaceAnchor),Math.max(0,hit.distance-skin));
                }
            }
            if(m.gravity&&length(m.gravity)>1e-7)travel(scale(m.gravity,dt),true);
            if(!m.useNoMove){
                if(m.useSimulationMove&&P.planar)node.body.moveTo=copy(pos);
                else {
                    // Immediate Slide publishes both the Rigidbody and
                    // Transform pose before returning to the caller.
                    P.assign(node,'p',v(pos.x,pos.y,w.p.z));
                    P.publish(node);
                }
            }
        }
        result.position=pos;
        return result;
    }
    function overlapCollider(args,flags){
        const placed=args[0]?.x!==undefined;
        const obj=args[placed?2:0],buffer=args.find(Array.isArray);
        const f=args.find(x=>x?.$type==='ContactFilter2D')||filter(!placed&&Array.isArray(args[1])?args[2]??-1:-1);
        if(placed)requireBody(obj,'Overlap');
        const index=obj.shape?null:P.planarIndex();
        const src=sources(obj,placed?args[0]:null,placed?args[1]:0,null,true,index);
        return output(buffer,scan(src,v2(),null,0,f,true,false,null,false,index),flags);
    }
    function handles(type,name,args){
        if(type==='Physics2D'&&(name.startsWith('GetRayIntersection')||name.endsWith('NonAlloc')))return true;
        if(type==='ContactFilter2D'||type==='ColliderDistance2D'||type.startsWith('Rigidbody2D+Slide'))return true;
        if(type!=='Rigidbody2D'&&type!=='Collider2D'&&type!=='Physics2D')return false;
        if(name.startsWith('IsTouching')||name==='Distance'||name==='Cast'||name==='GetContacts'||name==='OverlapCollider'||name==='Overlap')return true;
        if(type==='Rigidbody2D')return name==='Slide'||name==='ClosestPoint'||name==='OverlapPoint';
        if(type==='Collider2D')return name==='Raycast';
        return name==='ClosestPoint'||name.startsWith('BoxCast')||name.startsWith('CircleCast')||
            name.startsWith('CapsuleCast')||name.startsWith('OverlapCapsule')||name.startsWith('OverlapArea')||
            args.some(a=>a?.$type==='ContactFilter2D'||Array.isArray(a));
    }
    function call(type,name,target,args,flags){
        const obj=S.get(target),[a,b,c]=args;
        // Legacy NonAlloc overloads have exactly one result array. A null
        // array is a managed argument error, not a single-result query.
        if(type==='Physics2D'&&name.endsWith('NonAlloc')&&!args.some(Array.isArray))
            throw S.exception('Result array cannot be null','System.ArgumentNullException');
        if(type==='PhysicsScene2D')return name==='OverlapCollider'?overlapCollider(args,flags):query(name,args,flags,true);
        if(type==='ContactFilter2D')return filterCall(obj,name,a,b);
        if(type==='ColliderDistance2D'||type.startsWith('Rigidbody2D+Slide')){
            if(name==='.ctor'){
                const m=type==='Rigidbody2D+SlideMovement'?movement():S.zero(type);
                if(target?.$ref)S.write(target,m);
                else if(obj)Object.assign(obj,m);
                return m;
            }
            if(name==='SetLayerMask'){obj.layerMask=a;obj.useLayerMask=1;return}
            if(name==='SetStartPosition'){obj.startPosition=copy(a);obj.useStartPosition=1;return}
            if(name.startsWith('set_')){obj[name.slice(4)]=copy(a);return}
            return copy(obj[name.slice(4)]??0);
        }
        if(name==='Slide')return slide(obj,a,b,c);
        if(type!=='Physics2D')return attached(obj,name,args,flags);
        if(name==='Distance')return args.length===2?gap(a,b):gap(a,args[3],b,c,args[4],args[5]);
        if(name==='ClosestPoint')return attached(b,name,[a],flags);
        if(name==='OverlapCollider')return overlapCollider(args,flags);
        // The pair overload returns collider1 in ContactPoint2D.collider.
        // A single-source query instead returns the collider touching it.
        if(name==='GetContacts'&&b?.shape)return contacts(b,name,[a,...args.slice(2)],flags);
        if(name==='GetContacts'||name.startsWith('IsTouching'))
            return attached(a,name,args.slice(1),flags);
        return query(name,args,flags);
    }
    // The compiler marks only the overloads whose last parameter is an
    // Allocator. Populate a private list through the existing managed path
    // to preserve scene filtering, contact orientation and hit ordering.
    function collect(type,name,target,args,descriptor,dispatch){
        const a=args.slice(),allocator=a.pop(),list=[];
        const filter=a.findIndex(x=>x?.$type==='ContactFilter2D');
        let flags=1;
        const results=list;
        if(name==='GetContactColliders'){name='GetContacts';flags|=2}
        if(name==='GetAttachedColliders'){
            dispatch(type,name,target,[list,a[0]],null,null,flags);
        }else{
            // PhysicsScene2D puts distance before ContactFilter2D. Physics2D
            // puts it after the output. GetRayIntersection uses a layer mask.
            const slot=name==='GetRayIntersection'?2:filter<0?a.length:filter+1;
            a.splice(slot,0,list);
            if(name==='GetPath')flags=0; // A fixed output array would truncate.
            dispatch(type,name,target,a,null,null,flags);
        }
        const valueType=descriptor.result2D;
        const collection=valueType==='Collider2D'?'ColliderArray2D':'Unity.Collections.NativeArray`1';
        if(!results.length&&valueType!=='Collider2D'){
            if(allocator!==2&&allocator!==3&&allocator!==4)throw S.exception('Expected a built-in allocator');
            // An empty physical query returns default(NativeArray<T>).
            return {$type:collection,$struct:true,$buffer:true,block:null,start:0,size:0};
        }
        const zero=valueType==='Collider2D'?null:S.zero(valueType);
        return S.buffers.fromValues(collection,results.length,allocator,zero,descriptor.stride,results);
    }
    // Particles and managed CircleCast share offsets, witness points and
    // skin radii. Build the layer/domain candidate set once per simulation
    // step and use its original colliders for collision events.
    function particleCast(candidates,origin,radius,direction,distance){
        const xy=Math.hypot(direction.x,direction.y);
        if(xy<1e-9||distance<=0)return null;
        const d=v2(direction.x/xy,direction.y/xy),at={p:v(origin.x,origin.y),s:v(1,1,1),q:euler(0,0,0)};
        const ball=P.capsule(at,{size:v(2*radius,2*radius,1),center:v(),sphere:true,d2:true});
        const hits=scan([ball],v2(),d,distance*xy,{...filter(),useTriggers:false},false,false,candidates);
        for(const h of hits){
            const x=h.normal.x,y=h.normal.y;
            if(x*d.x+y*d.y>=-1e-7||h.distance>distance*xy+1e-6)continue;
            return {distance:Math.min(distance,h.distance/xy),normal:v(x,y),
                n:h.collider.$node,collider:h.collider,owner:h.rigidbody?.$node,push:h.push};
        }
        return null;
    }
    return {particleCast,collect,call,handles,scan,slide,distance,pieces,sources,movement,filter};
}
