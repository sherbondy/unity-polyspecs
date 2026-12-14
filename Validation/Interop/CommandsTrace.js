function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==commandsReference.length)throw Error('Commands outputs '+d.results.length+' expected '+commandsReference.length);
        for(let i=0;i<commandsReference.length;i++){
            const expected=commandsReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('Commands result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] Commands | '+d.results.length+' command values, peak '+peak+' PASS');
    };
})();
