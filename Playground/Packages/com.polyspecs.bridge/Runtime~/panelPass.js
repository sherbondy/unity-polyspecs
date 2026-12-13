// Each slot and expression comes from the exporter's typed graph compiler.
// Only texture IDs, transforms and material values vary during playback.
function polyPanelPass(M,white,bind){
    function pixel(r,g,b){
        const t=ProceduralTextureProvider.createWithFormat(1,1,TextureFormat.RGBA8Unorm);
        t.control.setPixels(0,0,1,1,new Uint8Array([r,g,b,255]));
        return t;
    }
    const neutral=pixel(128,128,255),black=pixel(0,0,0),unlit=pixel(64,64,64);
    function write(pass,key,value){
        if(typeof value==='number'||typeof value==='boolean')pass[key]=new vec4(+value,0,0,0);
        else if(!value)pass[key]=new vec4(0,0,0,0);
        else if(value.r!==undefined)pass[key]=new vec4(value.r,value.g,value.b,value.a);
        else pass[key]=new vec4(value.x,value.y,value.z||0,value.w||0);
    }
    return function apply(state,item,n,data,maps,backdrop,swap){
        const graph=state.doc.panelShaders[n.raw.shader];
        const pass=item.pass||(item.pass=item.mat.mainPass);
        if(swap||!item.params){item.params=[];item.shaderMaps=Object.create(null)}
        const parameters=graph.parameters,cache=item.params;
        let pose;
        for(let i=0;i<parameters.length;i++){
            const row=parameters[i],key=row[0],name=row[1],kind=row[2];
            let value;
            if(kind==='time'){
                const t=state.time.time;
                pass[key]=new vec4(t,Math.sin(t),Math.cos(t),state.time.deltaTime);
                continue;
            }
            if(kind==='position'||kind==='scale'||kind==='rotation'){
                if(!pose)pose=state.world(n);
                value=pose[kind==='position'?'p':kind==='scale'?'s':'q'];
            }else if(kind==='light'){
                value=maps?.[name]||(!maps&&name==='lightBuffer0'?unlit:black);
            }else if(kind==='back')value=backdrop||black;
            else if(kind==='mask'&&data?.mask)value=data.mask;
            else if(kind==='normal'&&data?.normal)value=data.normal;
            else value=state.visual.property(n.paint,name);
            if(!swap&&i in cache&&cache[i]===value)continue;
            cache[i]=value;
            if(row[3]!==0)write(pass,key,value);
            else if(kind==='light'||kind==='back')pass[key]=value;
            else{
                item.shaderMaps[key]=value;
                if(value)bind(state.doc,value,item,key);
                else pass[key]=kind==='normal'?neutral:white;
            }
        }
    };
}
