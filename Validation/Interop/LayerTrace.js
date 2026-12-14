function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        if(done)return;
        const d=s.find("Layers").scripts[0];
        if(d.phase!==64)return;
        if(layersReference.flags.join()!==d.flags.join())throw Error("Timeline marker API "+d.flags.join());
        if(d.values.length!==layersReference.values.length)throw Error("Missing poses");
        let peak=0;
        for(let i=0;i<d.values.length;i++){
            const diff=Math.abs(d.values[i]-layersReference.values[i]);
            if(!(diff<.0001))throw Error("Layer "+i+" got "+d.values[i]+" expected "+layersReference.values[i]);
            peak=Math.max(diff,peak);
        }
        print("[PolySpecs] Timeline layers | "+d.values.length+" masked values, "+d.flags.length+" marker and track checks PASS");
        done=true;
    };
})();
