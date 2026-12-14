function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,compared=0,peak=0;
    const ref=filterReference,frames=[14,48,84];
    const n=ref.copyColor?2:1,steps=ref.callbacks.flat();
    function sample(s,t,slot,phase){
        if(!t||!t.created||t.width!==96||t.height!==64)throw Error("Missing render texture");
        const bytes=s.adapter.readTexture(t);
        if(!bytes)throw Error("No render target at frame "+frame);
        const rgb=[],total=ref.grid?24:5;
        for(let j=0;j<total;j++){
            const x=ref.grid?j%6*16+8:[12,24,48,72,84][j];
            const y=ref.grid?Math.floor(j/6)*16+8:32;
            const i=(y*96+x)*4;
            rgb.push(bytes[i],bytes[i+1],bytes[i+2]);
        }
        const want=ref.rgb[n*phase+slot];
        if(want.length!==rgb.length)throw Error("Unexpected number of color samples");
        const diff=Math.max(...rgb.map((value,i)=>Math.abs(value-want[i])));
        print("[PolySpecs] Renderer RGB "+frame+" "+slot+" | "+rgb.join(",")+" | peak "+diff);
        if(diff>2)throw Error("URP color differs from Unity at frame "+frame+" by "+diff);
        peak=Math.max(peak,diff);
        compared+=total;
    }
    return function(s){
        const phase=frames.indexOf(++frame);
        if(phase<0)return;
        const camera=s.find("Scope");
        if(steps.length){
            const feature=s.assets.find(x=>x.$type==="SurveyFeature");
            if(!feature||steps.some((v,i)=>feature.log[i]!==v))throw Error("Renderer callback sequence differs from Unity");
        }
        sample(s,s.visual.texture(camera.projection.target),0,phase);
        if(ref.copyColor)sample(s,s.visual.shaderValue("GetGlobalTexture","_CopyColorTexture"),1,phase);
        if(frame!==84){
            if(ref.id==="targetsweep"||ref.id==="classicsweep")
                s.call("Camera","set_cullingMask",camera.components.Camera,[1<<(21+phase)]);
            if(ref.id==="palettebypass"){
                const feature=s.assets.find(x=>x.$type==="HarborGradeFeature");
                s.call("Rendering.Universal.ScriptableRendererFeature","SetActive",feature,[phase]);
            }
            return;
        }
        print("[PolySpecs] Renderer channels | peak "+peak);
        if(steps.length)print("[PolySpecs] Renderer features | "+steps.length+" callback and camera values PASS");
        print("[PolySpecs] Renderer features | "+compared+" color samples, camera and pass targets PASS");
    };
})();
