// Translate authored uGUI geometry at Canvas rebuild time. Keep indices,
// positions and UVs in Unity space until the final upload to Lens Studio.
function polyGraphicMeshes(M,S){
    const {v,q,color,copy,clamp}=M;
    const fail=why=>{throw S.exception('VertexHelper: '+why)};
    const make=()=>({$type:'UI.VertexHelper',vertices:[],indices:[]});
    const blank=()=>({$type:'UIVertex',$struct:true,position:v(),normal:v(),tangent:q(0,0,0,0),
        prevPosition:q(0,0,0,0),uv0:q(0,0,0,0),uv1:q(0,0,0,0),uv2:q(0,0,0,0),uv3:q(0,0,0,0),color:color(0,0,0,0)});
    const simple=()=>({...blank(),color:color(255,255,255,255),normal:v(0,0,-1),tangent:q(1,0,0,-1)});
    const vec4=a=>a?q(a.x,a.y,a.z??0,a.w??0):q(0,0,0,0);
    function room(h,n,i=0){
        if(h.vertices.length+n>=65000)fail('a uGUI mesh must have fewer than 65,000 vertices');
        if(h.indices.length+i>1048575)fail('index budget exceeded');
    }
    function check(h){
        if(h.indices.length%3!==0||h.indices.some(i=>!Number.isInteger(i)||i<0||i>=h.vertices.length))
            fail('triangle index outside vertex stream');
    }
    function at(h,i){
        const value=h.vertices[i];
        if(!value||!Number.isInteger(i))fail('invalid vertex index');
        return value;
    }
    function append(h,args){
        room(h,1);
        if(args.length===1){h.vertices.push(copy(args[0]));return}
        const [p,c,a,b]=args;
        const point=simple();
        point.position=copy(p);point.color=copy(c);point.uv0=vec4(a);point.uv1=vec4(b);
        if(args.length>=8){point.uv2=vec4(args[4]);point.uv3=vec4(args[5])}
        if(args.length===9)point.prevPosition=vec4(args[8]);
        if(args.length>=6){
            const offset=args.length>=8?6:4;
            point.normal=copy(args[offset]);
            point.tangent=copy(args[offset+1]);
        }
        h.vertices.push(point);
    }
    let work=null;
    function worker(){
        if(!work||work.$dead)work=S.meshes.create('Shared UI Mesh');
        return work;
    }
    function fromMesh(m,slice=0){
        const h=make(),read=name=>S.meshes.call('Mesh',name,m,[]);
        const points=read('get_vertices'),normals=read('get_normals'),tangents=read('get_tangents'),colors=read('get_colors32');
        room(h,points.length);
        for(let i=0;i<points.length;i++){
            const vertex=S.doc.ugui>=27?simple():blank();
            vertex.position=points[i];
            if(colors[i])vertex.color=colors[i];
            if(normals[i])vertex.normal=normals[i];
            if(tangents[i])vertex.tangent=tangents[i];
            for(let j=0;j<4;j++)vertex['uv'+j]=vec4(m[j?'uv'+(j+1):'uv'][i]);
            if(S.doc.ugui>=27)vertex.prevPosition=vec4(m.uv5[i]);
            h.vertices.push(vertex);
        }
        h.indices=S.meshes.call('Mesh','GetIndices',m,[slice]);
        room(h,0);return h;
    }
    function fill(h,mesh){
        check(h);
        const write=(name,...args)=>S.meshes.call('Mesh',name,mesh,args);
        const values=field=>h.vertices.map(p=>p[field]);
        write('Clear');write('set_vertices',values('position'));
        write('set_colors32',values('color'));
        for(let i=0;i<4;i++)write('SetUVs',i,values('uv'+i));
        if(S.doc.ugui>=27)write('SetUVs',4,h.vertices.map(p=>vec4(p.prevPosition)));
        write('set_normals',values('normal'));write('set_tangents',values('tangent'));
        write('set_triangles',h.indices);write('RecalculateBounds');
    }
    function call(name,h,args){
        const [a,b,c]=args;
        if(name==='.ctor')return a?fromMesh(a):make();
        if(!h||h.disposed)fail('disposed helper');
        const vertices=h.vertices,indices=h.indices;
        switch(name){
            case 'Dispose':h.disposed=true;vertices.length=indices.length=0;return;
            case 'Clear':vertices.length=indices.length=0;return;
            case 'get_currentVertCount':return vertices.length;
            case 'get_currentIndexCount':return indices.length;
            case 'AddVert':return append(h,args);
            case 'AddTriangle':
                room(h,0,3);
                if(S.doc.ugui>=27)indices.push(a&65535,b&65535,c&65535);
                else indices.push(a,b,c);
                return;
            case 'AddUIVertexQuad':{
                if(a.length<4)fail('expected four vertices');
                const i=vertices.length;
                room(h,4,6);
                for(let j=0;j<4;j++){
                    const u=a[j];
                    if(S.doc.ugui>=27)vertices.push(copy(u));
                    else append(h,[u.position,u.color,u.uv0,u.uv1,u.normal,u.tangent]);
                }
                indices.push(i,i+1,i+2,i+2,i+3,i);return;
            }
            case 'PopulateUIVertex':S.write(a,copy(at(h,b)));return;
            case 'SetUIVertex':at(h,b);vertices[b]=copy(a);return;
            case 'AddUIVertexStream':
                // uGUI 2.7 replaces each non-empty stream independently.
                // Earlier versions append raw indices to the previous list.
                if(S.doc.ugui>=27){
                    if(a?.length)vertices.length=0;
                    if(b?.length)indices.length=0;
                }else if(a)vertices.length=0;
                room(h,a?.length||0,b?.length||0);
                if(a)for(const p of a)vertices.push(copy(p));
                if(b)for(const i of b)indices.push(S.doc.ugui>=27?i&65535:i);
                return;
            case 'AddUIVertexTriangleStream':
                if(!a||S.doc.ugui>=27&&!a.length)return;
                vertices.length=indices.length=0;
                room(h,a.length,a.length);
                for(const p of a){indices.push(vertices.length);vertices.push(copy(p))}
                return;
            case 'GetUIVertexStream':
                if(!a)return;
                check(h);a.length=0;
                for(const i of indices)a.push(copy(vertices[i]));
                a.$version=(a.$version||0)+1;return;
            case 'FillMesh':return fill(h,a);
        }
        fail('unsupported operation '+name);
    }
    function draw(n,h){
        const method=S.doc.types?.[n.kind]?.$OnPopulateMesh;
        if(method!=null)S.run(method,[n.components[n.kind],h]);
        else populate(n,h);
    }
    function populate(n,h){
        // A call to base.OnPopulateMesh(Mesh) dispatches the virtual
        // VertexHelper overload first. It must never recurse into Mesh.
        if(h?.$type==='Mesh'){
            const helper=make();
            try{draw(n,helper);fill(helper,h)}
            finally{call('Dispose',helper,[])}
            return;
        }
        const rect=S.canvasSpace.pixelRect(n),p=rect.x,qy=rect.y,w=rect.width,t=rect.height;
        const center=n.ui.ink;
        const tint=color(...M.ar(center).map(k=>M.scalar('Round',[255*clamp(k)])));
        call('Clear',h,[]);
        for(const [x,y] of [[0,0],[0,1],[1,1],[1,0]])
            append(h,[v(p+x*w,qy+y*t,0),tint,M.v2(x,y)]);
        h.indices.push(0,1,2,2,3,0);
    }
    function pack(h,extended=false){
        check(h);
        const vertices=[];
        for(const value of h.vertices){
            const {position:p,normal:n,uv0:uv,color:c}=value;
            vertices.push(p.x,p.y,-p.z,n.x,n.y,-n.z,uv.x,uv.y,c.r/255,c.g/255,c.b/255,c.a/255);
            if(extended)vertices.push(uv.z||0,uv.w||0);
        }
        if(!vertices.every(Number.isFinite))fail('non-finite vertex');
        return {stride:extended?14:12,vertices,indices:h.indices.slice()};
    }
    function render(n,force=false){
        const u=n.ui,r=n.rect,script=n.components[n.kind];
        if(!script||script.$dead||!script.$enabled){n.visible=false;return}
        const resized=!u.lastRect||r.some((v,i)=>v!==u.lastRect[i]);
        if(u.building||!resized&&!u.dirty)return;
        const hooks=S.doc.types?.[n.kind],helper=make();
        u.building=true;
        try{
            if(resized&&u.lastRect&&hooks?.$OnRectTransformDimensionsChange!=null)
                S.run(hooks.$OnRectTransformDimensionsChange,[script]);
            u.lastRect=r.slice();u.dirty=false;
            if(!force&&u.canvasGeometry)return;
            if(!force&&(hooks?.$Rebuild!=null||hooks?.$UpdateGeometry!=null)){
                // A managed override can intentionally submit nothing. Its
                // material slot must never draw the exporter's unit quad.
                if(!n.parts[0].picture)n.parts[0].picture=pack(helper);
                return;
            }
            if(hooks?.$OnPopulateMeshLegacy!=null&&script.$legacy!==false){
                // Reuse the working mesh. CanvasRenderer takes a value
                // snapshot of the upload, including colors and UVs.
                const mesh=worker();
                S.run(hooks.$OnPopulateMeshLegacy,[script,mesh]);
                n.parts[0].picture=mesh.vertexCount?pack(fromMesh(mesh)):pack(helper);
            }else{
                draw(n,helper);
                if(work)fill(helper,worker());
                n.parts[0].picture=pack(helper);
            }
        }finally{
            call('Dispose',helper,[]);u.building=false;
        }
    }
    return {blank,simple,call,populate,render,pack,fromMesh,worker};
}
