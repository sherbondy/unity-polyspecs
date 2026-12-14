function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const p=s.find('Float test').scripts[0],ref=precisionReference;
        if(p.flags!==ref.flags||p.steps.length!==ref.steps.length||p.samples.length!==ref.samples.length)
            throw Error("Float storage flags "+p.flags);
        for(let i=0;i<ref.steps.length;i++){
            if(p.steps[i]!==ref.steps[i]||p.samples[i]!==Math.fround(ref.samples[i]))
                throw Error("Float storage "+i+" got "+p.steps[i]+" / "+p.samples[i]);
        }
        print('[PolySpecs] Float storage | '+ref.steps.length+' loop exits and samples PASS');
        done=true;
    };
})();
