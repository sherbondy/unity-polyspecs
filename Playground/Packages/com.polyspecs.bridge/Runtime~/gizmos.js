// Share one transient mesh between opt-in gizmos and in-game physics drawing.
// Do not create
// scene objects, colliders or interaction targets for each line segment.
function polyGizmos(M,S){
    const {v,q,copy,color,add,sub,mul,scale,len,cross,unit,rotate}=M;
    const identity=()=>S.values.call('Matrix4x4','get_identity',null,[]);
    const solid=[],lines=[],timed=[];
    let ink=color(1,1,1,1),matrix=null,reported=false;
    const limit=4096;
    function warning(){
        if(reported)return;
        reported=true;
        S.adapter.log?.('Gizmos truncated. Reduce the number of debug lines and triangles.');
    }
    function reset(){ink=color(1,1,1,1);matrix=null}
    function point(p){return matrix?S.values.call('Matrix4x4','MultiplyPoint3x4',matrix,[p]):p}
    function segment(a,b){
        if(lines.length+timed.length>=limit){warning();return}
        lines.push({a,b,ink,depth:true});
    }
    function line(a,b){segment(point(a),point(b))}
    function triangle(a,b,c){
        if(solid.length>=limit){warning();return}
        solid.push({a,b,c,ink});
    }
    function debug(a,b,tint,duration,depth){
        if(lines.length+timed.length>=limit){warning();return}
        const e={a:copy(a),b:copy(b),ink:copy(tint),depth};
        if(duration>0){
            e.until=S.time.realtimeSinceStartup+duration;
            timed.push(e);
        }else lines.push(e);
    }
    const edges=[[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]];
    const faces=[[0,1,3,2],[4,6,7,5],[0,2,6,4],[1,5,7,3],[0,4,5,1],[2,3,7,6]];
    function box(center,near,far,wire){
        const points=[];
        for(let i=0;i<8;i++){
            const s=i&4?far:near;
            points.push(point(add(center,v(i&1?s.x:-s.x,i&2?s.y:-s.y,s.z))));
        }
        if(wire)for(const [a,b] of edges)segment(points[a],points[b]);
        else for(const [a,b,c,d] of faces){
            triangle(points[a],points[b],points[c]);triangle(points[a],points[c],points[d]);
        }
    }
    const ring=Array.from({length:24},(_,i)=>[Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)]);
    function ball(center,radius,wire){
        if(wire){
            for(let axis=0;axis<3;axis++){
                let prev=null;
                for(let i=0;i<=24;i++){
                    const [x,y]=ring[i%24];
                    const dir=axis===0?v(0,x,y):axis===1?v(x,0,y):v(x,y,0);
                    const p=point(add(center,scale(dir,radius)));
                    if(prev)segment(prev,p);
                    prev=p;
                }
            }
            return;
        }
        let prev=[];
        for(let j=0;j<=8;j++){
            const latitude=(j-4)*Math.PI/8,r=Math.cos(latitude)*radius,y=Math.sin(latitude)*radius,now=[];
            for(let i=0;i<12;i++){
                const [x,z]=ring[i*2];
                now.push(point(add(center,v(x*r,y,z*r))));
            }
            if(j>0)for(let i=0;i<12;i++){
                const k=(i+1)%12;
                if(j>1)triangle(prev[i],prev[k],now[i]);
                if(j<8)triangle(now[i],prev[k],now[k]);
            }
            prev=now;
        }
    }
    function mesh(args,wire){
        const asset=args[0];
        if(!asset)return;
        const at=typeof args[1]==='number'?2:1,submesh=at===2?args[1]:-1;
        const position=args[at]||v(),rotation=args[at+1]||q(),size=args[at+2]||v(1,1,1);
        const vertices=S.call('Mesh','get_vertices',asset,[]);
        const indices=submesh<0?S.call('Mesh','get_triangles',asset,[]):S.call('Mesh','GetTriangles',asset,[submesh]);
        const pts=new Map();
        function get(i){
            if(!pts.has(i))pts.set(i,point(add(position,rotate(rotation,mul(vertices[i],size)))));
            return pts.get(i);
        }
        for(let i=0;i+2<indices.length;i+=3){
            if((wire?lines.length+timed.length+2:solid.length)>=limit){warning();break}
            const a=get(indices[i]),b=get(indices[i+1]),c=get(indices[i+2]);
            if(wire){segment(a,b);segment(b,c);segment(c,a)}
            else triangle(a,b,c);
        }
    }
    function call(name,args){
        const [a,b,c,d,e]=args;
        switch(name){
            case 'get_color':return copy(ink);
            case 'set_color':ink=copy(a);return;
            case 'get_matrix':return matrix?copy(matrix):identity();
            case 'set_matrix':matrix=copy(a);return;
            case 'DrawLine':line(a,b);return;
            case 'DrawRay':if(b)line(a,add(a,b));else line(a.origin,add(a.origin,a.direction));return;
            case 'DrawWireSphere':case 'DrawSphere':return ball(a,b,name==='DrawWireSphere');
            case 'DrawCube':case 'DrawWireCube':
                return box(a,v(b.x*.5,b.y*.5,-b.z*.5),scale(b,.5),name==='DrawWireCube');
            case 'DrawFrustum':{
                const y=Math.tan(.5*b*M.rad);
                return box(a,v(d*y*e,d*y,d),v(c*y*e,c*y,c),true);
            }
            case 'DrawLineStrip':case 'DrawLineList':{
                const step=name==='DrawLineStrip'?1:2;
                const values=a.values||[],n=a.length||0,start=a.first||0;
                for(let i=0;i+1<n;i+=step){
                    if(lines.length+timed.length>=limit){warning();break}
                    line(values[start+i],values[start+i+1]);
                }
                if(step===1&&b&&n>1)line(values[start+n-1],values[start]);
                return;
            }
            case 'DrawMesh':case 'DrawWireMesh':return mesh(args,name==='DrawWireMesh');
        }
        throw S.exception('Unsupported Gizmos call '+name);
    }
    // Keep convex paths compact until the visual adapter has an eye
    // position. A fan needs one vertex per corner, not three per face.
    const paths=[];
    let vertices=0,full=false;
    function present(){
        let count=0;
        for(const item of timed)if(item.until>S.time.realtimeSinceStartup)timed[count++]=item;
        timed.length=count;
        const submit=S.adapter.gizmos;
        try{
            if(!submit)return;
            // Headless observers can still collect individual primitives.
            if(!submit.paths)for(const shape of paths){
                const {points,tint,fill,loop,thickness}=shape;
                if(fill)for(let i=2;i<points.length;i++)solid.push({a:points[0],b:points[i-1],c:points[i],ink:fill});
                if(tint&&thickness>0)for(let i=loop?0:1;i<points.length;i++)lines.push({
                    a:points[i===0?points.length-1:i-1],b:points[i],ink:tint,depth:true,thickness
                });
            }
            submit(S,solid,lines,timed,submit.paths?paths:undefined);
        }finally{
            paths.length=solid.length=lines.length=vertices=0;
        }
    }
    function path(points,tint,fill,loop,thickness){
        if(points.length<2||!fill&&(!tint||!(thickness>0)))return;
        if(vertices+points.length>65536){
            if(!full)S.adapter.log?.('Physics drawing exceeds 65536 path vertices in a frame.');
            full=true;return;
        }
        vertices+=points.length;
        if(S.adapter.gizmos)paths.push({points,tint,fill,loop,thickness});
    }
    return {debug,reset,call,present,path};
}

