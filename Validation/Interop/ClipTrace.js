function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        if(done)return;
        const d=s.find('Movement').scripts[0];
        if(d.phase!==32)return;
        const values=d.result;
        if(!d.links||values.length!==clipReference.length)throw Error('Animation graph endpoints');
        let max=0;
        for(let i=0;i<values.length;i++){
            const error=Math.abs(values[i]-clipReference[i]);
            if(!(error<.001))throw Error('Clip '+i+' error '+error);
            max=Math.max(max,error);
        }
        done=true;
        print('[PolySpecs] Clips | '+values.length+' transforms, peak '+max+' PASS');
    };
})();
