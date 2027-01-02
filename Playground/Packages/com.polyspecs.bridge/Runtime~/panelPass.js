// Each slot and expression comes from the exporter's typed graph compiler.
// Only texture IDs, transforms and material values vary during playback.
// MeshBuilder interleaves custom attributes with the ordinary UI position,
// normal, UV and color. Interleave before clipping so each new intersection
// receives the same barycentric UVs as the rest of the triangle.
function polyPanelStream(source,mask){
    const input=source.stride||8,keys=[];
    for(let i=1;i<=3;i++)if(mask&(1<<(i-1)))keys.push('uv'+i);
    if(!keys.length)return source;
    // Alpha at offset 11 is reserved for clipping and feathering.
    const base=Math.max(12,input),stride=base+4*keys.length,total=source.vertices.length/input;
    const vertices=new Array(total*stride);
    let at=0;
    for(let i=0;i<total;i++){
        for(let j=0;j<input;j++)vertices[at++]=source.vertices[i*input+j];
        for(let j=input;j<base;j++)vertices[at++]=1;
        for(const key of keys){
            const row=source.channels?.[key]?.[i];
            vertices[at++]=row?.x??0;vertices[at++]=row?.y??0;
            vertices[at++]=row?.z??0;vertices[at++]=row?.w??0;
        }
    }
    return {vertices,indices:source.indices,stride,base};
}
function polyPanelPass(M,white,bind,forward=null){
    function pixel(r,g,b){
        const t=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
        t.control.setPixels(0,0,1,1,new Uint8Array([r,g,b,255]));
        return t;
    }
    const neutral=pixel(128,128,255),black=pixel(0,0,0),unlit=pixel(64,64,64);
    const defaults=[white,black,null,neutral,null,null];
    function missing(row,kind){
        const index=row[4]??(kind==='normal'?3:0);
        if(!defaults[index]){
            defaults[index]=index===5?pixel(255,0,0):index===4?pixel(188,188,188):pixel(128,128,128);
        }
        return defaults[index];
    }
    function write(pass,key,value){
        if(typeof value==='number'||typeof value==='boolean')pass[key]=new vec4(+value,0,0,0);
        else if(!value)pass[key]=new vec4(0,0,0,0);
        else if(value.r!==undefined)pass[key]=new vec4(value.r,value.g,value.b,value.a);
        else pass[key]=new vec4(value.x,value.y,value.z||0,value.w||0);
    }
    // Manual Camera.Render calls can finish before the frame is presented.
    // Use the submitted pose and projection even if a script has moved the
    // camera in the meantime. A graph using only position needs no rotation.
    function cameraRow(state,n,kind){
        const saved=n.captured;
        const node=n.onlyCamera||state.cameras?.main?.()?.$node||state.map?.[state.doc.camera];
        const lens=saved?.projection||node?.projection;
        if(!lens)return kind==='cameraDirection'?new vec4(0,0,1,1):new vec4(0,0,0,0);
        if(kind==='cameraPlanes')return new vec4(lens.near,lens.far,lens.size*lens.aspect,lens.size);
        const pose=saved?.pose||state.cameras?.motion?.(node)||state.world(node);
        if(kind==='cameraPosition')return new vec4(pose.p.x,pose.p.y,pose.p.z,lens.ortho?1:0);
        const d=pose.q,profile=state.doc.targets;
        const sign=(lens.target?profile?.textureY:profile?.y)??1;
        return new vec4(2*(d.x*d.z+d.w*d.y),2*(d.y*d.z-d.w*d.x),1-2*(d.x*d.x+d.y*d.y),sign);
    }
    return function apply(state,item,n,data,maps,backdrop,swap,part=null,opaque=null,ribbon=null){
        const graph=state.doc.panelShaders[part?.meshShader||(ribbon?.view||n.paint?.view||n.raw).shader];
        const paint=part||ribbon||n.paint;
        const pass=item.pass||(item.pass=item.mat.mainPass);
        if(swap||!item.params){item.params=[];item.shaderMaps=Object.create(null)}
        // A shared material can reach both a mesh pass and a UI or sprite pass.
        // Each layout has its own uniforms and needs the current view on redraw.
        if(forward&&(graph.axes||graph.mainLight||graph.sunRadiance))forward.spatial(item,pass,swap,graph,n);
        const parameters=graph.parameters,cache=item.params;
        let pose,bounds;
        for(let i=0;i<parameters.length;i++){
            const row=parameters[i],key=row[0],name=row[1],kind=row[2];
            let value;
            if(kind==='cameraPosition'||kind==='cameraDirection'||kind==='cameraPlanes'){
                pass[key]=cameraRow(state,n,kind);
                continue;
            }
            if(kind==='smooth'){
                pass[key]=new vec4(state.time.smoothDeltaTime??state.time.deltaTime,0,0,0);
                continue;
            }
            if(kind==='time'){
                const t=state.time.time;
                pass[key]=new vec4(t,Math.sin(t),Math.cos(t),state.time.deltaTime);
                continue;
            }
            if(kind==='position'||kind==='scale'||kind==='rotation'){
                if(!pose)pose=state.world(n);
                value=pose[kind==='position'?'p':kind==='scale'?'s':'q'];
            }else if(kind==='boundsMin'||kind==='boundsMax'||kind==='boundsSize'){
                if(!bounds)bounds=state.rendererBounds(n);
                value=bounds[kind==='boundsMin'?'min':kind==='boundsMax'?'max':'size'];
            }else if(kind==='light'){
                value=maps?.[name]||(!maps&&name==='lightBuffer0'?unlit:black);
            }else if(kind==='keyword'){
                const enabled=paint.material?.keywords?.has(name)??state.visual.property(paint,name);
                value=+(!!enabled||row[4]===1&&!!state.visual.keyword?.(name));
            }else if(kind==='tiling'&&part?.graphUV&&(graph.mainTexture?name===graph.mainTexture+'_ST':name==='_MainTex_ST'||name==='_BaseMap_ST')){
                const uv=part.graphUV;
                if(!swap&&cache[i]===uv)continue;
                cache[i]=uv;pass[key]=new vec4(uv[0],uv[1],uv[2],uv[3]);continue;
            }else if(kind==='screenSize'){
                const width=state.doc.viewportWidth||1280;
                pass[key]=new vec4(width,Math.round(width/(state.doc.aspect||1.5)),0,0);
                continue;
            }else if(kind==='uiRender')value=paint.uiRender||M.q(+(!!n.parts?.[0]?.texture),1,0,0);
            else if(kind==='uiColor')value=paint.uiColor||n.parts?.[0]?.color||M.color(1,1,1,1);
            else if(kind==='uiStream')value=+(!!n.ui?.painted&&n.parts?.[0]?.picture?.stride>=12);
            else if(kind==='back')value=backdrop||black;
            else if(kind==='opaque')value=opaque||black;
            else if(kind==='mask'&&data?.mask)value=data.mask;
            else if(kind==='normal'&&data?.normal)value=data.normal;
            else{
                // Match the draw order of precedence. Explicit overrides
                // and local uniforms take priority over shader globals.
                if(row[7]===1&&!Object.prototype.hasOwnProperty.call(paint.overrides||{},'@'+name))
                    value=state.visual.globalParameter(name,row[3],paint.material);
                if(value===undefined)value=state.visual.property(paint,name);
            }
            if(state.video&&row[3]===0&&kind!=='light'&&kind!=='back'&&kind!=='opaque')
                value=state.video.resolve(n,value,name,graph.mainTexture||'_MainTex');
            if(!swap&&i in cache&&cache[i]===value)continue;
            cache[i]=value;
            if(row[3]!==0)write(pass,key,value);
            else if(kind==='light'||kind==='back'||kind==='opaque')pass[key]=value;
            else{
                item.shaderMaps[key]=value;
                if(value)bind(state.doc,value,item,key);
                else pass[key]=missing(row,kind);
                if(row[5]!=null&&pass.samplers?.[key]){
                    const sampler=pass.samplers[key];
                    sampler.wrap=row[6]===0?WrapMode.Repeat:row[6]===2?WrapMode.MirroredRepeat:WrapMode.ClampToEdge;
                    sampler.filtering=row[5]===1?FilteringMode.Nearest:FilteringMode.Bilinear;
                }
            }
        }
    };
}
