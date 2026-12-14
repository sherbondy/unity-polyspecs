function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==pipelineReference.length)throw Error('Pipeline outputs '+d.results.length+' expected '+pipelineReference.length);
        for(let i=0;i<pipelineReference.length;i++){
            const expected=pipelineReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('Pipeline result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] Pipeline | '+d.results.length+' pipeline values, peak '+peak+' PASS');
    };
})();
