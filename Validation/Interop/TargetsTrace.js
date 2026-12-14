function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==targetsReference.length)throw Error('Targets outputs '+d.results.length+' expected '+targetsReference.length);
        for(let i=0;i<targetsReference.length;i++){
            const expected=targetsReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('Targets result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] Targets | '+d.results.length+' target values, peak '+peak+' PASS');
    };
})();
