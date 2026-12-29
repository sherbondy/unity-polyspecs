// Compound 2D geometry. One tree per collider, in world coordinates. Convex
// pieces come from Collider2D.GetShapes, including the generated tilemap mesh.
// Runtime path edits decompose a simple contour without merging collider IDs.
function polyPolygons(M){
    const {v,v2,add,sub,scale,unit,dot,clamp}=M;
    const epsilon=1e-8;
    const side=(p,q,x)=>(q.x-p.x)*(x.y-p.y)-(q.y-p.y)*(x.x-p.x);
    function slice(path){
        // Ear clipping is only for simple runtime paths. Unity has already
        // performed decomposition for authored polygons with holes.
        const points=[];
        for(let i=0;i<path.length;i+=2){
            const p=v(path[i],path[i+1]),prev=points[points.length-1];
            if(!prev||prev.x!==p.x||prev.y!==p.y)points.push(p);
        }
        if(points.length>2048)throw Error('Runtime polygon edits support up to 2048 points per path');
        if(points.length<3)return [];
        if(points[0].x===points[points.length-1].x&&points[0].y===points[points.length-1].y)points.pop();
        let area=0;
        for(let i=0;i<points.length;i++){
            const p=points[i],q=points[(i+1)%points.length];
            area+=p.x*q.y-q.x*p.y;
        }
        if(Math.abs(area)<epsilon)return [];
        if(area<0)points.reverse();
        const pieces=[];
        while(points.length>=3){
            const n=points.length;
            if(points.every((p,i)=>side(points[(i+n-1)%n],p,points[(i+1)%n])>=-epsilon)){
                const part=[];
                for(const p of points)part.push(p.x,p.y);
                pieces.push(part);break;
            }
            let cut=false;
            for(let i=0;i<n;i++){
                const a=points[(n+i-1)%n],b=points[i],c=points[(i+1)%n],turn=side(a,b,c);
                if(turn< -epsilon)continue;
                if(turn>epsilon){
                    if(points.some(p=>p!==a&&p!==b&&p!==c&&side(a,b,p)>=-epsilon&&side(b,c,p)>=-epsilon&&side(c,a,p)>=-epsilon))continue;
                    pieces.push([a.x,a.y,b.x,b.y,c.x,c.y]);
                }
                points.splice(i,1);cut=true;break;
            }
            if(!cut)throw Error('Invalid polygon. Use a simple non-intersecting runtime path');
        }
        return pieces;
    }
    function bounds(parts){
        let x=Infinity,y=Infinity,u=-Infinity,w=-Infinity;
        for(const b of parts){
            x=Math.min(x,b.min.x);y=Math.min(y,b.min.y);u=Math.max(u,b.max.x);w=Math.max(w,b.max.y);
        }
        const result={min:v(x,y,-1),max:v(u,w,1)};
        if(parts.length<=6)result.parts=parts;
        else{
            const k=u-x>w-y?'x':'y',middle=parts.length>>1;
            parts.sort((a,b)=>a.center[k]-b.center[k]);
            result.left=bounds(parts.slice(0,middle));result.right=bounds(parts.slice(middle));
        }
        return result;
    }
    function cell(points,padding=0){
        let x=Infinity,y=Infinity,u=-Infinity,w=-Infinity;
        const axes=[];
        for(let i=0;i<points.length;i++){
            const a=points[i],b=points[(i+1)%points.length];
            x=Math.min(x,a.x);y=Math.min(y,a.y);u=Math.max(u,a.x);w=Math.max(w,a.y);
            if(a.x!==b.x||a.y!==b.y)axes.push(unit(v(b.y-a.y,a.x-b.x)));
        }
        if(points.length===2)axes[1]=unit(sub(points[1],points[0]));
        return {points,axes,padding,min:v(x-padding,y-padding),max:v(u+padding,w+padding),center:v((x+u)*.5,(y+w)*.5)};
    }
    function build(w,source,axis,base){
        const pieces=source.pieces||source.paths;
        const elements=source.custom||(source.pieces||source.lines?pieces:pieces.flatMap(slice));
        const output=[];
        // Unity stores edge radius in physics units even on scaled outlines.
        const pad=source.edge||0;
        for(let index=0;index<elements.length;index++){
            const item=elements[index],piece=source.custom?item.p:item;
            const points=[];
            const at=(p,i=0)=>{
                const x=p[i]*w.s.x,y=p[i+1]*w.s.y;
                return v(base.x+axis[0].x*x+axis[1].x*y,base.y+axis[0].y*x+axis[1].y*y);
            };
            for(let i=0;i<piece.length;i+=2)points.push(at(piece,i));
            const radius=source.custom?item.r:pad;
            function emit(p,r,kind){
                const part=cell(p,r);
                part.index=index;part.ordinal=output.length;part.kind=kind;
                output.push(part);return part;
            }
            if(source.custom&&item.type<2){
                // Circle radii scale along the largest axis. Custom
                // capsules retain their authored world-space radius.
                if(points.length)emit(points,item.type===0?radius*Math.max(Math.abs(w.s.x),Math.abs(w.s.y)):radius,item.type);
            }else if(source.custom?item.type===3:source.lines){
                if(source.closed&&!source.pieces&&points.length>2)points.push(points[0]);
                const start=source.custom?item.start:source.useStart&&source.start;
                const end=source.custom?item.end:source.useEnd&&source.end;
                const last=points.length-1,loop=source.closed&&last>2&&
                    points[0].x===points[last].x&&points[0].y===points[last].y;
                const before=start?at(start):loop?points[last-1]:null;
                const after=end?at(end):loop?points[1]:null;
                for(let i=1;i<points.length;i++){
                    const a=points[i-1],b=points[i];
                    if(a.x===b.x&&a.y===b.y)continue;
                    const part=emit([a,b],radius,3);
                    part.before=points[i-2]||before;
                    part.after=points[i+1]||after;
                    if(i===1&&start)part.start=before;
                    if(i===last&&end)part.end=after;
                }
            }else if(points.length>=3)emit(points,source.custom?radius:0,2);
        }
        // The broad phase partitions a copy. Keep GetShapes and fixture
        // creation in exported order regardless of pose or BVH sorting.
        const tree=output.length?bounds(output.length>6?output.slice():output):{parts:[],min:base,max:base};
        const h=scale(sub(tree.max,tree.min),.5),center=scale(add(tree.min,tree.max),.5);
        return {source,d2:true,tree,parts:output,axis,min:tree.min,max:tree.max,center,h,half:h,empty:!output.length,count:elements.length};
    }
    function each(root,test,visit){
        if(!test(root))return;
        if(root.parts){
            for(const piece of root.parts)if(test(piece))visit(piece);
        }else{each(root.left,test,visit);each(root.right,test,visit)}
    }
    function nearest(points,p,edge=0){
        let best=Infinity,point=null,left=false,right=false;
        for(let i=0,j=points.length-1;i<points.length;j=i++){
            const a=points[j],b=points[i],dx=b.x-a.x,dy=b.y-a.y;
            const s=dx*(p.y-a.y)-dy*(p.x-a.x);
            if(s>epsilon)left=true;
            if(s< -epsilon)right=true;
            const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1));
            const x=a.x+t*dx,y=a.y+t*dy,ex=x-p.x,ey=y-p.y,d=ex*ex+ey*ey;
            if(d<best){best=d;point=v(x,y)}
        }
        if(points.length>=3&&!(left&&right)||best<=edge*edge)return p;
        if(edge&&best>0)return add(point,scale(sub(p,point),edge/Math.sqrt(best)));
        return point;
    }
    function closest(box,p,skin=0){
        let best=Infinity,result=null;
        each(box.tree,b=>{
            if(best===0)return false;
            const x=Math.max(0,b.min.x-p.x,p.x-b.max.x),y=Math.max(0,b.min.y-p.y,p.y-b.max.y);
            return skin?Math.hypot(x,y)<Math.sqrt(best)+skin:x*x+y*y<best;
        },c=>{
            const q=nearest(c.points,p,c.padding+(c.kind<2?0:skin)),d=sub(p,q),r=dot(d,d);
            if(r<best){best=r;result=q}
        });
        return result||p;
    }
    function overlap(a,b,tolerance){
        return a.min.x<=b.max.x+tolerance&&a.min.y<=b.max.y+tolerance&&b.min.x<=a.max.x+tolerance&&b.min.y<=a.max.y+tolerance;
    }
    function range(a,d){
        if(a.round){
            const p=dot(a.a,d),q=dot(a.b,d);
            return [Math.min(p,q)-a.r,Math.max(p,q)+a.r];
        }
        let l=Infinity,h=-Infinity;
        for(const p of a.points){const k=dot(p,d);l=Math.min(l,k);h=Math.max(h,k)}
        return [l-a.padding,h+a.padding];
    }
    function sat(a,b,padding){
        let penetration=Infinity,normal;
        function test(axis){
            if(dot(axis,axis)<epsilon)return true;
            const x=range(a,axis),y=range(b,axis),up=y[1]-x[0]+padding,down=x[1]-y[0]+padding;
            if(up< -epsilon||down< -epsilon)return false;
            const amount=Math.min(up,down);
            if(amount<penetration){penetration=Math.max(0,amount);normal=up<down?axis:scale(axis,-1)}
            return true;
        }
        for(const shape of [a,b])if(!shape.round)for(const d of shape.axes)if(!test(d))return null;
        // A point or a segment swept by a radius needs a corner
        // separation axis as well as the polygon face normals.
        if(!a.round&&!b.round&&(padding>0||a.padding>0||b.padding>0)){
            for(const p of a.points)for(const q of b.points)if(!test(unit(sub(p,q))))return null;
        }
        if(a.round||b.round){
            const round=a.round?a:b,polygon=a.round?b:a;
            const line=sub(round.b,round.a),d=dot(line,line);
            if(d>epsilon&&!test(unit(v(line.y,-line.x))))return null;
            for(const p of polygon.points){
                const diff=sub(p,round.a);
                const offset=d>epsilon?sub(diff,scale(line,clamp(dot(diff,line)/d))):diff;
                if(!test(unit(offset)))return null;
            }
        }
        if(!normal)return null;
        const point=a.round?nearest(b.points,a.center,b.padding):nearest(a.points,b.center,a.padding);
        return {point,normal,penetration};
    }
    function primitive(b){
        if(b.round){
            const r=v(b.r,b.r);
            return b.min?b:{...b,min:sub(b.center,r),max:add(b.center,r)};
        }
        const x=scale(b.axis[0],b.half.x),y=scale(b.axis[1],b.half.y),p=b.center;
        return cell([sub(sub(p,x),y),add(sub(p,y),x),add(add(p,x),y),add(sub(p,x),y)],b.source?.edge||0);
    }
    function contact(a,b,padding=0){
        if(!a.tree&&!b.tree)return sat(primitive(a),primitive(b),padding);
        const flip=!a.tree,shape=flip?b:a,other=flip?a:b;
        const partner=other.tree?other:primitive(other);
        let best=null;
        function consider(left,right){
            const hit=flip?sat(right,left,padding):sat(left,right,padding);
            if(hit&&(!best||best.penetration<hit.penetration))best=hit;
        }
        each(shape.tree,part=>overlap(part,partner,padding+epsilon),p=>{
            if(partner.tree)each(partner.tree,b=>overlap(b,p,padding+epsilon),q=>consider(p,q));
            else consider(p,partner);
        });
        return best;
    }
    function ray(shape,o,d,maxDistance,rayRound){
        let best=maxDistance,result=null;
        const dx=Math.abs(d.x)>epsilon?1/d.x:0,dy=Math.abs(d.y)>epsilon?1/d.y:0;
        const core=shape.tree?null:primitive(shape);
        each(shape.tree||{parts:[core],min:core.min,max:core.max},part=>{
            if(!dx&&(o.x<part.min.x||o.x>part.max.x)||!dy&&(o.y<part.min.y||o.y>part.max.y))return false;
            const l=(part.min.x-o.x)*dx,r=(part.max.x-o.x)*dx,t=(part.min.y-o.y)*dy,b=(part.max.y-o.y)*dy;
            return Math.max(0,dx?Math.min(l,r):0,dy?Math.min(t,b):0)<=Math.min(best,dx?Math.max(l,r):best,dy?Math.max(t,b):best)+epsilon;
        },c=>{
            const points=c.points;
            if(points.length===1){
                const hit=rayRound({a:points[0],r:c.padding},o,d);
                if(hit&&hit.distance<=best){result=hit;best=hit.distance}
                return;
            }
            if(c.padding>0){
                // A rounded polygon is the union of the core and the
                // capsules along its sides. The caller handles inside hits.
                const total=points.length===2?1:points.length;
                for(let i=0;i<total;i++){
                    const a=points[i],b=points[(i+1)%points.length];
                    const line=sub(b,a),speed=dot(line,line);
                    const hit=rayRound({a,b,center:scale(add(a,b),.5),r:c.padding,
                        span:Math.sqrt(speed)*.5,dir:unit(line)},o,d);
                    if(hit&&hit.distance<=best){result=hit;best=hit.distance}
                }
                return;
            }
            for(let i=0,j=points.length-1;i<points.length;j=i++){
                const a=points[j],b=points[i],x=b.x-a.x,y=b.y-a.y,det=d.x*y-d.y*x;
                if(Math.abs(det)<epsilon)continue;
                const u=((a.x-o.x)*d.y-(a.y-o.y)*d.x)/det;
                if(u< -epsilon||u>1+epsilon)continue;
                const distance=((a.x-o.x)*y-(a.y-o.y)*x)/det;
                if(distance<0||distance>best)continue;
                best=distance;result={distance,normal:unit(det<0?v(y,-x):v(-y,x))};
            }
        });
        return result;
    }
    return {build,closest,contact,ray,slice,bounds,each,overlap};
}

