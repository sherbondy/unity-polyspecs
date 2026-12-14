function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        if(done)return;
        const d=s.find("Playback").scripts[0];
        if(!d.values?.length)return;
        let count=0,peak=0;
        for(const key of ["text","values","checks"]){
            const ref=paletteReference[key];
            if(ref.length!==d[key].length)throw Error("Missing "+key);
            for(let i=0;i<ref.length;i++){
                const a=d[key][i],b=ref[i];
                if(key==="values"){
                    const delta=Math.abs(a-b);
                    if(!(delta<.00001))throw Error("Color "+i+" got "+a+" expected "+b);
                    peak=Math.max(delta,peak);
                }else if(a!==b)throw Error("Palette "+key+" "+i+" got "+a+" expected "+b);
                count++;
            }
        }
        done=true;
        print("[PolySpecs] Palette | 157 colors, "+count+" checks, peak "+peak+" PASS");
    };
})();
