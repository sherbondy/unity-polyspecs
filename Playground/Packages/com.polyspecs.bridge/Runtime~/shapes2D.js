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
    function change(c,next){
        if(count(next)>262144)throw S.exception('CustomCollider2D vertex limit exceeded');
        c.custom=next;c.empty=!next.length;
        // Replace path identity to evict cached world and fixture geometry.
        c.paths=[];
    }
    function local(shape){
        const w=shape.owner&&S.world(shape.owner);
        const pos=w?v(w.p.x,w.p.y):v(),q=w?M.qnorm(M.q(0,0,w.q.z,w.q.w)):M.q();
        const matrix=S.values.call('Matrix4x4','TRS',null,[pos,q,v(1,1,1)]);
        return {matrix,pos,q};
    }
    function cooked(b,frame){
        const out=[],inverse=inv(frame.q);
        const point=p=>pack(rotate(inverse,sub(v(p.x,p.y),frame.pos)));
        if(b.empty||!b.source.enabled||b.source.merged||!S.active(b.n))return out;
        if(b.tree){
            const pieces=[];
            function visit(t){
                if(t.parts)for(const p of t.parts)pieces.push(p);
                else{visit(t.left);visit(t.right)}
            }
            visit(b.tree);
            const sorted=pieces.sort((a,b)=>a.index-b.index||a.ordinal-b.ordinal);
            let last=-1;
            for(const p of sorted){
                if(p.kind===3&&last===p.index)out[out.length-1].p.push(...point(p.points[1]));
                else{
                    const s=b.source.custom?.[p.index];
                    out.push({type:p.kind,r:p.padding,p:p.points.flatMap(point),start:s?.start,end:s?.end});
                }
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
                case 'GetCustomShapes':return replace(a,records,b,c);
                case 'SetCustomShapes':return change(raw,a.records.map(clone));
                case 'SetCustomShape':{
                    check(records,c);
                    const next=records.slice();next[c]=clone(check(a.records,b));return change(raw,next);
                }
                case 'ClearCustomShapes':{
                    if(!args.length)return change(raw,[]);
                    check(records,a,b);
                    const next=records.slice();next.splice(a,b);return change(raw,next);
                }
            }
        }
        if(type==='Collider2D'){
            const shape=S.physics.shape(x.$node,x.shape),frame=local(shape);
            if(name==='get_localToWorldMatrix')return frame.matrix;
            const records=cooked(shape,frame);
            if(name==='CreateMesh')return S.meshes.collider(records,frame,args);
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
