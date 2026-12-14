function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const g=s.find('Probe').scripts[0];
        if(done||g.phase!==2)return;
        let peak=0;
        if(!g.completed||!g.changed||g.values.length!==bakeReference.length)
            throw Error('Runtime bake '+g.completed+' '+g.changed+' '+g.values.length);
        for(let i=0;i<g.values.length;i++){
            const error=Math.abs(g.values[i]-bakeReference[i]);
            if(!(error<.0001))throw Error('Runtime bake value '+i+' got '+g.values[i]+' expected '+bakeReference[i]);
            peak=Math.max(peak,error);
        }
        print('[PolySpecs] Runtime navigation | '+g.values.length+' values, remove bridge, rebuild and reconnect PASS');
        done=true;
    };
})();
