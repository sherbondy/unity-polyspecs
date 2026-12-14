function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        if(done)return;
        const d=s.find('Playback').scripts[0];
        if(!d.values?.length)return;
        if(d.flags.join()!==poseReference.flags.join())throw Error("Type or hash mismatch "+d.flags.join());
        if(d.values.length!==poseReference.values.length)throw Error("Missing rotations");
        let peak=0;
        for(let i=0;i<d.values.length;i++){
            const err=Math.abs(d.values[i]-poseReference.values[i]);
            if(!(err<.0001))throw Error("Rotation "+i+" got "+d.values[i]+" expected "+poseReference.values[i]);
            peak=Math.max(err,peak);
        }
        done=true;
        print("[PolySpecs] Pose | "+(d.values.length+d.flags.length)+" type and rotation checks, peak "+peak+" PASS");
    };
})();
