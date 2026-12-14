function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,frame=0;
    return function(s){
        if(done||++frame<4)return;
        const trial=s.find('Arm').scripts[0];
        if(transformReference.length!==trial.count)throw Error('Transform count '+trial.count);
        let peak=0;
        for(let i=0;i<trial.count;i++){
            const expected=transformReference[i],actual=trial.observed[i];
            const difference=Math.abs(expected-actual);
            if(!(difference<.00005))throw Error('Transform '+i+' expected '+expected+' got '+actual);
            peak=Math.max(peak,difference);
        }
        done=true;
        print('[PolySpecs] Jobs | '+trial.count+' Unity values, peak '+peak+', invalid transforms and dependencies PASS');
    };
})();
