// Each slot and expression comes from the exporter's typed graph compiler.
// Only texture IDs, transforms and material values vary during playback.
function polyPanelPass(M,white,bind){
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
    return function apply(state,item,n,data,maps,backdrop,swap,part=null){
        const graph=state.doc.panelShaders[part?.meshShader||(n.paint?.view||n.raw).shader];
        const paint=part||n.paint;
        const pass=item.pass||(item.pass=item.mat.mainPass);
        if(swap||!item.params){item.params=[];item.shaderMaps=Object.create(null)}
        const parameters=graph.parameters,cache=item.params;
        let pose,bounds;
        for(let i=0;i<parameters.length;i++){
            const row=parameters[i],key=row[0],name=row[1],kind=row[2];
            let value;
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
            }else if(kind==='back')value=backdrop||black;
            else if(kind==='mask'&&data?.mask)value=data.mask;
            else if(kind==='normal'&&data?.normal)value=data.normal;
            else value=state.visual.property(paint,name);
            if(state.video&&row[3]===0&&kind!=='light'&&kind!=='back')
                value=state.video.resolve(n,value,name,graph.mainTexture||'_MainTex');
            if(!swap&&i in cache&&cache[i]===value)continue;
            cache[i]=value;
            if(row[3]!==0)write(pass,key,value);
            else if(kind==='light'||kind==='back')pass[key]=value;
            else{
                item.shaderMaps[key]=value;
                if(value)bind(state.doc,value,item,key);
                else pass[key]=missing(row,kind);
                if(row.length>5&&pass.samplers?.[key]){
                    const sampler=pass.samplers[key];
                    sampler.wrap=row[6]===0?WrapMode.Repeat:row[6]===2?WrapMode.MirroredRepeat:WrapMode.ClampToEdge;
                    sampler.filtering=row[5]===1?FilteringMode.Nearest:FilteringMode.Bilinear;
                }
            }
        }
    };
}
