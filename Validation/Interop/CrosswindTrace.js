function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    const ticks=[18,36,54,72];
    function capture(bytes){
        const rows=[],hex=n=>(n<16?"0":"")+n.toString(16);
        let order="";
        for(let y=0;y<64;y++){
            let line="";
            for(let x=0;x<64;){
                const start=x,index=(64*y+x++)*4;
                while(x<64){
                    const next=(64*y+x)*4;
                    if(bytes[next]!==bytes[index]||bytes[next+1]!==bytes[index+1]||bytes[next+2]!==bytes[index+2])break;
                    x++;
                }
                line+=hex(x-start)+hex(bytes[index])+hex(bytes[index+1])+hex(bytes[index+2]);
            }
            let id=rows.indexOf(line);
            if(id<0){id=rows.length;rows.push(line)}
            order+=hex(id);
        }
        const data=order+"|"+rows.join("|");
        for(let i=0;i<data.length;i+=720)
            print("[PolySpecs] Renderer pixels "+frame+" "+i+" "+data.slice(i,i+720));
    }
    return function(s){
        const index=ticks.indexOf(++frame);
        if(index<0)return;
        const feature=s.assets.find(x=>x.$type==="CrosswindFeature");
        if(!feature||feature.passes!==2||!feature.filter||feature.draws<Math.min(frame-2,52))
            throw Error("Missing runtime filter on frame "+frame);
        const target=s.visual.texture(s.find("Scope").projection.target);
        const bytes=s.adapter.readTexture(target);
        if(bytes?.length!==16384)throw Error("No 64x64 color attachment");
        capture(bytes);
        print("[PolySpecs] Filter state | "+frame+" "+feature.passes+" "+feature.interval+" "+feature.draws);
        if(index===0)feature.interval=1.5;
        if(index===1)feature.interval=3;
        if(index===2)s.call("Rendering.Universal.ScriptableRendererFeature","SetActive",feature,[0]);
        if(index===3)print("[PolySpecs] Crosswind | 4 color targets sampled");
    };
})();