function polyPathMember(S,shape,method,a,b,buffer,args){
    const paths=shape.paths;
    function get(i){
        const path=paths[i];
        if(!path)throw S.exception('Collider path index out of bounds','System.ArgumentOutOfRangeException');
        const result=[];
        for(let j=0;j<path.length;j+=2)result.push(S.v2(path[j],path[j+1]));
        return result;
    }
    function fill(values,target,fixed){
        if(!Array.isArray(target))throw S.exception('A collider path needs an output buffer');
        if(!fixed)target.length=values.length;
        const n=Math.min(target.length,values.length);
        for(let i=0;i<n;i++)target[i]=values[i];
        if(!fixed)target.$version=(target.$version||0)+1;
        return n;
    }
    function update(next,delaunay=shape.useDelaunayMesh!==false){
        // Compute before publishing. A malformed path cannot partially
        // replace geometry still in use by queries or a composite.
        const pieces=shape.lines?null:polyContactPaths(next,delaunay);
        shape.paths=next;shape.pieces=pieces;
        if(!shape.lines)shape.useDelaunayMesh=delaunay;
        shape.empty=shape.lines?!next.some(p=>p.length>=4):!pieces.length;
        if(shape.autoTiling)S.slices?.retile(shape.component.$node,shape);
        else if(shape.merged)S.composites?.changed(shape);
    }
    function primitive(n,scale,offset){
        if(!Number.isInteger(n)||n<3||n>2048||!scale||!offset||
            scale.x<=0||scale.y<=0||!Number.isFinite(scale.x+scale.y+offset.x+offset.y))
            throw S.exception('Expected 3 to 2048 sides, a positive scale and a finite offset','System.ArgumentException');
        const points=[],f=Math.fround,step=f(2*f(Math.PI)/n);
        // Unity increments a single-precision angle for each vertex.
        // Multiplying by the index changes later vertices on long paths.
        for(let i=0,t=0;i<n;i++,t=f(t+step))
            points.push(f(offset.x-f(f(Math.sin(t))*scale.x)),f(offset.y+f(f(Math.cos(t))*scale.y)));
        update([points]);
    }
    function put(i,items,single=false){
        if(!Number.isInteger(i)||i<0)throw S.exception('Collider path index out of bounds','System.ArgumentOutOfRangeException');
        if(i>2047||!Array.isArray(items)||items.length>2048)throw S.exception('Invalid collider path');
        const values=[];
        for(const p of items){
            if(!p||!Number.isFinite(p.x+p.y))throw S.exception('Non-finite collider vertex');
            values.push(p.x,p.y);
        }
        if(i>0&&i>=paths.length){
            S.adapter.log?.('Failed setting path. Index is out of bounds.');
            return;
        }
        const next=single?[]:paths.slice();
        next[i]=values;
        update(next);
    }
    function adjacent(k,value){
        shape[k]=value;
        // Update ghost vertices in the solver without rebaking the path.
        shape.paths=paths.slice();
    }
    switch(method){
        case 'get_useDelaunayMesh':return +(shape.useDelaunayMesh!==false);
        case 'set_useDelaunayMesh':
            if(!!a!==(shape.useDelaunayMesh!==false))update(paths,!!a);
            return;
        case 'CreatePrimitive':primitive(a,b,args[2]);return;
        case 'CreateFromSprite':{
            const outlines=S.spriteAssets.colliderPaths(...args);
            if(outlines.length){update(outlines);return 1}
            primitive(5,S.v2(1,1),S.v2());
            return 0;
        }
        case 'Reset':
            // Reset the collider, preserving its identity and enabled state.
            // Clear the composite before changing its member geometry.
            if(shape.merged)S.composites.call(shape,'set_compositeOperation',0);
            if(shape.compositeOperation!==undefined){shape.compositeOperation=0;shape.compositeOrder=0}
            Object.assign(shape,{center:S.zero('Vector3'),edge:0,start:[0,0],end:[0,0],useStart:false,useEnd:false,
                material2D:null,density:1,trigger:false,effector:false,include:0,exclude:0,priority:0,
                send:-1,receive:-1,capture:-1,callbacks:-1});
            update([[-.5,0,.5,0]]);
            S.physics.refilter();
            return;
        case 'get_useAdjacentStartPoint':return +!!shape.useStart;
        case 'get_useAdjacentEndPoint':return +!!shape.useEnd;
        case 'get_adjacentStartPoint':return S.v2(...(shape.start||[]));
        case 'get_adjacentEndPoint':return S.v2(...(shape.end||[]));
        case 'set_useAdjacentStartPoint':adjacent('useStart',!!a);return;
        case 'set_useAdjacentEndPoint':adjacent('useEnd',!!a);return;
        case 'set_adjacentStartPoint':adjacent('start',[a.x,a.y]);return;
        case 'set_adjacentEndPoint':adjacent('end',[a.x,a.y]);return;
        case 'get_edgeRadius':return shape.edge||0;
        case 'set_edgeRadius':shape.edge=Math.max(0,a);return;
        case 'get_geometryType':return shape.lines?0:1;
        case 'get_pathCount':return paths.length;
        case 'set_pathCount':{
            if(a<0||a>2048)throw S.exception('Invalid path count');
            const next=paths.slice(0,a);
            while(next.length<a)next.push([]);
            update(next);
            return;
        }
        case 'get_pointCount':case 'GetTotalPointCount':return paths.reduce((n,r)=>n+r.length/2,0);
        case 'get_edgeCount':return Math.max(0,(paths[0]?.length||0)/2-1);
        case 'GetPathPointCount':return get(a).length;
        case 'GetPath':return b===undefined?get(a):fill(get(a),b,buffer);
        case 'SetPath':put(a,b?.$type==='System.ReadOnlySpan`1'?S.spans(b.$type,'ToArray',b,[],'Vector2'):b);return;
        case 'get_points':return paths.length?get(0):[];
        case 'set_points':put(0,a,true);return;
        case 'GetPoints':return fill(get(0),a,false);
        case 'SetPoints':if(a.length<2)return 0;put(0,a);return 1;
        default:throw Error('Unsupported collider member '+method);
    }
}
