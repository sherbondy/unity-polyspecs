// Retained UI Toolkit custom geometry for the SPECS runtime.
function polyPainter(M,S,unit){
    const {v2,color,copy,clamp}=M;
    const fail=message=>{throw S.exception('UI Toolkit drawing: '+message)};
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
        const ctx={$type:'UIElements.MeshGenerationContext',element:e,w,h,batches:[],active:true,writes:[],count:0};
        ctx.painter={$type:'UIElements.Painter2D',ctx,lineWidth:1,lineJoin:0,lineCap:0,miterLimit:10,
            strokeColor:black(),fillColor:black(),strokeGradient:null,paths:[],path:null};
        return ctx;
    }
    // Keep the order of path fills, strokes and allocated meshes. Adjacent
    // commands sharing a texture can use the same 16-bit MeshBuilder.
    function batch(ctx,texture){
        const id=texture?.id;
        let b=ctx.current;
        if(!b||b.texture!==id){
            if(ctx.batches.length>=64)fail('more than 64 texture changes in one element');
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
    function sweep(b,ctx,paths,c,odd){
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
                    if(edge.at-start.at>epsilon)quad(b,ctx,point(intercept(start,top),top),point(intercept(edge,top),top),
                        point(intercept(edge,bottom),bottom),point(intercept(start,bottom),bottom),c);
                    start=null;
                }
            }
        }
    }
    function fill(p,rule){
        const ctx=p.ctx,c=p.fillColor,paths=p.paths.filter(q=>q.length>=3);
        if(!paths.length)return;
        const b=batch(ctx);
        if(disjoint(paths)&&paths.every(convex)){
            for(const q of paths)fan(b,ctx,q[0],q.slice(1),c);
        }else sweep(b,ctx,paths,c,rule===1);
    }

    function stroke(p){
        const ctx=p.ctx,r=p.lineWidth/2;
        if(r<=0)return;
        if(!Number.isFinite(r))fail('invalid stroke width');
        const b=batch(ctx);
        const ink=t=>p.strokeGradient?S.curves.gradient(p.strokeGradient,t):p.strokeColor;
        for(const q of p.paths){
            if(q.length<2)continue;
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
                    fan(b,ctx,h.start[inside],edge,ink(h.t/length));
                }
            }
            for(const s of segs)quad(b,ctx,s.start[0],s.start[1],s.end[1],s.end[0],
                ink(s.t/length),ink((s.t+s.span)/length));
            if(!q.closed&&p.lineCap===1){
                const first=segs[0],last=segs[segs.length-1];
                const angle=s=>Math.atan2(s.normal.y,s.normal.x);
                fan(b,ctx,first.a,arcPoints(first.a,r,angle(first),Math.PI),ink(0));
                fan(b,ctx,last.d,arcPoints(last.d,r,angle(last)+Math.PI,Math.PI),ink(1));
            }
        }
    }
    function call(kind,name,x,args){
        const ctx=kind==='MeshGenerationContext'?x:x?.ctx;
        if(!ctx?.active)fail('context is only valid while generating visual content');
        const [a,b,c,d,e]=args;
        if(kind==='MeshGenerationContext'){
            if(name==='get_visualElement')return x.element;
            if(name==='get_painter2D')return x.painter;
            if(name==='Allocate')return allocate(x,a,b,c);
            if(name==='DrawMesh'){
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
            const k=name.slice(4);
            if(name.startsWith('get_'))return k==='strokeGradient'?x[k]:copy(x[k]);
            if(name.startsWith('set_')){
                if(k==='strokeColor')x.strokeGradient=null;
                x[k]=k==='strokeGradient'?a:copy(a);return;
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
                case 'Stroke':return stroke(x);
                case 'Fill':return fill(x,a);
            }
        }
        fail('unhandled '+kind+'.'+name);
    }
    function generate(e,w,h){
        const ctx=create(e,w,h);
        try{
            if(e.generate&&w>0&&h>0)S.broadcast(e.generate,[ctx]);
            for(const a of ctx.writes)if(a.v!==a.vertexCount||a.i!==a.indexCount)
                fail('incomplete mesh allocation');
            for(const b of ctx.batches)if(!b.vertices.every(Number.isFinite))fail('non-finite vertex');
            return ctx.batches.filter(b=>b.indices.length);
        }finally{
            ctx.active=false;
            ctx.writes.length=0;ctx.batches.length=0;
            ctx.current=ctx.element=null;ctx.painter.paths=[];ctx.painter.path=null;
        }
    }
    function render(e,w,h,alpha,order){
        const cache=e.paint||(e.paint={nodes:[]}),nodes=cache.nodes;
        if(e.repaint||cache.w!==w||cache.h!==h||cache.generate!==e.generate){
            e.repaint=false;
            const batches=generate(e,w,h);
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
        }
    }
    return {call,render};
}
