function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==paletteinfoReference.length)throw Error('PaletteInfo outputs '+d.results.length+' expected '+paletteinfoReference.length);
        for(let i=0;i<paletteinfoReference.length;i++){
            const expected=paletteinfoReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('PaletteInfo result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] PaletteInfo | '+d.results.length+' paletteinfo values, peak '+peak+' PASS');
    };
})();
