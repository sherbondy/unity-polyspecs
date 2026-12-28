// Compact local shape records stay independent of the transient world tree.
// Copy on all public boundaries. A reused construction group must never
// mutate a collider whose shapes it supplied in the previous frame.
function polyShapes2D(M,S){
    const {v,v2,rad,rotate,inv,sub,add,scale,copy}=M;
    const pack=p=>[p.x,p.y],unpack=p=>v2(...(p||[]));
    const clone=s=>({...s,p:s.p.slice()});
    const identity=()=>S.values.call('Matrix4x4','get_identity',null,[]);
    const count=records=>records.reduce((n,s)=>n+s.p.length/2,0);
    function check(records,i,n=1){
        if(i<0||n<0||i+n>records.length)throw S.exception('Invalid shape range');
        return records[i];
    }
    function vertex(s,i){
        if(i<0||2*i>=s.p.length)throw S.exception('Invalid vertex index');
        return v2(s.p[2*i],s.p[2*i+1]);
    }
    function describe(s,base){
        return {$type:'PhysicsShape2D',$struct:true,shapeType:s.type,radius:s.r,
            vertexStartIndex:base,vertexCount:s.p.length/2,
            useAdjacentStart:+!!s.start,useAdjacentEnd:+!!s.end,
            adjacentStart:unpack(s.start),adjacentEnd:unpack(s.end)};
    }
    function append(list,s){
        for(let i=0;i<s.p.length/2;i++)list.push(vertex(s,i));
        list.$version=(list.$version||0)+1;
    }
    function replace(group,records,at=0,n=records.length,matrix=identity()){
        check(records,at,n);
        group.records=records.slice(at,at+n).map(clone);
        group.matrix=matrix;
        return n;
    }
    // Native outputs use fixed, exact capacities. Validate both buffers
    // before writing either so a bad vertex range leaves no partial copy.
    function invalid(text){throw S.exception(text,'System.ArgumentException')}
    function writeBuffers(records,shapes,vertices){
        const B=S.buffers;
        B.check(shapes,true);B.check(vertices,true);
        if(B.count(shapes)!==records.length||B.count(vertices)!==count(records))
            invalid('Output lengths must match both shape and vertex counts');
        let base=0;
        for(let i=0;i<records.length;i++){
            const s=records[i];
            B.put(shapes,i,describe(s,base));
            for(let j=0;j<s.p.length/2;j++)B.put(vertices,base++,vertex(s,j));
        }
        return records.length;
    }
    function readBuffers(shapes,vertices,only){
        const B=S.buffers;
        B.check(shapes);B.check(vertices);
        const n=B.count(shapes),m=B.count(vertices),all=only===undefined;
        if(!all&&(!Number.isInteger(only)||only<0||only>=n))invalid('Invalid source shape index');
        const result=[];
        let total=0;
        const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
        for(let i=all?0:only;i<(all?n:only+1);i++){
            const s=B.get(shapes,i),type=s.shapeType??0,r=s.radius??0,k=s.vertexCount??0,start=s.vertexStartIndex??0;
            if(!Number.isInteger(type)||type<0||type>3||!Number.isFinite(r)||r<0||type<2&&r===0||
                !Number.isInteger(start)||!Number.isInteger(k)||start<0||start+k>m||
                (type===0?k!==1:type===1?k!==2:type===2?k<3||k>8:k<2))
                invalid('Invalid shape type, radius or vertex range');
            total+=k;
            if(total>262144)invalid('CustomCollider2D vertex limit exceeded');
            const p=[];
            for(let j=0;j<k;j++){
                const q=B.get(vertices,start+j);
                if(!valid(q))invalid('Non-finite shape vertex');
                p.push(q.x,q.y);
            }
            const entry={type,r,p};
            if(type===3){
                if(s.useAdjacentStart){
                    if(!valid(s.adjacentStart))invalid('Invalid adjacent start');
                    entry.start=pack(s.adjacentStart);
                }
                if(s.useAdjacentEnd){
                    if(!valid(s.adjacentEnd))invalid('Invalid adjacent end');
                    entry.end=pack(s.adjacentEnd);
                }
            }
            result.push(entry);
        }
        return result;
    }
    function change(c,next){
        if(count(next)>262144)throw S.exception('CustomCollider2D vertex limit exceeded');
        c.custom=next;c.empty=!next.length;
        // Replace path identity to evict cached world and fixture geometry.
        c.paths=[];
    }
    function local(shape){
        const w=shape.owner&&S.physics.pose(shape.owner,true);
        const pos=w?v(w.p.x,w.p.y):v(),q=w?M.qnorm(M.q(0,0,w.q.z,w.q.w)):M.q();
        const matrix=S.values.call('Matrix4x4','TRS',null,[pos,q,v(1,1,1)]);
        return {matrix,pos,q};
    }
    function cooked(b,frame){
        const out=[],inverse=inv(frame.q);
        const point=p=>pack(rotate(inverse,sub(v(p.x,p.y),frame.pos)));
        if(b.empty||!b.source.enabled||b.source.merged||!S.active(b.n))return out;
        if(b.tree){
            let last=-1;
            for(const p of b.parts){
                if(p.kind===3&&last===p.index)out[out.length-1].p.push(...point(p.points[1]));
                else out.push({type:p.kind,r:p.padding,p:p.points.flatMap(point)});
                if(p.start)out[out.length-1].start=point(p.start);
                if(p.end)out[out.length-1].end=point(p.end);
                last=p.index;
            }
        }else if(b.round){
            out.push({type:b.span?1:0,r:b.r,p:b.span?[...point(b.a),...point(b.b)]:point(b.center)});
        }else{
            const x=scale(b.axis[0],b.half.x),y=scale(b.axis[1],b.half.y);
            const l=sub(b.center,x),h=add(b.center,x);
            out.push({type:2,r:b.source.edge||0,p:[sub(h,y),add(h,y),add(l,y),sub(l,y)].flatMap(point)});
        }
        return out;
    }
    function bounds(list,world,frame,rows,radii,node,skin){
        const z=S.world(node).p.z;
        function box(x,y,u,w){
            const min=v(x,y,z),max=v(u,w,z),size=sub(max,min);
            return {min,max,size,center:scale(add(min,max),.5),extents:scale(size,.5)};
        }
        if(!rows.length){
            const p=S.world(node).p;
            return box(p.x,p.y,p.x,p.y);
        }
        list.length=0;list.$version=(list.$version||0)+1;
        let x=Infinity,y=Infinity,u=-Infinity,w=-Infinity;
        for(const shape of rows){
            const p=shape.p;
            // GetShapeBounds always counts a circle or capsule radius.
            // For polygons with no authored radius it uses contact offset.
            const r=shape.type<2?shape.r:radii?(shape.r||skin||S.doc.skin2D||.01):0;
            let l=Infinity,b=Infinity,t=-Infinity,h=-Infinity;
            for(let i=0;i<p.length;i+=2){
                const a=v(p[i],p[i+1]);
                const q=world?add(rotate(frame.q,a),frame.pos):a;
                l=Math.min(l,q.x-r);b=Math.min(b,q.y-r);
                h=Math.max(h,q.x+r);t=Math.max(t,q.y+r);
            }
            x=Math.min(x,l);y=Math.min(y,b);u=Math.max(u,h);w=Math.max(w,t);
            list.push(box(l,b,h,t));
        }
        return box(x,y,u,w);
    }
    function hash(rows){
        // A portable geometry change token. Ignore numerical noise from
        // converting a moving shape back into its rigidbody's local frame.
        let value=2166136261;
        const feed=n=>{value=Math.imul(value^n,16777619)};
        const vector=p=>{feed(p?.length||0);if(p)for(const v of p)feed(Math.round(v*1e6))};
        for(const s of rows){
            feed(s.type);feed(Math.round(s.r*1e6));
            vector(s.p);vector(s.start);vector(s.end);
        }
        return value>>>0;
    }
    function call(type,name,x,args){
        const [a,b,c,d,e,f]=args;
        if(type==='PhysicsShape2D'){
            const k=name.slice(4);
            if(name.startsWith('set_')){x[k]=copy(a);return}
            return copy(x[k]??(k==='adjacentStart'||k==='adjacentEnd'?v2():0));
        }
        if(type==='CustomCollider2D'){
            const raw=x.shape,records=raw.custom;
            switch(name){
                case 'get_customShapeCount':return records.length;
                case 'get_customVertexCount':return count(records);
                case 'GetCustomShapes':return a?.$buffer?writeBuffers(records,a,b):replace(a,records,b,c);
                case 'SetCustomShapes':return change(raw,a?.$buffer?readBuffers(a,b):a.records.map(clone));
                case 'SetCustomShape':{
                    const index=a?.$buffer?d:c;
                    check(records,index);
                    const next=records.slice();
                    next[index]=a?.$buffer?readBuffers(a,b,c)[0]:clone(check(a.records,b));
                    return change(raw,next);
                }
                case 'ClearCustomShapes':{
                    if(!args.length)return change(raw,[]);
                    check(records,a,b);
                    const next=records.slice();next.splice(a,b);return change(raw,next);
                }
            }
        }
        if(type==='Rigidbody2D'){
            const frame=local({owner:x.$node});
            if(name==='get_localToWorldMatrix')return frame.matrix;
            const rows=[];
            for(const item of S.physics.attached2D(x.$node)){
                const shape=S.physics.shape(item.$node,item.shape);
                for(const record of cooked(shape,frame))rows.push(record);
            }
            return replace(a,rows,0,rows.length,frame.matrix);
        }
        if(type==='Collider2D'){
            const shape=S.physics.shape(x.$node,x.shape),frame=local(shape);
            if(name==='get_localToWorldMatrix')return frame.matrix;
            const records=cooked(shape,frame);
            if(name==='GetShapeBounds')return bounds(a,c,frame,records,b,x.$node,x.shape.skin2D);
            if(name==='GetShapeHash')return hash(records);
            if(name==='CreateMesh')return S.meshes.collider(records,frame,args,x.shape.triangulation);
            return replace(a,records,b,c,frame.matrix);
        }
        if(name==='.ctor')return {$type:type,records:[],matrix:identity()};
        const list=x.records;
        function push(type,p,r=0,start,end){
            if(!Number.isFinite(r)||r<0||type<2&&r<=0||p.some(k=>!Number.isFinite(k)))
                throw S.exception('Invalid shape coordinates or radius');
            list.push({type,p,r,start,end});return list.length-1;
        }
        switch(name){
            case 'Clear':x.records=[];x.matrix=identity();return;
            case 'get_shapeCount':return list.length;
            case 'get_vertexCount':return count(list);
            case 'get_localToWorldMatrix':return copy(x.matrix);
            case 'set_localToWorldMatrix':x.matrix=copy(a);return;
            case 'GetShape':return describe(check(list,a),count(list.slice(0,a)));
            case 'GetShapeVertices':{
                const part=check(list,a);b.length=0;append(b,part);return;
            }
            case 'GetShapeVertex':return vertex(check(list,a),b);
            case 'SetShapeVertex':{
                const part=check(list,a);vertex(part,b);
                part.p[2*b]=c.x;part.p[2*b+1]=c.y;return;
            }
            case 'SetShapeRadius':{
                const part=check(list,a);
                part.r=Math.max(part.type<2?.00001:0,b);return;
            }
            case 'SetShapeAdjacentVertices':{
                const part=check(list,a);
                if(part.type!==3)throw S.exception('Adjacent vertices require edges');
                part.start=b?pack(d):null;part.end=c?pack(e):null;return;
            }
            case 'DeleteShape':check(list,a);list.splice(a,1);return;
            case 'GetShapeData':{
                if(a?.$buffer){writeBuffers(list,a,b);return}
                let offset=0;
                for(const s of list){a.push(describe(s,offset));append(b,s);offset+=s.p.length/2}
                a.$version=(a.$version||0)+1;return;
            }
            case 'Add':
                if(x===a)throw S.exception('Cannot append the same group');
                for(const part of a.records)list.push(clone(part));
                return;
            case 'AddCircle':return push(0,pack(a),b);
            case 'AddCapsule':return push(1,[...pack(a),...pack(b)],c);
            case 'AddBox':{
                if(b.x<=0||b.y<=0)throw S.exception('Box size must be positive');
                const cs=Math.cos((c||0)*rad),sn=Math.sin((c||0)*rad);
                return push(2,[[-1,-1],[1,-1],[1,1],[-1,1]].flatMap(([u,w])=>{
                    const l=b.x*u*.5,h=b.y*w*.5;
                    return [a.x+cs*l-sn*h,a.y+sn*l+cs*h];
                }),d);
            }
            case 'AddPolygon':
                if(a.length<3||a.length>8)throw S.exception('A convex polygon requires 3 to 8 vertices');
                return push(2,a.flatMap(pack));
            case 'AddEdges':
                if(a.length<2)throw S.exception('Edges require at least two points');
                return args.length>2?push(3,a.flatMap(pack),f,b?pack(d):null,c?pack(e):null):push(3,a.flatMap(pack),b);
        }
        throw Error('Unsupported 2D shape method '+name);
    }
    return {call,cooked,local};
}
