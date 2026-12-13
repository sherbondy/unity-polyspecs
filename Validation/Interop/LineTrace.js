function polyExtension(){}
polyExtension.beforeTick=(s,submit,entries)=>{
    if(s.time.frameCount!==10)return;
    const p=s.find("Strokes").scripts[0];
    if(!p.independent||!p.steady||p.pointCount!==5||p.green<.99)throw Error("FAIL line binding");
    for(let i=0;i<7;i++){
        const n=s.find("Path "+i),item=entries[n.id]?.visuals[0];
        if(!item?.ribbon?.isValid()||!item.visual.enabled)throw Error("FAIL line strip "+i);
    }
    print("[PolySpecs] Seven LineRenderer strips PASS");
};
