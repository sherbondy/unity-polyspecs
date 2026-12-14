function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==matrixboardReference.length)throw Error('MatrixBoard outputs '+d.results.length+' expected '+matrixboardReference.length);
        for(let i=0;i<matrixboardReference.length;i++){
            const expected=matrixboardReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('MatrixBoard result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        done=true;
        print('[PolySpecs] MatrixBoard | '+d.results.length+' matrixboard values, peak '+peak+' PASS');
    };
})();
