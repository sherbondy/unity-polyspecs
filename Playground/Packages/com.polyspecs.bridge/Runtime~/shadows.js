// Each local 2D lamp consumes a narrow strip of occlusion depths. One
// texel describes a ray through the lamp's own XY plane. Camera motion,
// tint and intensity do not invalidate the contour intersections.
function polyShadows(M,S){
    const entries=new Set();
    function attach(n,raw){
        const c=n.shadow2D=S.attach(n,'Rendering.Universal.ShadowCaster2D');
        c.$enabled=raw.enabled!==false;c.layers=raw.layers;
        c.castingOption=raw.castingOption??1;c.face=raw.face;
        c.polygon=raw.path||[];c.shapePath=c.polygon.map(M.vec);
        c.sprite=!!raw.sprite;c.collider=raw.collider;entries.add(c);
    }
    function release(n){entries.delete(n.shadow2D)}
    function call(name,c,value){
        if(name==='get_shapePath')return c.shapePath.map(M.copy);
        if(name==='get_castingOption')return c.castingOption;
        if(name==='set_castingOption'){c.castingOption=value;return}
        // URP option order is Self, Cast, CastAndSelf, Neither.
        let cast=c.castingOption===1||c.castingOption===2;
        let self=c.castingOption===0||c.castingOption===2;
        if(name==='get_selfShadows')return self;
        if(name==='get_castsShadows')return cast;
        if(name==='set_selfShadows')self=!!value;
        else if(name==='set_castsShadows')cast=!!value;
        c.castingOption=cast?(self?2:1):(self?0:3);
    }
    let list=[];
    function active(){
        let i=0,different=false;
        for(const c of entries)if(c.$enabled&&S.active(c.$node)){
            if(c!==list[i++]||c.$layer!==c.$node.layer)different=true;
        }
        if(different||i!==list.length){
            list=[];
            for(const c of entries)if(c.$enabled&&S.active(c.$node)){
                c.$layer=c.$node.layer;list.push(c);
            }
        }
        return list;
    }
    // A continuous four-quadrant coordinate, avoiding inverse trig in
    // every shaded fragment. The same mapping is used in LightVolume.
    const size=512,xs=new Float32Array(size),ys=new Float32Array(size);
    for(let i=0;i<size;i++){
        const p=4*(i+.5)/size,x=p<2?1-p:p-3,y=p<2?1-Math.abs(x):Math.abs(x)-1;
        const r=1/Math.sqrt(x*x+y*y);
        xs[i]=x*r;ys[i]=y*r;
    }
    function angle(x,y){
        const d=x/(Math.abs(x)+Math.abs(y)||1);
        return (y<0?3+d:1-d)*size*.25;
    }
    const near=new Float32Array(size),far=new Float32Array(size);
    function raster(p,points,option){
        near.fill(Infinity);far.fill(-1);
        let inside=false;
        for(let i=0,j=points.length-2;i<points.length;j=i,i+=2){
            const x=points[j],y=points[j+1],dx=points[i]-x,dy=points[i+1]-y;
            const num=x*dy-y*dx;
            if((y>0)!==(points[i+1]>0)&&num/dy>0)inside=!inside;
            if(Math.abs(num)<1e-10)continue;
            let a=angle(x,y),b=angle(points[i],points[i+1]);
            if(b<a){const t=a;a=b;b=t}
            if(b-a>size*.5){const t=a;a=b;b=t+size}
            const end=Math.floor(b-.5);
            for(let k=Math.ceil(a-.5);k<=end;k++){
                const index=k&(size-1);
                const distance=num/(xs[index]*dy-ys[index]*dx);
                if(distance<0||!Number.isFinite(distance))continue;
                if(distance<near[index])near[index]=distance;
                if(distance>far[index])far[index]=distance;
            }
        }
        // R starts the projected shadow. G..B is the nearest interval
        // for self-only silhouettes. A is reserved for contour coverage.
        // A lamp centered inside its own post must not darken the world.
        const data=p.pixels;
        for(let i=0;i<size;i++){
            if(far[i]<0)continue;
            const first=inside?0:Math.min(255,Math.round(near[i]*255));
            const last=Math.min(255,Math.round(far[i]*255)),k=i*4;
            if(option===0||inside&&option===2){
                if(first<data[k+1]){data[k+1]=first;data[k+2]=last}
            }else if(!inside)data[k]=Math.min(data[k],option===1?last:first);
        }
    }
    function extent(l){
        if(l.lightType===3||l.lightType===0)return Math.max(.0001,l.pointLightOuterRadius);
        if(l.lightType===2&&l.lightCookieSprite){
            const {size,center}=l.lightCookieSprite;
            return Math.hypot(Math.abs(center[0])+size[0]*.5,Math.abs(center[1])+size[1]*.5);
        }
        let radius=0;
        for(const v of l.shapePath)radius=Math.max(radius,v.x*v.x+v.y*v.y);
        return Math.sqrt(radius)+2.5*l.shapeLightFalloffSize;
    }
    // A provider can change during animation without moving its transform.
    // Keep the authored sprite mesh boundary once for every shared asset.
    const edges=new Map();
    function outline(image){
        if(edges.has(image))return edges.get(image);
        const mesh=S.adapter.shadowMesh?.(image.mesh);
        const rings=[];
        if(mesh&&mesh.vertices.length<=2048*8){
            const border=new Map(),byStart=new Map();
            const {vertices,indices}=mesh;
            const edge=(a,b)=>{
                const key=65536*Math.min(a,b)+Math.max(a,b);
                if(border.has(key))border.delete(key);else border.set(key,[a,b]);
            };
            for(let i=0;i<indices.length;i+=3){
                const a=indices[i],b=indices[i+1],c=indices[i+2];
                edge(a,b);edge(b,c);edge(c,a);
            }
            for(const [a,b] of border.values())byStart.set(a,b);
            while(byStart.size){
                const first=byStart.keys().next().value,path=[];
                let at=first;
                while(byStart.has(at)){
                    path.push(M.v(vertices[at*8],vertices[at*8+1]));
                    const next=byStart.get(at);
                    byStart.delete(at);at=next;
                }
                if(at===first&&path.length>2)rings.push(path);
            }
        }
        if(!rings.length){
            const [x,y]=image.center,a=image.size[0]*.5,b=image.size[1]*.5;
            rings.push([M.v(x-a,y-b),M.v(x-a,y+b),M.v(x+a,y+b),M.v(x+a,y-b)]);
        }
        edges.set(image,rings);return rings;
    }
    function colliderPaths(n,c,b){
        if(c.paths){
            const paths=[];
            for(const path of c.paths){
                const ring=[];
                for(let i=0;i<path.length;i+=2)ring.push(S.project(n,M.v(c.center.x+path[i],c.center.y+path[i+1])));
                if(ring.length>=3)paths.push(ring);
            }
            return paths;
        }
        if(b.round){
            const ring=[];
            // Semicircles centered at the ends also cover a circle with
            // coincident endpoints. The capsule axis is in world space.
            const axis=b.dir?Math.atan2(b.dir.y,b.dir.x):0;
            for(const sign of [1,-1])for(let i=0;i<=12;i++){
                const angle=axis+Math.PI*(i/12-.5),origin=sign>0?b.b:b.a;
                ring.push(M.v(origin.x+sign*b.r*Math.cos(angle),origin.y+sign*b.r*Math.sin(angle)));
            }
            return [ring];
        }
        const x=M.scale(b.axis[0],b.half.x),y=M.scale(b.axis[1],b.half.y);
        const a=M.sub(b.center,y),d=M.add(b.center,y);
        return [[M.sub(a,x),M.add(a,x),M.add(d,x),M.sub(d,x)]];
    }
    function contour(c){
        const n=c.$node,w=S.world(n);
        let source,box=null;
        if(c.sprite){
            if(!n.sprite||!n.visible||n.forceRenderingOff)return false;
            source=n.sprite;
        }else if(c.collider!==undefined){
            source=n.shapes?.filter(s=>s.d2)[c.collider];
            if(!source||!source.enabled||source.empty)return false;
            box=S.physics.shape(n,source);
        }
        if(w===c.$pose&&source===c.$source&&c.$box===box&&n.flipX===c.$fx&&n.flipY===c.$fy)return true;
        c.$pose=w;c.$radius=0;c.$source=source;c.$box=box;c.$fx=n.flipX;c.$fy=n.flipY;
        if(box)c.$paths=colliderPaths(n,source,box);
        else{
            const raw=c.sprite?outline(source):[c.shapePath];
            const fx=c.sprite&&n.flipX?-1:1,fy=c.sprite&&n.flipY?-1:1;
            c.$paths=raw.map(path=>path.map(a=>S.project(n,M.v(a.x*fx,a.y*fy,a.z||0))));
        }
        for(const path of c.$paths)for(const a of path){
            const x=a.x-w.p.x,y=a.y-w.p.y;
            c.$radius=Math.max(c.$radius,x*x+y*y);
        }
        c.$radius=Math.sqrt(c.$radius);
        return true;
    }
    function profile(l,casters,previous){
        if(!casters?.length||!l.shadowsEnabled||l.shadowIntensity<=0||l.lightType===4)return null;
        const w=S.world(l.$node),r=extent(l),point=l.lightType===3;
        const sx=point?1:w.s.x,sy=point?1:w.s.y;
        if(r<.0001||Math.abs(sx)<.0001||Math.abs(sy)<.0001)return null;
        const range=r*Math.max(Math.abs(sx),Math.abs(sy));
        let p=previous;
        let changed=!p||p.world!==w||p.r!==r||p.point!==point,i=0;
        for(const c of casters){
            if(c.castingOption===3)continue;
            if(!contour(c))continue;
            const delta=c.$pose.p,dx=delta.x-w.p.x,dy=delta.y-w.p.y,bound=range+c.$radius;
            if(dx*dx+dy*dy>bound*bound)continue;
            if(!p)p={pixels:new Uint8Array(size*4),hits:[],poses:[],options:[],revision:0};
            if(p.hits[i]!==c||p.poses[i]!==c.$paths||p.options[i]!==c.castingOption){
                p.hits[i]=c;p.poses[i]=c.$paths;p.options[i]=c.castingOption;changed=true;
            }
            i++;
        }
        if(!i)return null;
        if(!changed&&i===p.hits.length)return p;
        p.hits.length=p.poses.length=p.options.length=i;
        p.world=w;p.r=r;p.point=point;p.revision++;
        p.pixels.fill(255);
        const inverse=M.inv(w.q),points=[];
        for(const c of p.hits)for(const ring of c.$paths){
            points.length=0;
            for(const v of ring){
                const a=M.rotate(inverse,M.sub(v,w.p));
                points.push(a.x/(sx*r),a.y/(sy*r));
            }
            // In URP the line mesh supplies the extrusion. A sprite
            // renderer supplies the separate self-shadow or erasing
            // silhouette. A line-only caster has no interior to erase.
            if(c.face)raster(p,points,c.castingOption);
            else if(c.castingOption!==0)raster(p,points,4);
        }
        return p;
    }
    return {entries,attach,release,call,active,profile,angle,size};
}