// Lens mesh indices are unsigned 16-bit. Reuse depth-tested and overlay
// batches and split at primitive boundaries, never halfway through a quad.
// Vertices stay in Unity space until the final conversion for the visual.
function polyGizmoVisual(M,root,child,white,display,camera){
    const {v,unit,cross,sub,add,scale,len,rotate}=M;
    const tested=[],front=[];
    function make(depth){
        const obj=child(root,depth?'Gizmos • depth':'Gizmos • overlay');
        const visual=obj.createComponent('Component.RenderMeshVisual');
        const material=script.vertex.clone(),pass=material.mainPass;
        pass.baseTex=white;pass.baseColor=new vec4(1,1,1,1);
        pass.blendMode=BlendMode.Normal;pass.depthTest=depth;pass.depthWrite=false;
        visual.mainMaterial=material;visual.setRenderOrder(depth?31990:31991);
        const builder=new MeshBuilder([{name:'position',components:3},{name:'normal',components:3},
            {name:'texture0',components:2},{name:'color',components:4}]);
        builder.topology=MeshTopology.Triangles;builder.indexType=MeshIndexType.UInt16;
        return {obj,visual,builder,data:[],indices:[]};
    }
    function vertex(out,p,c){out.data.push(p.x,p.y,-p.z,0,0,1,0,0,c.r,c.g,c.b,c.a)}
    function tri(out,a,b,c){out.indices.push(a,c,b,b,c,a)}
    function commit(out){
        if(!out)return;
        out.obj.enabled=!!out.indices.length;
        if(!out.obj.enabled)return;
        out.obj.layer=display?.debugLayer()||camera.renderLayer;
        const m=out.builder;
        if(m.getVerticesCount())m.eraseVertices(0,m.getVerticesCount());
        if(m.getIndicesCount())m.eraseIndices(0,m.getIndicesCount());
        m.appendVerticesInterleaved(out.data);
        m.appendIndices(out.indices);m.updateMesh();out.visual.mesh=m.getMesh();
        out.data.length=out.indices.length=0;
    }
    function submit(s,solid,lines,timed,paths=[]){
        let useDepth=0,useFront=0,depthOut,frontOut;
        const hideRest=()=>{
            for(let i=useDepth;i<tested.length;i++)tested[i].obj.enabled=false;
            for(let i=useFront;i<front.length;i++)front[i].obj.enabled=false;
        };
        if(!solid.length&&!lines.length&&!timed.length&&!paths.length){hideRest();return}
        const main=s.doc.display&&s.map[s.doc.camera],pose=main&&s.cameras.motion(main);
        const view=main?{eye:pose.p,image:s.cameras.output(main.projection,pose)}:s.adapter.viewer();
        const ortho=view.image.ortho,forward=ortho&&rotate((pose||view).q||M.q(),v(0,0,1));
        const diameter=ortho?view.image.size:2*Math.tan(view.image.fov*.5);
        function reserve(depth,count){
            const out=depth?depthOut:frontOut;
            if(out&&out.data.length+12*count<=12*60000)return out;
            if(out)commit(out);
            const list=depth?tested:front,index=depth?useDepth++:useFront++;
            const next=list[index]||(list[index]=make(depth));
            if(depth)depthOut=next;else frontOut=next;
            return next;
        }
        function segment(a,b,ink,thickness,depth){
            const delta=sub(b,a),sight=ortho?forward:sub(scale(add(a,b),.5),view.eye);
            const basis=cross(delta,sight),length=len(basis);
            if(!(length>=1e-9))return;
            const side=scale(basis,(ortho?1:len(sight))*diameter*.0018*(thickness??1)/length);
            const out=reserve(depth,4),i=out.data.length/12;
            vertex(out,add(a,side),ink);vertex(out,sub(a,side),ink);
            vertex(out,add(b,side),ink);vertex(out,sub(b,side),ink);
            tri(out,i,i+1,i+2);tri(out,i+1,i+3,i+2);
        }
        function fan(points,ink){
            // Duplicate the center and last corner on continuation. Even
            // one long contour must never wrap an index to vertex zero.
            for(let from=1;from<points.length-1;){
                const end=Math.min(points.length,from+59999);
                const out=reserve(true,end-from+1),first=out.data.length/12;
                vertex(out,points[0],ink);vertex(out,points[from],ink);
                for(let i=from+1;i<end;i++){
                    vertex(out,points[i],ink);
                    tri(out,first,first+i-from,first+i-from+1);
                }
                from=end-1;
            }
        }
        for(const face of solid){
            const out=reserve(true,3),i=out.data.length/12;
            vertex(out,face.a,face.ink);vertex(out,face.b,face.ink);vertex(out,face.c,face.ink);
            tri(out,i,i+1,i+2);
        }
        for(const path of paths)if(path.fill)fan(path.points,path.fill);
        for(const e of lines)segment(e.a,e.b,e.ink,e.thickness,e.depth);
        for(const shape of paths){
            const {points,tint,loop,thickness}=shape;
            if(!tint||!(thickness>0))continue;
            for(let i=loop?0:1;i<points.length;i++)
                segment(points[i===0?points.length-1:i-1],points[i],tint,thickness,true);
        }
        for(const e of timed)segment(e.a,e.b,e.ink,e.thickness,e.depth);
        commit(depthOut);commit(frontOut);hideRest();
    }
    submit.paths=true;
    return submit;
}
