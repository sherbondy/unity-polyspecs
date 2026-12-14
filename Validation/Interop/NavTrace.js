function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==navReference.length)throw Error('Navigation outputs '+d.results.length+' expected '+navReference.length);
        for(let i=0;i<navReference.length;i++){
            const e=Math.abs(navReference[i]-d.results[i]);
            if(!(e<.0001))throw Error('Navigation result '+i+' got '+d.results[i]+' expected '+navReference[i]);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] Navigation | '+navReference.length+' queries and route values, peak '+peak+' PASS');
    };
})();
