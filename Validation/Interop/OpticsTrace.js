function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==opticsReference.length)throw Error('Optics outputs '+d.results.length+' expected '+opticsReference.length);
        for(let i=0;i<opticsReference.length;i++){
            const expected=opticsReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('Optics result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] Optics | '+d.results.length+' camera values, peak '+peak+' PASS');
    };
})();
