// Retained UI Toolkit custom geometry for the SPECS runtime.
function polyPainter(M,S,unit){
    const {v2,color,copy,clamp}=M;
    const fail=message=>{throw S.exception('UI Toolkit drawing: '+message)};
    const meshes=S.doc.panelMeshes?polyPanelMeshes(M,S,fail):null;
    const tau=2*Math.PI,epsilon=1e-5;
    const black=()=>color(0,0,0,1);
    const point=(x,y)=>({x,y});
    const plus=(a,b,k=1)=>point(a.x+k*b.x,a.y+k*b.y);
    const diff=(a,b)=>point(a.x-b.x,a.y-b.y);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const mid=(a,b)=>point((a.x+b.x)/2,(a.y+b.y)/2);
    const cross=(a,b)=>a.x*b.y-a.y*b.x;
    const dot=(a,b)=>a.x*b.x+a.y*b.y;
    const perp=a=>point(-a.y,a.x);
    const dir=(a,b)=>{
        const d=dist(a,b);
        return d<epsilon?null:point((b.x-a.x)/d,(b.y-a.y)/d);
    };
    const radians=a=>a.value*[tau/360,tau/400,1,tau][a.unit];
    function create(e,w,h){
        const ctx={$type:'UIElements.MeshGenerationContext',element:e,w,h,batches:[],active:true,writes:[],count:0,clipWork:0};
        ctx.painter={$type:'UIElements.Painter2D',ctx,lineWidth:1,lineJoin:0,lineCap:0,miterLimit:10,
            opacity:1,fillTransform:null,fillMode:null,strokeMode:null,
            strokeColor:black(),fillColor:black(),strokeGradient:null,fillTexture:null,fillGradient:fillValue(),strokeFillGradient:fillValue(),paths:[],path:null,clips:[],dashes:[],dashOffset:0};
        return ctx;
    }
    // Keep the order of path fills, strokes and allocated meshes. Adjacent
    // commands sharing a texture can use the same 16-bit MeshBuilder.
    function batch(ctx,texture){
        const id=texture?.id;
        let b=ctx.current;
        if(!b||b.texture!==id||b.mesh||ctx.modifiers){
            if(ctx.batches.length>=(ctx.modifiers||b?.mesh?4096:64))fail('draw command budget exceeded');
            ctx.batches.push(b=ctx.current={texture:id,stride:12,indices:[],vertices:[]});
        }
        return b;
    }
    function room(b,n,i){
        if(b.vertices.length/12+n>65535||b.indices.length+i>1048575)fail('mesh budget exceeded');
    }
    function vertex(b,ctx,p,c){
        const id=b.vertices.length/12;
        b.vertices.push(p.x-ctx.w/2,ctx.h/2-p.y,0,0,0,1,0,0,c.r,c.g,c.b,c.a);
        return id;
    }
    function face(b,i,j,k){
        // The input panel has its y axis pointing down. Wind all generated
        // triangles clockwise in that plane before the final y reflection.
        const v=b.vertices,a=i*12,d=j*12,e=k*12;
        const cross=(v[d]-v[a])*(v[e+1]-v[a+1])-(v[e]-v[a])*(v[d+1]-v[a+1]);
        if(cross<0)b.indices.push(i,j,k);
        else if(cross>0)b.indices.push(i,k,j);
    }
    function quad(b,ctx,a,d,e,f,c,t=c){
        room(b,4,6);
        const i=vertex(b,ctx,a,c);
        vertex(b,ctx,d,c);vertex(b,ctx,e,t);vertex(b,ctx,f,t);
        face(b,i,i+1,i+2);face(b,i+2,i+3,i);
    }
    function fan(b,ctx,p,points,c){
        if(points.length<2)return;
        room(b,points.length+1,3*(points.length-1));
        const i=vertex(b,ctx,p,c);
        let prev=vertex(b,ctx,points[0],c);
        for(let j=1;j<points.length;j++){
            const k=vertex(b,ctx,points[j],c);
            face(b,i,prev,k);
            prev=k;
        }
    }
    function allocate(ctx,n,i,texture){
        if(!Number.isInteger(n)||!Number.isInteger(i)||n<0||i<0||i%3!==0)fail('expected triangle mesh counts');
        const b=batch(ctx,texture);
        room(b,n,i);
        const h={$type:'UIElements.MeshWriteData',ctx,b,vertexCount:n,indexCount:i,v:0,i:0,
            base:b.vertices.length/12,offset:b.indices.length};
        // C# can populate an allocation after issuing more drawing commands.
        b.vertices.length+=12*n;b.indices.length+=i;
        ctx.writes.push(h);
        return h;
    }
    function put(h,value,isVertex){
        if(isVertex){
            if(h.v>=h.vertexCount)fail('vertex allocation exceeded');
            const {position:p,uv,tint:c}=value;
            let i=12*(h.base+h.v++);
            const a=h.b.vertices;
            a[i++]=p.x-h.ctx.w/2;a[i++]=h.ctx.h/2-p.y;a[i++]=-p.z;
            a[i++]=0;a[i++]=0;a[i++]=1;a[i++]=uv.x;a[i++]=uv.y;
            a[i++]=c.r/255;a[i++]=c.g/255;a[i++]=c.b/255;a[i]=c.a/255;
        }else{
            if(h.i>=h.indexCount)fail('index allocation exceeded');
            if(!Number.isInteger(value)||value<0||value>=h.vertexCount)fail('index outside allocation');
            h.b.indices[h.offset+h.i++]=h.base+value;
        }
    }
    const stream=a=>a.$buffer?S.buffers.toArray(a):a;
    function write(h,data,vertices){
        const values=stream(data);
        if(vertices?h.v||h.vertexCount!==values.length:h.i||h.indexCount!==values.length)
            fail('SetAll must fill an untouched allocation');
        for(const value of values)put(h,value,vertices);
    }
    function path(p){
        if(p.path?.closed){
            const start=p.path[0];
            move(p,start);
        }
        return p.path;
    }
    function move(p,a){
        p.path=[];p.paths.push(p.path);
        line(p,a);
    }
    function line(p,a){
        if(!Number.isFinite(a.x)||!Number.isFinite(a.y))fail('non-finite point');
        if(!p.path)return move(p,a);
        const q=path(p);
        if(q.length&&dist(q[q.length-1],a)<epsilon)return;
        if(++p.ctx.count>65535||q.length>8192)fail('path budget exceeded');
        q.push(point(a.x,a.y));
    }
    function close(p){
        const q=p.path;
        if(!q?.length||q.closed)return;
        if(q.length>1&&dist(q[0],q[q.length-1])<epsilon)q.pop();
        q.closed=true;
    }
    // The sagitta of each chord is at most 0.2 panel pixels for normal
    // panel sizes. Cap subdivisions independently of the requested radius.
    function arcPoints(center,r,start,sweep){
        const step=2*Math.acos(clamp(1-.2/r,-1,1));
        const n=clamp(Math.ceil(Math.abs(sweep)/Math.min(tau/12,step)),1,1024);
        const points=[];
        for(let i=0;i<=n;i++){
            const a=start+sweep*i/n;
            points.push(point(center.x+r*Math.cos(a),center.y+r*Math.sin(a)));
        }
        return points;
    }
    function arc(p,center,r,start,end,reverse){
        if(!Number.isFinite(r)||!Number.isFinite(start)||!Number.isFinite(end))fail('invalid arc');
        if(r<=0)return;
        let sweep=end-start;
        if(Math.abs(sweep)>=tau-1e-6)sweep=(reverse?-1:1)*tau;
        else if(reverse&&sweep>0)sweep-=tau;
        else if(!reverse&&sweep<0)sweep+=tau;
        for(const a of arcPoints(center,r,start,sweep))line(p,a);
    }
    function tangent(p,corner,end,r){
        const q=path(p),a=q?.[q.length-1];
        if(!a)return move(p,corner);
        const u=dir(a,corner),v=dir(corner,end);
        if(!u||!v||r<=0||Math.abs(cross(u,v))<epsilon)return line(p,corner);
        const turn=Math.atan2(cross(u,v),dot(u,v));
        const contact=plus(corner,u,-r*Math.tan(Math.abs(turn)/2));
        const center=plus(contact,perp(u),Math.sign(turn)*r);
        const start=Math.atan2(contact.y-center.y,contact.x-center.x);
        for(const a of arcPoints(center,r,start,turn))line(p,a);
    }
    function curve(p,a,b,c,d,depth=0){
        if(depth>=11||dist(a,b)+dist(b,c)+dist(c,d)-dist(a,d)<.035)return line(p,d);
        const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d);
        const left=mid(ab,bc),right=mid(bc,cd),half=mid(left,right);
        curve(p,a,ab,left,half,depth+1);
        curve(p,half,right,cd,d,depth+1);
    }
    function bezier(p,b,c,d){
        if(!p.path)move(p,b);
        const q=path(p),a=q[q.length-1];
        if(!d){
            d=c;c=plus(d,diff(b,d),2/3);
            b=plus(a,diff(b,a),2/3);
        }
        curve(p,a,b,c,d);
    }
    // A disjoint set of convex paths (notably charts) needs no sweep.
    // Check the total turn as well as its sign to reject winding stars.
    function convex(q){
        let sum=0,sign=0;
        for(let i=0;i<q.length;i++){
            const a=q[(i+q.length-1)%q.length],b=q[i],c=q[(i+1)%q.length];
            const u=diff(b,a),v=diff(c,b);
            const angle=Math.atan2(cross(u,v),dot(u,v));
            if(Math.abs(angle)<epsilon)continue;
            if(sign&&sign*angle<0)return false;
            sign=Math.sign(angle);sum+=angle;
        }
        return Math.abs(Math.abs(sum)-tau)<.001;
    }
    function disjoint(paths){
        if(paths.length===1)return true;
        const spans=paths.map(q=>{
            let lo=Infinity,hi=-Infinity;
            for(const a of q){lo=Math.min(a.x,lo);hi=Math.max(a.x,hi)}
            return {lo,hi};
        }).sort((a,b)=>a.lo-b.lo);
        return spans.every((s,i)=>!i||s.lo>=spans[i-1].hi);
    }
    const intercept=(e,y)=>e.x+(y-e.lo)*e.dx;
    function sweep(paths,odd,span){
        const edges=[],breaks=new Set();
        for(const q of paths)for(let i=0;i<q.length;i++){
            const a=q[i],d=q[(i+1)%q.length];
            if(Math.abs(a.y-d.y)<epsilon)continue;
            const s=a.y<d.y?1:-1;
            const lo=s>0?a:d,hi=s>0?d:a;
            edges.push({lo:lo.y,hi:hi.y,x:lo.x,dx:(hi.x-lo.x)/(hi.y-lo.y),s});
            breaks.add(lo.y);breaks.add(hi.y);
        }
        // Split at edge crossings so the horizontal order is invariant
        // within each span. Keep adversarial/self-intersecting paths bounded.
        edges.sort((a,b)=>a.lo-b.lo);
        let work=0;
        for(let i=0;i<edges.length;i++){
            const l=edges[i];
            for(let j=i+1;j<edges.length&&edges[j].lo<l.hi;j++){
                if(++work>1000000||breaks.size>32768)fail('fill too complex');
                const r=edges[j],k=l.dx-r.dx;
                if(Math.abs(k)<1e-10)continue;
                const y=r.lo+(r.x-intercept(l,r.lo))/k;
                if(y>r.lo+epsilon&&y<Math.min(l.hi,r.hi)-epsilon)breaks.add(y);
            }
        }
        const rows=Array.from(breaks).sort((a,b)=>a-b);
        let cursor=0,active=[];
        for(let j=1;j<rows.length;j++){
            const top=rows[j-1],bottom=rows[j],mid=(top+bottom)/2;
            if(bottom-top<epsilon)continue;
            while(cursor<edges.length&&edges[cursor].lo<=mid)active.push(edges[cursor++]);
            active=active.filter(edge=>edge.hi>mid);
            if((work+=active.length)>2000000)fail('fill too complex');
            for(const edge of active)edge.at=intercept(edge,mid);
            active.sort((a,b)=>a.at-b.at);
            let start=null,n=0;
            for(const edge of active){
                n+=edge.s;
                if(odd?n%2:n){if(!start)start=edge}
                else if(start){
                    if(edge.at-start.at>epsilon)span(point(intercept(start,top),top),point(intercept(edge,top),top),
                        point(intercept(edge,bottom),bottom),point(intercept(start,bottom),bottom));
                    start=null;
                }
            }
        }
    }
    // Freeze the current path. Convex regions need a single intersection.
    // The nonzero fill sweep decomposes holes and self-intersections into
    // nonoverlapping trapezoids, so translucent fills are applied once.
    function pushClip(p){
        const {ctx}=p,paths=p.paths.filter(q=>q.length>=3),pieces=[];
        function region(poly){
            const vertices=poly.map(a=>point(a.x-ctx.w/2,ctx.h/2-a.y));
            const edges=[];
            let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity,area=0;
            for(let i=0;i<vertices.length;i++){
                const a=vertices[i],b=vertices[(i+1)%vertices.length];
                left=Math.min(left,a.x);right=Math.max(right,a.x);
                low=Math.min(low,a.y);high=Math.max(high,a.y);
                area+=cross(diff(a,vertices[0]),diff(b,vertices[0]));
                if(a.x!==b.x||a.y!==b.y)edges.push({x:a.x,y:a.y,u:b.x-a.x,v:b.y-a.y});
            }
            if(area!==0)pieces.push({left,right,low,high,edges,sign:Math.sign(area)});
        }
        if(paths.length){
            if(disjoint(paths)&&paths.every(convex))paths.forEach(region);
            else sweep(paths,false,(a,b,c,d)=>region([a,b,c,d]));
        }
        p.clips.push(pieces);
    }
    // Clip each shaded triangle against a convex region. Interpolate the
    // entire stream, including colors and opacity at stroke intersections.
    function cut(poly,region,ctx){
        let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity;
        for(const a of poly){
            left=Math.min(left,a[0]);right=Math.max(right,a[0]);
            low=Math.min(low,a[1]);high=Math.max(high,a[1]);
        }
        if(left>=region.right||right<=region.left||low>=region.high||high<=region.low)return null;
        for(const edge of region.edges){
            if((ctx.clipWork+=poly.length)>4000000)fail('clip too complex');
            let a=poly[poly.length-1];
            let last=((a[1]-edge.y)*edge.u-(a[0]-edge.x)*edge.v)*region.sign;
            const next=[];
            for(const b of poly){
                const now=((b[1]-edge.y)*edge.u-(b[0]-edge.x)*edge.v)*region.sign;
                if((last<0&&now>0)||(last>0&&now<0)){
                    const t=last/(last-now),v=[];
                    for(let i=0;i<a.length;i++)v.push(a[i]+(b[i]-a[i])*t);
                    next.push(v);
                }
                if(now>=0)next.push(b);
                a=b;last=now;
            }
            if(next.length<3)return null;
            poly=next;
        }
        return poly;
    }
    function fillValue(){
        return {$type:'UIElements.FillGradient',$struct:true,gradient:null,gradientType:0,addressMode:0,
            start:v2(),end:v2(),center:v2(),focus:v2(),radius:0};
    }
    function gradientCall(name,x,args){
        const k=name.slice(4);
        if(name.startsWith('get_'))return k==='gradient'?x[k]:copy(x[k]);
        if(name.startsWith('set_')){x[k]=k==='gradient'?args[0]:copy(args[0]);return}
        const value=fillValue(),linear=name==='MakeLinearGradient';
        let at=0;
        if(args[0]?.r!==undefined){
            value.gradient=S.curves.call('Gradient','.ctor',null,[]);
            const keys=[0,1].map(i=>({$type:'GradientColorKey',time:i,color:copy(args[i])}));
            S.curves.call('Gradient','set_colorKeys',value.gradient,[keys]);
            at=2;
        }else value.gradient=args[at++];
        if(linear){
            value.start=copy(args[at++]);value.end=copy(args[at++]);
        }else{
            value.gradientType=1;
            value.center=copy(args[at++]);value.radius=args[at++];value.focus=copy(args[at++]);
        }
        value.addressMode=args[at]??1;
        return value;
    }
    function textured(mesh,texture){
        const v=mesh.vertices;
        let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity;
        for(let i=0;i<v.length;i+=12){
            if(mesh.field?.[i/12]>0)continue;
            x=Math.min(x,v[i]);r=Math.max(r,v[i]);
            y=Math.min(y,v[i+1]);t=Math.max(t,v[i+1]);
        }
        for(let i=0;i<v.length;i+=12){
            v[i+6]=clamp((v[i]-x)/(r-x||1));v[i+7]=clamp((v[i+1]-y)/(t-y||1));
            for(let j=8;j<12;j++)v[i+j]=1;
        }
        mesh.texture=texture.id;
    }
    // Distance along a ray from the focus to its intersection with the
    // gradient circle. Both Painter2D and VectorImage use this field.
    function focal(center,r,origin){
        if(r<=epsilon)return ()=>0;
        const focus=point(origin.x,origin.y);
        let dir=diff(center,focus);
        if(dot(dir,dir)>=r*r){
            const d=r*.999/Math.sqrt(dot(dir,dir));
            dir=point(dir.x*d,dir.y*d);
            focus.x=center.x-dir.x;focus.y=center.y-dir.y;
        }
        const denom=r*r-dot(dir,dir);
        return p=>{
            const d=diff(p,focus),u=dot(d,dir);
            return (Math.sqrt(Math.max(0,u*u+dot(d,d)*denom))-u)/denom;
        };
    }
    function address(t,wrap,mirror){
        if(wrap)t-=Math.floor(t);
        else if(mirror)t=1-Math.abs(t-2*Math.floor(t/2)-1);
        return clamp(t);
    }
    // Split both dynamic color fields and imported atlas coordinates at
    // the same paint boundaries. Preserve the other vertex attributes.
    function paintRegions(radial,wrap,mirror,stops,between,surface){
        function split(poly,t,low){
            const dest=[];
            let a=poly[poly.length-1],inside=low?a.t<=t:a.t>=t;
            for(const b of poly){
                const next=low?b.t<=t:b.t>=t;
                if(next!==inside){
                    const w=(t-a.t)/(b.t-a.t);
                    dest.push(between(a,b,w,t));
                }
                if(next)dest.push(b);
                a=b;inside=next;
            }
            return dest;
        }
        function triangle(a,b,c,depth){
            S.step();
            const lo=Math.min(a.t,b.t,c.t),hi=Math.max(a.t,b.t,c.t);
            // The focal distance is convex. Its extrema along an edge
            // cannot hide a local maximum between two equal endpoints.
            if(radial&&depth<10){
                const ab=between(a,b,.5);
                const bc=between(b,c,.5);
                const ca=between(c,a,.5);
                const error=Math.max((a.t+b.t)*.5-ab.t,(b.t+c.t)*.5-bc.t,(c.t+a.t)*.5-ca.t);
                if(!wrap&&!mirror&&lo>=1){
                    const center=between(ab,c,1/3);
                    if(2*center.t-(a.t+b.t+c.t)/3>=1&&lo-3*error>=1)return surface([a,b,c]);
                }
                if(error>.004&&Math.max(dist(a,b),dist(b,c),dist(c,a))>.75){
                    triangle(a,ab,ca,depth+1);triangle(ab,b,bc,depth+1);
                    triangle(bc,c,ca,depth+1);triangle(ab,bc,ca,depth+1);
                    return;
                }
            }
            const begin=mirror||wrap?Math.floor(lo):0,end=mirror||wrap?Math.floor(hi):0;
            if(end-begin>65535||!Number.isSafeInteger(begin)||!Number.isSafeInteger(end))fail('gradient span too large');
            let rest=[a,b,c];
            for(let i=begin;i<=end;i++){
                const reverse=mirror&&Math.abs(i%2)===1;
                for(let j=0;j<stops.length;j++){
                    if(j===0&&i>begin)continue;
                    const t=i+(reverse?1-stops[stops.length-1-j]:stops[j]);
                    if(t<=lo||t>=hi)continue;
                    surface(split(rest,t,true));
                    rest=split(rest,t,false);
                }
            }
            surface(rest);
        }
        return triangle;
    }
    // Keep the color field in painter coordinates. Splitting at color and
    // alpha keys avoids dark bands on wide triangles and preserves a hard
    // address seam. Subdivide curved regions only where the field bends.
    function shaded(mesh,ctx,style,transform){
        const g=style.gradient,wrap=style.addressMode===0,mirror=style.addressMode===2;
        const radial=style.gradientType===1,r=Math.abs(style.radius),focus=copy(style.focus);
        const axis=diff(style.end,style.start),extent=dot(axis,axis);
        const distance=radial&&(transform?focal(point(.5,.5),.5,point((focus.x+1)*.5,(1-focus.y)*.5)):
            // The non-UV overload encodes focus relative to the centre
            // with the same upward Y axis as the gradient atlas.
            focal(style.center,r,point(focus.x,2*style.center.y-focus.y)));
        function field(x,y){
            const p=point(x+ctx.w/2,ctx.h/2-y);
            // Unity's vector importer supplies a painter-to-UV matrix.
            // Unit UVs follow the same convention as gradient atlas fills.
            if(transform){
                const m=transform,u=m.m00*p.x+m.m01*p.y+m.m03;
                return radial?distance(point(u,m.m10*p.x+m.m11*p.y+m.m13)):u;
            }
            return radial?distance(p):extent?dot(diff(p,style.start),axis)/extent:0;
        }
        function shade(t){
            return S.curves.gradient(g,address(t,wrap,mirror));
        }
        const raw=mesh.vertices,idx=mesh.indices,cache=[],fieldAt=mesh.field;
        if(fieldAt)mesh.field=[];
        mesh.vertices=[];mesh.indices=[];
        const stops=Array.from(new Set([0,1,...g.colorKeys.map(c=>c.time),...g.alphaKeys.map(c=>c.time)])).sort((a,b)=>a-b);
        function make(x,y,t=field(x,y),edge){
            if(!Number.isFinite(t))fail('invalid gradient');
            return {x,y,t,edge};
        }
        const at=i=>cache[i]||(cache[i]=make(raw[i*12],raw[i*12+1],undefined,fieldAt?.[i]??-1));
        function surface(poly){
            if(poly.length<3)return;
            room(mesh,poly.length,3*(poly.length-2));
            const start=mesh.vertices.length/12;
            const center=poly.reduce((n,b)=>n+b.t,0)/poly.length;
            for(const p of poly){
                const adjusted=wrap||g.mode===1?p.t+(center-p.t)*.000001:p.t;
                const c=shade(adjusted);
                if(fieldAt)mesh.field.push(p.edge);
                mesh.vertices.push(p.x,p.y,0,0,0,1,0,0,c.r,c.g,c.b,c.a);
            }
            for(let i=2;i<poly.length;i++)face(mesh,start,start+i-1,start+i);
        }
        const between=(a,b,w,t)=>make(a.x+(b.x-a.x)*w,a.y+(b.y-a.y)*w,t,
            fieldAt?a.edge+(b.edge-a.edge)*w:undefined);
        const triangle=paintRegions(radial,wrap,mirror,stops,between,surface);
        for(let i=0;i<idx.length;i+=3)triangle(at(idx[i]),at(idx[i+1]),at(idx[i+2]),0);
    }
    function paint(p,draw,rule){
        if(!p.ctx.element){
            const b=p.ctx.current;
            if(b?.indices.length){
                const starts=b.starts||(b.starts=[]);
                if(starts[starts.length-1]!==b.indices.length)starts.push(b.vertices.length,b.indices.length);
            }
        }
        const gradient=draw===fill?p.fillGradient:p.strokeFillGradient;
        const active=draw===fill?p.fillMode:p.strokeMode;
        const texture=active==='fillTexture'?p.fillTexture:null;
        const colored=(active==='fillGradient'||active==='strokeFillGradient')&&gradient?.gradient;
        if(!p.clips.length&&!colored&&!texture&&p.opacity===1)return draw(p,rule);
        const ctx=p.ctx;
        if(p.clips.some(parts=>!parts.length))return;
        const mesh={vertices:[],indices:[]};
        draw(p,rule,mesh);
        if(colored)shaded(mesh,ctx,gradient,p.fillTransform);
        else if(texture)textured(mesh,texture);
        if(p.opacity!==1)for(let i=11;i<mesh.vertices.length;i+=12)mesh.vertices[i]*=p.opacity;
        clipped(p,mesh);
    }
    function clipped(p,mesh){
        const ctx=p.ctx,vertices=[],slots=new Map();
        function get(i){
            if(vertices[i])return vertices[i];
            const a=vertices[i]=mesh.vertices.slice(i*12,i*12+12);
            if(mesh.field)a.push(mesh.field[i]??-1);
            return a;
        }
        function put(b,a){
            let id=slots.get(a);
            if(id===undefined){
                room(b,1,0);
                id=b.vertices.length/12;
                if(mesh.field)(b.field||(b.field=[]))[id]=a[12];
                b.vertices.push(...(mesh.field?a.slice(0,12):a));
                slots.set(a,id);
            }
            return id;
        }
        for(let i=0;i<mesh.indices.length;i+=3){
            let pieces=[[get(mesh.indices[i]),get(mesh.indices[i+1]),get(mesh.indices[i+2])]];
            for(const regions of p.clips){
                const next=[];
                for(const poly of pieces)for(const r of regions){
                    if(++ctx.clipWork>4000000)fail('clip too complex');
                    const result=cut(poly,r,ctx);
                    if(result)next.push(result);
                }
                pieces=next;
                if(!pieces.length)break;
            }
            for(const poly of pieces){
                const b=batch(ctx,{id:mesh.texture});
                room(b,0,3*(poly.length-2));
                const start=put(b,poly[0]);
                let previous=put(b,poly[1]);
                for(let j=2;j<poly.length;j++){
                    const current=put(b,poly[j]);
                    face(b,start,previous,current);
                    previous=current;
                }
            }
        }
    }
    // A detached fill becomes a reusable VectorImage. Record a unit
    // distance field, not a fixed alpha rim: the panel can draw it at
    // different scales and orientations without rebuilding the path.
    // The field varies from -1 at the fan centre to 0 at the path and
    // +1 at the two-unit extrusion, like a flat edge in the importer.
    function outlined(b,ctx,q,c){
        let x=0,y=0;
        for(const v of q){x+=v.x;y+=v.y}
        const centre=point(x/q.length,y/q.length),field=b.field||(b.field=[]);
        function add(p,value){
            const id=vertex(b,ctx,p,c);
            field[id]=value;
            return id;
        }
        room(b,1+3*q.length,9*q.length);
        const mid=add(centre,-1),first=add(q[0],0);
        let last=first;
        for(let i=0;i<q.length;i++){
            const a=q[i],d=q[(i+1)%q.length],n=dir(a,d);
            const end=i===q.length-1?first:add(d,0);
            if(n){
                const out=perp(n),length=dot(out,diff(a,centre))>0?2:-2;
                const f=add(plus(a,out,length),1),g=add(plus(d,out,length),1);
                face(b,mid,last,end);
                face(b,last,f,g);face(b,last,g,end);
            }
            last=end;
        }
    }
    // A sweep yields adjacent trapezoids. Only the exposed parts of a
    // side should fade. Split a horizontal side at the ends of spans in
    // the neighbouring row. A fully shared side stays solid.
    function wedge(b,ctx,centre,tint){
        const field=b.field||(b.field=[]);
        function put(p,c,f){
            const i=vertex(b,ctx,p,c);
            field[i]=f;
            return i;
        }
        room(b,1,0);
        const mid=put(centre,tint,-1);
        return (a,d,exposed,start=tint,end=start)=>{
            const u=dir(a,d);
            if(!u)return;
            room(b,exposed?4:2,exposed?9:3);
            const left=put(a,start,exposed?0:-1),right=put(d,end,exposed?0:-1);
            face(b,mid,left,right);
            if(exposed){
                const normal=perp(u),k=dot(normal,diff(a,centre))>0?2:-2;
                const f=put(plus(a,normal,k),start,1),g=put(plus(d,normal,k),end,1);
                face(b,left,f,g);face(b,left,g,right);
            }
        };
    }
    function fillSpans(b,ctx,paths,odd,c){
        const starts=new Map(),ends=new Map(),spans=[];
        function side(table,a,d){
            if(d.x-a.x<epsilon)return;
            let row=table.get(a.y);
            if(!row)table.set(a.y,row=[]);
            row.push([a.x,d.x]);
        }
        sweep(paths,odd,(a,d,e,f)=>{
            const prev=spans[spans.length-1];
            const touch=prev&&prev.a.y===a.y&&prev.f.y===f.y&&
                Math.abs(prev.d.x-a.x)<epsilon&&Math.abs(prev.e.x-f.x)<epsilon;
            if(touch)prev.right=false;
            spans.push({a,d,e,f,left:!touch,right:true});
            side(starts,a,d);side(ends,f,e);
            if(spans.length>16383)fail('mesh budget exceeded');
        });
        function horizontal(edge,a,d,row){
            if(d.x-a.x<epsilon)return;
            if(!row)return edge(a,d,true);
            let start=a.x,lo=0,hi=row.length;
            while(lo<hi){
                const at=(lo+hi)>>1;
                if(row[at][1]<=start)lo=at+1;
                else hi=at;
            }
            const cut=(x,out)=>{
                const end=Math.min(d.x,x);
                if(end>start+epsilon)edge(point(start,a.y),point(end,a.y),out);
                start=Math.max(start,end);
            };
            for(let i=lo;i<row.length&&start<d.x;i++){
                S.step();
                cut(row[i][0],true);
                cut(row[i][1],false);
            }
            cut(d.x,true);
        }
        for(const {a,d,e,f,left,right} of spans){
            S.step();
            const edge=wedge(b,ctx,mid(mid(a,d),mid(f,e)),c);
            edge(a,f,left);edge(d,e,right);
            horizontal(edge,a,d,ends.get(a.y));
            horizontal(edge,f,e,starts.get(f.y));
        }
    }
    function fill(p,rule,target){
        const ctx=p.ctx,c=p.fillColor,paths=p.paths.filter(q=>q.length>=3);
        if(!paths.length)return;
        const b=target||batch(ctx);
        if(disjoint(paths)&&paths.every(convex)){
            for(const q of paths){
                if(!ctx.element)outlined(b,ctx,q,c);
                else fan(b,ctx,q[0],q.slice(1),c);
            }
        }else if(!ctx.element)fillSpans(b,ctx,paths,rule===1,c);
        else sweep(paths,rule===1,(a,d,e,f)=>quad(b,ctx,a,d,e,f,c));
    }

    function setPattern(p,args){
        const values=args.length===2?args:args[0],buffer=Array.isArray(values)?values:values.values;
        const first=Array.isArray(values)?0:values.first,pattern=[];
        let total=0;
        for(let i=0;i<values.length;i++){
            S.step();
            const length=buffer[first+i];
            if(!Number.isFinite(length))fail('non-finite dash length');
            if(length<0&&values.length>1){p.dashes=[];return}
            pattern.push(length);
            total+=length;
        }
        p.dashes=pattern.length>1&&total<Math.fround(.001)?[]:pattern;
    }
    function readPattern(p,destination){
        const n=p.dashes.length;
        if(!destination.length)return n;
        if(destination.length<n){S.adapter.log?.('Painter2D.GetDashPattern destination too small');return 0}
        const direct=Array.isArray(destination);
        for(let i=0;i<n;i++){
            S.step();
            S.put(direct?destination:destination.values,direct?i:destination.first+i,p.dashes[i]);
        }
        return n;
    }
    // Distance along the original path drives both the pattern and gradient.
    // Preserve bends within a dash so joins and caps only occur at true ends.
    function splitStroke(p){
        const pattern=p.dashes;
        if(pattern.length<2)return p.paths;
        if(!Number.isFinite(p.dashOffset))fail('invalid dash offset');
        const n=pattern.length,period=pattern.reduce((a,b)=>a+b,0)*(n%2?2:1);
        const result=[];
        let work=0;
        for(const path of p.paths){
            if(path.length<2)continue;
            const begin=result.length;
            let index=0,phase=p.dashOffset%period;
            if(phase<0)phase+=period;
            while(phase>0&&phase>=pattern[index%n]){
                if(++work>131072)fail('dash pattern too complex');
                phase-=pattern[index++%n];
            }
            let remain=pattern[index%n]-phase,run=null,base=0;
            for(let i=0;i<path.length-(path.closed?0:1);i++){
                const a=path[i],b=path[(i+1)%path.length],length=dist(a,b),unit=dir(a,b);
                if(!unit)continue;
                let position=0;
                while(position<length){
                    if(++work>131072)fail('dash pattern too complex');
                    const delta=Math.min(remain,length-position);
                    if(index%2===0){
                        const start=position===0?a:plus(a,unit,position);
                        if(delta>0){
                            if(!run){run=[start];run.distance=base+position;result.push(run)}
                            run.push(delta===length-position?b:plus(start,unit,delta));
                        }else if(p.lineCap===1){
                            const dot=[start];
                            dot.distance=base+position;result.push(dot);
                        }
                    }else if(delta>0)run=null;
                    position+=delta;
                    remain-=delta;
                    if(remain<=0)remain=pattern[++index%n];
                }
                base+=length;
            }
            // On a closed contour the first and last visible intervals
            // may be one continuous dash crossing the initial vertex.
            const head=result[begin],tail=result[result.length-1];
            if(path.closed&&head?.length>1&&tail.length>1&&head[0]===path[0]&&tail[tail.length-1]===path[0]){
                if(head===tail){head.pop();head.closed=true}
                else{
                    for(let j=1;j<head.length;j++)tail.push(head[j]);
                    result[begin]=tail;result.pop();
                }
            }
            for(let j=begin;j<result.length;j++)result[j].extent=base;
        }
        return result;
    }
    function stroke(p,rule,target){
        const ctx=p.ctx,r=p.lineWidth/2;
        if(r<=0)return;
        if(!Number.isFinite(r))fail('invalid stroke width');
        const b=target||batch(ctx);
        for(const q of splitStroke(p)){
            const ink=length=>{
                if(!p.strokeGradient)return p.strokeColor;
                const at=(length+(q.distance||0))/(q.extent||total);
                return S.curves.gradient(p.strokeGradient,at>1?at-1:at);
            };
            if(q.length<2){
                if(q.extent&&q.length&&p.lineCap===1)fan(b,ctx,q[0],arcPoints(q[0],r,0,tau),ink(0));
                continue;
            }
            const segs=[];
            let length=0;
            for(let i=0;i<q.length-(q.closed?0:1);i++){
                const a=q[i],d=q[(i+1)%q.length],u=dir(a,d);
                if(!u)continue;
                const normal=perp(u),span=dist(a,d);
                segs.push({a,d,u,normal,span,t:length,
                    start:[plus(a,normal,r),plus(a,normal,-r)],
                    end:[plus(d,normal,r),plus(d,normal,-r)]});
                length+=span;
            }
            if(!segs.length)continue;
            const total=length;
            // Share inner corners between adjacent strips. The outer corner
            // is a miter, a bevel or a circular fan according to lineJoin.
            for(let i=q.closed?0:1;i<segs.length;i++){
                const l=segs[(i||segs.length)-1],h=segs[i];
                const turn=Math.atan2(cross(l.u,h.u),dot(l.u,h.u));
                if(Math.abs(turn)<epsilon)continue;
                const sign=Math.sign(turn),outside=sign>0?1:0,inside=1-outside;
                const pivot=h.a,back=r*Math.tan(Math.abs(turn)/2);
                if(back<Math.min(l.span,h.span)){
                    l.end[inside]=h.start[inside]=plus(l.end[inside],l.u,-back);
                }else l.end[inside]=h.start[inside]=pivot;
                if(p.lineJoin===0&&Math.hypot(back,r)<=p.miterLimit*r){
                    l.end[outside]=h.start[outside]=plus(l.end[outside],l.u,back);
                }else{
                    const from=l.end[outside],to=h.start[outside];
                    const start=Math.atan2(from.y-pivot.y,from.x-pivot.x);
                    const edge=p.lineJoin===2?arcPoints(pivot,r,start,turn):[from,to];
                    fan(b,ctx,h.start[inside],edge,ink(h.t));
                }
            }
            for(const s of segs){
                const start=ink(s.t),end=ink(s.t+s.span);
                if(ctx.element){
                    quad(b,ctx,s.start[0],s.start[1],s.end[1],s.end[0],start,end);
                    continue;
                }
                // Keep the seam between consecutive strips opaque. Round
                // caps have their own fan, butt caps end on the strip.
                const edge=wedge(b,ctx,mid(mid(...s.start),mid(...s.end)),ink(s.t+s.span/2));
                const cap=!q.closed&&p.lineCap!==1;
                edge(s.start[0],s.start[1],cap&&s===segs[0],start);
                edge(s.end[0],s.end[1],cap&&s===segs[segs.length-1],end);
                edge(s.start[0],s.end[0],true,start,end);
                edge(s.start[1],s.end[1],true,start,end);
            }
            if(!q.closed&&p.lineCap===1){
                const first=segs[0],last=segs[segs.length-1];
                const angle=s=>Math.atan2(s.normal.y,s.normal.x);
                fan(b,ctx,first.a,arcPoints(first.a,r,angle(first),Math.PI),ink(0));
                fan(b,ctx,last.d,arcPoints(last.d,r,angle(last)+Math.PI,Math.PI),ink(length));
            }
        }
    }
    function reset(p){
        const ctx=p.ctx;
        ctx.current=null;
        ctx.batches.length=0;
        ctx.count=ctx.clipWork=0;
        Object.assign(p,create(null,0,0).painter,{ctx});
    }
    // Detached coordinates use the same reflected Y axis as a panel of
    // size zero. Take a snapshot in positive-down image coordinates,
    // independent of further painting, disposal or a change of panel size.
    function save(p,image){
        const ctx=p.ctx;
        if(ctx.element){S.adapter.log?.('SaveToVectorImage requires a detached Painter2D');return 0}
        if(!image||image.$dead)throw S.exception('Missing VectorImage','System.NullReferenceException');
        let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,count=0;
        const draws=[];
        for(const b of ctx.batches){
            if(!b.indices.length)continue;
            count+=b.vertices.length/12;
            if(count>65535)fail('vector image vertex budget exceeded');
            if(!b.vertices.every(Number.isFinite))fail('non-finite vertex');
            // Keep the nominal bounds of each fill. A source rectangle
            // that selects one icon in a sprite sheet must not pick up a
            // neighbour's antialias fringe.
            let start=0,from=0;
            const cuts=b.starts||[];
            for(let k=0;k<=cuts.length;k+=2){
                const end=cuts[k]??b.vertices.length,to=cuts[k+1]??b.indices.length;
                if(to>from){
                    const arcs=[],v=b.vertices.slice(start,end);
                    let x=Infinity,y=Infinity,r=-Infinity,t=-Infinity;
                    for(let i=0;i<v.length;i+=12){
                        const f=b.field?.[(start+i)/12];
                        if(f!=null){
                            if(!Number.isFinite(f))fail('non-finite edge coverage');
                            arcs.push(i/12,Math.max(f,0),1+f,-9999.9,-9999.9);
                            if(f>0)continue;
                        }
                        x=Math.min(x,v[i]);r=Math.max(r,v[i]);
                        y=Math.min(y,-v[i+1]);t=Math.max(t,-v[i+1]);
                    }
                    if(x<r&&y<t){
                        left=Math.min(left,x);right=Math.max(right,r);
                        top=Math.min(top,y);bottom=Math.max(bottom,t);
                        draws.push({texture:b.texture,vertices:v,indices:b.indices.slice(from,to).map(i=>i-start/12),
                            arcs,bounds:[x,y,r,t]});
                    }
                }
                start=end;from=to;
            }
        }
        for(const b of draws){
            b.bounds[0]-=left;b.bounds[2]-=left;
            b.bounds[1]-=top;b.bounds[3]-=top;
            for(let i=0;i<b.vertices.length;i+=12){
                b.vertices[i]-=left;
                b.vertices[i+1]=-b.vertices[i+1]-top;
            }
        }
        if(image.vertices||image.indices){
            liveVectors.delete(image);
            image.vertices=image.indices=image.settings=image.atlas=image.size=null;
        }
        image.draws=draws;
        image.width=draws.length?right-left:0;
        image.height=draws.length?bottom-top:0;
        return 1;
    }
    // The managed vector module builds ScriptableObjects with Unity's own
    // vertex layout. Resolve them at draw time and keep the packed stream
    // private so clones and saved objects never duplicate the buffers.
    const liveVectors=new WeakMap();
    function vectorData(image){
        if(!image||image.$dead||!image.vertices&&!image.indices)return image;
        const {vertices,indices,settings,atlas,size}=image;
        const width=size?.x??0,height=size?.y??0;
        const previous=liveVectors.get(image);
        if(previous&&previous.vertices===vertices&&previous.indices===indices&&previous.settings===settings&&
            previous.atlas===atlas&&previous.width===width&&previous.height===height)return previous;
        if(!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0)fail('invalid vector size');
        const result={vertices,indices,settings,atlas,width,height,draws:[]};
        if(!indices?.length){liveVectors.set(image,result);return result}
        if(!vertices?.length||vertices.length>65535||indices.length%3||indices.length>1048575||
            indices.some(i=>!Number.isInteger(i)||i<0||i>=vertices.length))fail('invalid vector indices');
        const stream=[],batch={vertices:stream,indices:Array.from(indices)};
        for(const v of vertices){
            const p=v?.position,t=v?.uv,c=v?.tint;
            if(!Number.isFinite(p?.x)||!Number.isFinite(p?.y)||!Number.isFinite(t?.x)||!Number.isFinite(t?.y)||
                !c||![c.r,c.g,c.b,c.a].every(n=>Number.isInteger(n)&&n>=0&&n<=255))fail('invalid vector vertex');
            if(v.vertexFlags&8){
                const r=v.circle;
                if(!r||![r.x,r.y,r.z,r.w].every(Number.isFinite))fail('invalid vector coverage');
                (batch.arcs||(batch.arcs=[])).push(stream.length/12,r.x,r.y,r.z,r.w);
            }
            stream.push(p.x,p.y,0,0,0,1,t.x,t.y,c.r/255,c.g/255,c.b/255,c.a/255);
        }
        if(atlas&&!atlas.$dead){
            const w=atlas.width,h=atlas.height;
            if(!atlas.id||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096||
                !settings?.length||settings.length>65536)fail('invalid vector atlas');
            const palette=[],ranges=[],used=new Map();
            let last=-1;
            for(let i=0;i<indices.length;i+=3){
                const slot=vertices[indices[i]].settingIndex;
                if(!Number.isInteger(slot)||slot<0||slot>=settings.length||
                    vertices[indices[i+1]].settingIndex!==slot||vertices[indices[i+2]].settingIndex!==slot)
                    fail('invalid vector paint slot');
                if(last===slot)continue;
                if(!used.has(slot)){
                    const v=settings[slot],r=v?.location,f=v?.radialFocus;
                    if(!r||!f||![r.x,r.y,r.width,r.height,v.gradientType,v.addressMode].every(Number.isInteger))
                        fail('invalid vector paint slot');
                    used.set(slot,palette.length);
                    palette.push([r.x,r.y,r.width,r.height,v.gradientType,v.addressMode,f.x,f.y]);
                }
                ranges.push(i,used.get(slot));last=slot;
            }
            batch.texture=atlas.id;
            batch.paints={width:w,height:h,palette,ranges};
        }
        result.draws.push(batch);
        liveVectors.set(image,result);
        return result;
    }
    // IsArc marks analytic coverage on a vector triangle. XY is the
    // outside unit disk, ZW the hole. Unity extrudes flat edges too.
    // Replace both distance tests with narrow vertex-alpha strips before
    // splitting atlas paints. This also works for a plain unlit panel.
    const edgeCache=new WeakMap();
    function vectorEdges(item,cos,sin,scale){
        const {arcs,vertices:raw,indices:order,paints}=item;
        if(!arcs?.length)return item;
        const w=scale.x,h=scale.y,hit=edgeCache.get(item);
        if(hit&&hit.cos===cos&&hit.sin===sin&&hit.w===w&&hit.h===h)return hit.mesh;
        const mesh={texture:item.texture,vertices:[],indices:[]};
        const points=new Map(),rings=new Map();
        if(raw.length%12||arcs.length%5||order.length%3||arcs.length>5*65535)
            fail('invalid vector coverage');
        for(let i=0;i<arcs.length;i+=5){
            const id=arcs[i],ring=arcs.slice(i+1,i+5);
            if(!Number.isInteger(id)||id<0||id>=raw.length/12||rings.has(id)||!ring.every(Number.isFinite))
                fail('invalid vector coverage');
            rings.set(id,ring);
        }
        function at(i){
            if(!Number.isInteger(i)||i<0||i>=raw.length/12)fail('invalid vector index');
            if(!points.has(i))points.set(i,{v:raw.slice(12*i,12*i+12),r:rings.get(i)});
            return points.get(i);
        }
        function mix(a,b,t){
            const blend=(v,i)=>v+(b.v[i]-v)*t;
            return {v:a.v.map(blend),r:a.r.map((v,i)=>v+(b.r[i]-v)*t)};
        }
        function id(a){
            if(a.id==null){
                room(mesh,1,0);
                a.id=mesh.vertices.length/12;
                mesh.vertices.push(...a.v);
            }
            return a.id;
        }
        function emit(a,b,c){
            if(!a.v[11]&&!b.v[11]&&!c.v[11])return;
            room(mesh,0,3);
            mesh.indices.push(id(a),id(b),id(c));
        }
        function clip(poly,sign,side){
            const result=[];
            let a=poly[poly.length-1],d=side*(a.f-sign*a.w);
            for(const b of poly){
                const e=side*(b.f-sign*b.w);
                if(d*e<0){
                    const t=d/(d-e),p=mix(a,b,t);
                    p.w=a.w+(b.w-a.w)*t;p.f=sign*p.w;
                    result.push(p);
                }
                if(e<=0)result.push(b);
                a=b;d=e;
            }
            return result;
        }
        function fan(poly,finish){
            for(let i=2;i<poly.length;i++)finish(poly[0],poly[i-1],poly[i]);
        }
        // Differentiate the two affine circle coordinates in the output
        // plane. In particular a 2x scaled icon still has a one pixel rim.
        function band(a,b,c,k,finish){
            const ax=(b.v[0]-a.v[0])*w,ay=(b.v[1]-a.v[1])*h;
            const bx=(c.v[0]-a.v[0])*w,by=(c.v[1]-a.v[1])*h;
            const det=ax*by-ay*bx;
            if(Math.abs(det)<1e-10)return;
            function slope(i){
                const p=b.r[i]-a.r[i],q=c.r[i]-a.r[i];
                const x=(p*by-q*ay)/det,y=(ax*q-bx*p)/det;
                return [cos*x-sin*y,sin*x+cos*y];
            }
            const [ux,uy]=slope(k),[vx,vy]=slope(k+1);
            const width=Math.hypot(ux,vx)+Math.hypot(uy,vy);
            const sign=k?-1:1;
            // Do not store per-triangle derivatives on shared input vertices.
            function sample(p){
                const u=p.r[k],v=p.r[k+1],n=Math.hypot(u,v);
                function change(x,y){
                    return Math.sqrt(Math.max(0,n*n+2*Math.abs(u*x+v*y)+x*x+y*y))-n;
                }
                return {v:p.v,r:p.r,f:sign*(n-1),w:Math.max(1e-8,change(ux,vx)+change(uy,vy))};
            }
            // Distance is convex. A chord can hide an entire circle, even
            // when all three endpoints have zero coverage. Split in the
            // direction of greatest curvature, leaving straight edges alone.
            function paint(p,q,r,depth){
                S.step();
                const high=Math.max(p.f,q.f,r.f),low=Math.min(p.f,q.f,r.f);
                if(k?low>=width*.5:high<=-width*.5){
                    if(!k)finish(p,q,r);
                    return;
                }
                if(k?high<=-width*.5:low>=width*.5){
                    // The unit disk cannot reach a triangle separated by
                    // a supporting line beyond the full antialias fringe.
                    const u=(p.r[k]+q.r[k]+r.r[k])/3,v=(p.r[k+1]+q.r[k+1]+r.r[k+1])/3;
                    const far=t=>t.r[k]*u+t.r[k+1]*v;
                    if(Math.min(far(p),far(q),far(r))>Math.hypot(u,v)*(1+width*.5)){
                        if(k)finish(p,q,r);
                        return;
                    }
                }
                if(depth<18){
                    const error=(x,y)=>Math.abs(x.f+y.f-sign*(Math.hypot(x.r[k]+y.r[k],x.r[k+1]+y.r[k+1])-2));
                    const e=error(p,q),f=error(q,r),g=error(r,p);
                    if(Math.max(e,f,g)>Math.max(.000001,width*.023)){
                        if(f>e&&f>=g)[p,q,r]=[q,r,p];
                        else if(g>e)[p,q,r]=[r,p,q];
                        const m=sample(mix(p,q,.5));
                        paint(p,m,r,depth+1);
                        paint(m,q,r,depth+1);
                        return;
                    }
                }
                const corners=[p,q,r];
                const solid=clip(corners,-.5,1);
                fan(solid,finish);
                const start=clip(corners,-.5,-1);
                if(start.length<3)return;
                const fade=clip(start,.5,1);
                for(let i=0;i<fade.length;i++){
                    const t=fade[i];
                    const v=t.v.slice();
                    v[11]*=clamp(.5-t.f/t.w);
                    fade[i]={v,r:t.r};
                }
                fan(fade,finish);
            }
            paint(sample(a),sample(b),sample(c),0);
        }
        let cursor=0,paint=-1;
        const ranges=[];
        for(let i=0;i<order.length;i+=3){
            if(paints&&paints.ranges[cursor]===i){
                paint=paints.ranges[cursor+1];cursor+=2;
            }
            const first=mesh.indices.length,a=at(order[i]),b=at(order[i+1]),c=at(order[i+2]);
            if(!a.r&&!b.r&&!c.r)emit(a,b,c);
            else{
                if(!a.r||!b.r||!c.r)fail('mixed vector arc flags');
                const hole=[a,b,c].some(t=>t.r[2]>-9000&&t.r[3]>-9000&&(t.r[2]||t.r[3]));
                band(a,b,c,0,hole?(x,y,z)=>band(x,y,z,2,emit):emit);
            }
            if(paints&&first<mesh.indices.length&&ranges[ranges.length-1]!==paint)ranges.push(first,paint);
        }
        if(paints){
            if(cursor!==paints.ranges.length||!cursor||paints.ranges[0]!==0)fail('invalid vector range');
            if(ranges.length)mesh.paints={...paints,ranges};
        }
        edgeCache.set(item,{cos,sin,w,h,mesh});
        return mesh;
    }
    // A paint can share triangles with the same atlas but sample a
    // different row. Convert its unit UVs to texel centers once. Retain the
    // original object for cloning and keep generated geometry out of saves.
    const vectorCache=new WeakMap();
    function vectorMesh(item){
        if(!item.paints)return item;
        let mesh=vectorCache.get(item);
        if(mesh)return mesh;
        const {width,height,ranges,palette}=item.paints;
        const raw=item.vertices,order=item.indices;
        if(!(width>0&&height>0)||!ranges?.length||ranges.length%2||ranges[0]!==0||
            !palette?.length||raw.length%12||order.length%3)fail('invalid vector atlas');
        mesh={texture:item.texture,vertices:[],indices:[]};
        const renderers=new Map();
        function renderer(key){
            const paint=palette[key];
            if(paint?.length!==8||!paint.every(Number.isFinite))fail('invalid vector paint');
            const [x,y,w,h,kind,mode,fx,fy]=paint;
            if(w<1||h<1||x<0||y<0||x+w>width||y+h>height||kind<0||kind>1||mode<0||mode>2)
                fail('invalid vector paint bounds');
            const radial=kind===1,wrap=mode===0,mirror=mode===2;
            const distance=radial&&focal(point(.5,.5),.5,point((fx+1)*.5,(1-fy)*.5));
            const field=(u,v)=>radial?distance(point(u,v)):u;
            const points=new Map();
            function at(i){
                let a=points.get(i);
                if(a)return a;
                const j=i*12;
                if(!Number.isInteger(i)||i<0||j+12>raw.length)fail('invalid vector index');
                const u=raw[j+6],v=raw[j+7],t=field(u,v);
                if(!Number.isFinite(t+v))fail('invalid vector coordinates');
                a={x:raw[j],y:raw[j+1],u,v,t,c:raw.slice(j+8,j+12)};
                points.set(i,a);
                return a;
            }
            function between(a,b,k,t){
                const mix=(l,r)=>l+(r-l)*k;
                const u=mix(a.u,b.u),v=mix(a.v,b.v);
                return {x:mix(a.x,b.x),y:mix(a.y,b.y),u,v,t:t??field(u,v),
                    c:a.c.map((q,i)=>mix(q,b.c[i]))};
            }
            function corner(a,period){
                // Repeated spans need two vertices at opposite ends of the
                // ramp. Sharing those across the seam interpolates backward.
                if(a.id!==undefined&&(!wrap||a.period===period))return a.id;
                const u=wrap?clamp(a.t-period):address(a.t,false,mirror);
                const v=h===1?0:address(a.v,wrap,mirror);
                room(mesh,1,0);
                a.id=mesh.vertices.length/12;a.period=period;
                mesh.vertices.push(a.x,a.y,0,0,0,1,(x+.5+u*(w-1))/width,(y+.5+v*(h-1))/height,...a.c);
                return a.id;
            }
            function surface(poly){
                if(poly.length<3)return;
                const period=wrap?Math.floor(poly.reduce((n,a)=>n+a.t,0)/poly.length):0;
                room(mesh,0,3*(poly.length-2));
                const first=corner(poly[0],period);
                let last=corner(poly[1],period);
                for(let i=2;i<poly.length;i++){
                    const next=corner(poly[i],period);
                    mesh.indices.push(first,last,next);
                    last=next;
                }
            }
            const triangle=paintRegions(radial,wrap,mirror,[0,1],between,surface);
            return (i,j,k)=>triangle(at(i),at(j),at(k),0);
        }
        for(let r=0;r<ranges.length;r+=2){
            const start=ranges[r],key=ranges[r+1],end=ranges[r+2]??order.length;
            if(!(end>start)||end>order.length||end%3||!Number.isInteger(key))fail('invalid vector range');
            if(!renderers.has(key))renderers.set(key,renderer(key));
            const triangle=renderers.get(key);
            for(let i=start;i<end;i+=3)triangle(order[i],order[i+1],order[i+2]);
        }
        vectorCache.set(item,mesh);
        return mesh;
    }
    function drawVector(ctx,image,offset,angle,scale,userData=0,crop=null){
        if(!image||image.$dead)return;
        if(!image.draws)image=vectorData(image);
        if(!image.draws)return;
        const r=radians(angle),cos=Math.cos(r),sin=Math.sin(r);
        if(!Number.isFinite(cos+sin+offset.x+offset.y+scale.x+scale.y))fail('invalid image transform');
        for(const source of image.draws){
            if(crop&&source.bounds){
                const [x,y,r,bottom]=source.bounds;
                if(x>=crop[2]||r<=crop[0]||y>=crop[3]||bottom<=crop[1])continue;
            }
            const item=vectorMesh(vectorEdges(source,cos,sin,scale));
            if(!item.indices.length)continue;
            const b=batch(ctx,{id:item.texture}),v=item.vertices,base=b.vertices.length/12,idx=item.indices;
            room(b,v.length/12,idx.length);
            if(ctx.modifiers)b.userData=userData;
            for(let i=0;i<v.length;i+=12){
                const x=v[i]*scale.x,y=v[i+1]*scale.y;
                b.vertices.push(offset.x+cos*x-sin*y-ctx.w/2,ctx.h/2-offset.y-sin*x-cos*y,
                    0,0,0,1,v[i+6],v[i+7],v[i+8],v[i+9],v[i+10],v[i+11]);
            }
            for(let i=0;i<idx.length;i+=3)face(b,base+idx[i],base+idx[i+1],base+idx[i+2]);
        }
    }
    function call(kind,name,x,args,set,generic){
        if(meshes&&(kind==='DrawData'||kind==='MeshModificationContext'||kind==='DrawDataEnumerator'||
            kind==='DrawDataEnumerable'||kind==='UIMesh'||kind==='TempMeshAllocator'||kind==='Vertex'||
            kind==='MeshGenerationContext'&&(name==='AllocateTempMesh'||name==='GetTempMeshAllocator')))
            return meshes.call(kind,name,x,args,set);
        if(kind==='FillGradient')return gradientCall(name,x,args);
        if(kind==='VectorImage'){
            if(name==='.ctor')return S.createAsset('UIElements.VectorImage');
            if(name==='get_width'||name==='get_height'){
                const width=name==='get_width';
                return x.size?(width?x.size.x:x.size.y):x[name.slice(4)]||0;
            }
        }
        if(kind==='Painter2D'&&name==='.ctor')return create(null,0,0).painter;
        const ctx=kind==='MeshGenerationContext'?x:x?.ctx;
        if(kind==='Painter2D'&&name==='Dispose'){
            if(ctx?.active){reset(x);ctx.active=false}
            return;
        }
        if(!ctx?.active)fail('context is only valid while generating visual content');
        const [a,b,c,d,e]=args;
        if(kind==='MeshGenerationContext'){
            if(name==='get_visualElement')return x.element;
            if(name==='get_painter2D')return x.painter;
            if(name==='Allocate')return allocate(x,a,b,c);
            if(name==='DrawVectorImage')return drawVector(x,a,b,c,d,e);
            if(name==='DrawMesh'){
                const input=S.get(a),complete=input?.$type==='UIElements.UIMesh';
                if(meshes&&(complete||ctx.modifiers)){
                    const mesh=complete?copy(input):{vertices:a,indices:b};
                    if(!mesh.vertices?.size||!mesh.indices?.size)return;
                    const texture=complete?b:c;
                    x.current=null;
                    const batchData=batch(x,texture);
                    batchData.mesh=mesh;batchData.userData=generic==='System.Int32'?args[args.length-1]:0;
                    ctx.native=true;
                    return;
                }
                const vertices=stream(a),indices=stream(b);
                const h=allocate(x,vertices.length,indices.length,c);
                write(h,vertices,true);write(h,indices,false);return;
            }
        }
        if(kind==='MeshWriteData'){
            switch(name){
                case 'get_vertexCount':return x.vertexCount;
                case 'get_indexCount':return x.indexCount;
                case 'get_uvRegion':return {x:0,y:0,width:1,height:1};
                case 'SetNextVertex':return put(x,a,true);
                case 'SetNextIndex':return put(x,a,false);
                case 'SetAllVertices':return write(x,a,true);
                case 'SetAllIndices':return write(x,a,false);
            }
        }
        if(kind==='Painter2D'){
            if(name==='SetDashPattern'||name==='set_dashPattern')return setPattern(x,args);
            if(name==='GetDashPattern')return readPattern(x,a);
            const k=name.slice(4);
            if(name==='get_fillTransform'&&!x.fillTransform)return S.values.call('Matrix4x4','get_identity',null,[]);
            if(name==='set_opacity'){
                if(!Number.isFinite(a))fail('invalid painter opacity');
                x.opacity=clamp(a,0,1);return;
            }
            const shared=k==='strokeGradient'||k==='fillTexture';
            if(name.startsWith('get_'))return shared?x[k]:copy(x[k]);
            if(name.startsWith('set_')){
                if(k==='strokeColor'||k==='strokeGradient'||k==='strokeFillGradient'){
                    x.strokeMode=k;
                    if(k!=='strokeGradient')x.strokeGradient=null;
                }
                if(k==='fillColor'||k==='fillGradient'||k==='fillTexture')x.fillMode=k;
                x[k]=shared?a:copy(a);return;
            }
            switch(name){
                case 'BeginPath':x.paths=[];x.path=null;return;
                case 'MoveTo':return move(x,a);
                case 'LineTo':return line(x,a);
                case 'ClosePath':return close(x);
                case 'Arc':return arc(x,a,b,radians(c),radians(d),e===1);
                case 'ArcTo':return tangent(x,a,b,c);
                case 'QuadraticCurveTo':return bezier(x,a,b);
                case 'BezierCurveTo':return bezier(x,a,b,c);
                case 'SaveToVectorImage':return save(x,a);
                case 'Clear':
                    if(ctx.element)S.adapter.log?.('Clear requires a detached Painter2D');
                    else reset(x);
                    return;
                case 'PushClip':return pushClip(x);
                case 'PopClip':
                    if(!x.clips.length)S.adapter.log?.('Painter2D.PopClip requires a matching PushClip');
                    else x.clips.pop();
                    return;
                case 'Stroke':return paint(x,stroke);
                case 'Fill':return paint(x,fill,a);
            }
        }
        fail('unhandled '+kind+'.'+name);
    }
    function imageLayers(e,ctx,image){
        if(!image||image.$dead||!image.width||!image.height||!ctx.w||!ctx.h)return;
        const {w,h}=ctx,mode=e.scaleMode??e.raw.scaleMode??2;
        const uv=e.uv||{x:0,y:0,width:1,height:1};
        const tw=image.width*uv.width,th=image.height*uv.height;
        if(!tw||!th)return;
        let sx=w/Math.abs(tw),sy=h/Math.abs(th);
        if(mode===2)sx=sy=Math.min(sx,sy);
        if(mode===1)sx=sy=Math.max(sx,sy);
        sx*=Math.sign(tw);sy*=Math.sign(th);
        const dx=(w-sx*tw)/2,dy=(h-sy*th)/2;
        const offset=point(dx-sx*uv.x*image.width,dy-sy*(1-uv.y-uv.height)*image.height);
        const tint=e.style.unityBackgroundImageTintColor||e.tint||e.raw.tint;
        const scale=tint&&(Array.isArray(tint)?tint:[tint.r,tint.g,tint.b,tint.a]);
        const crop=mode===1||uv.x||uv.y||uv.width!==1||uv.height!==1;
        const staging=crop?create(null,w,h):ctx;
        const u=uv.x*image.width,v=(1-uv.y-uv.height)*image.height;
        drawVector(staging,image,offset,{unit:0,value:0},point(sx,sy),0,
            crop?[Math.min(u,u+tw),Math.min(v,v+th),Math.max(u,u+tw),Math.max(v,v+th)]:null);
        if(scale)for(const batch of staging.batches){
            for(let i=0;i<batch.vertices.length;i+=12)
                for(let k=0;k<4;k++)batch.vertices[i+8+k]*=scale[k];
        }
        if(crop){
            const p=ctx.painter,x=Math.max(0,dx),y=Math.max(0,dy);
            const before=p.paths;
            p.paths=[[point(x,y),point(w-x,y),point(w-x,h-y),point(x,h-y)]];
            pushClip(p);
            p.paths=before;
            for(const mesh of staging.batches)clipped(p,mesh);
            p.clips.pop();
        }
    }
    function generate(e,w,h,image,modifiers,alpha){
        const ctx=create(e,w,h);
        e.node.ui.inkText=false;
        if(meshes){
            ctx.modifiers=modifiers;
            ctx.mask=meshes.signature(e);
            e.node.ui.inkParts=e.node.ui.inkText=false;
        }
        try{
            if(image)imageLayers(e,ctx,image);
            if(e.generate&&w>0&&h>0)S.broadcast(e.generate,[ctx]);
            for(const a of ctx.writes)if(a.v!==a.vertexCount||a.i!==a.indexCount)
                fail('incomplete mesh allocation');
            const batches=modifiers||ctx.native?meshes.generate(ctx,alpha):ctx.batches;
            const {label,ui}=e.node;
            if(!modifiers&&label?.text&&(label.face||label.letterSpacing)&&S.worldText){
                const c=label.color,ink=M.color(c.r,c.g,c.b,alpha?c.a/alpha:c.a);
                const caption=S.worldText.caption(label,ui.alignment,w,h,ink);
                if(caption){
                    ui.inkText=true;
                    if(caption.indices.length)batches.unshift(caption);
                }
            }
            for(const b of batches)if(!b.vertices.every(Number.isFinite))fail('non-finite vertex');
            return batches.filter(b=>b.indices.length);
        }finally{
            ctx.active=false;
            if(meshes)meshes.release(ctx);
            ctx.writes.length=0;ctx.batches.length=0;
            ctx.current=ctx.element=null;ctx.painter.paths=[];ctx.painter.path=null;ctx.painter.clips.length=0;
        }
    }
    function render(e,w,h,alpha,order,vector){
        const modifiers=meshes?.find(e);
        const {label,ui}=e.node;
        const glyph=label&&(label.face||label.letterSpacing);
        if(!modifiers&&!e.paint&&!vector&&!e.generate&&!glyph)return;
        const key=glyph&&!modifiers?[label.text,label.size,label.face,label.weight,label.italic,label.letterSpacing,label.panelLayout,label.glyphPaint,
            ui.alignment,label.color.r,label.color.g,label.color.b,alpha?label.color.a/alpha:0]:
            meshes?.appearance(e,modifiers,alpha);
        const cache=e.paint||(e.paint={nodes:[]}),nodes=cache.nodes;
        const image=vector&&!vector.$dead?vectorData(vector):null,tint=image&&(e.style.unityBackgroundImageTintColor||e.tint);
        if(e.repaint||cache.w!==w||cache.h!==h||cache.generate!==e.generate||(meshes?meshes.changed(cache.key,key):
            key!==cache.key&&(!cache.key||!key||key.length!==cache.key.length||key.some((z,i)=>z!==cache.key[i])))||
            cache.draws!==image?.draws||cache.tint!==tint||cache.mode!==e.scaleMode||cache.uv!==e.uv){
            e.repaint=false;
            const batches=generate(e,w,h,image,modifiers,alpha);
            cache.key=key;
            cache.draws=image?.draws;cache.tint=tint;cache.mode=e.scaleMode;cache.uv=e.uv;
            cache.w=w;cache.h=h;cache.generate=e.generate;
            while(nodes.length>batches.length)S.dispose(nodes.pop());
            for(let i=0;i<batches.length;i++){
                const b=batches[i],rect=[-w/2,-h/2,w,h];
                let n=nodes[i];
                if(!n){
                    n=S.makeNode({name:(e.name||e.kind)+' / Ink',parent:e.node.id,kind:'UI.Image',rect,layer:e.node.layer,
                        ui:{ray:false,painted:true,toolkit:true,base:rect},
                        parts:[{mesh:unit.mesh,color:[1,1,1,1],transparent:true,overlay:true}]});
                    S.ui.hydrate(n);
                    nodes.push(n);
                }
                n.rect=rect;
                n.parts[0].picture=b;
                n.parts[0].texture=b.texture;
            }
        }
        for(const n of nodes){
            n.order=n.ui.order=order;
            n.parts[0].color.a=alpha;
            // Each mesh is a separate draw using the element's live
            // material definition. The owner alone registers with the
            // material, and each draw keeps its texture type and opacity.
            const parent=e.node.paint?.toolkit?e.node.paint:null;
            if(n.paintParent!==parent){
                n.paintParent=parent;
                n.paint=parent?Object.create(parent):null;
            }
            if(parent){
                const textured=+!!n.parts[0].texture,r=n.paint.uiRender;
                if(!r||r.x!==textured||r.y!==alpha||r.z!==w||r.w!==h)
                    n.paint.uiRender=M.q(textured,alpha,w,h);
            }
        }
    }
    return {call,render,meshes};
}
