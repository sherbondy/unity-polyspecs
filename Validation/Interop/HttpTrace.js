function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,stage='';
    return function(s){
        if(done||++frame<3)return;
        const trial=s.find('Service').scripts[0];
        if(trial.stage!==stage){
            stage=trial.stage;
            print('[PolySpecs] HTTP stage '+stage+' at '+trial.checks);
        }
        if(trial.failure)throw Error('HTTP failed '+trial.failure+' after '+trial.checks);
        if(frame>6000)throw Error('HTTP timeout at '+stage);
        if(!trial.complete||frame<65)return;
        const n=trial.extended?65:21,count=trial.extended?662:202;
        if(trial.transfers!==n||trial.callbacks!==n||trial.checks!==count)throw Error('Missing HTTP checks');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        done=true;
        print('[PolySpecs] HTTP '+(trial.extended?'adapter':'direct')+' | '+trial.transfers+' transfers, '+trial.callbacks+
            ' callbacks, '+trial.checks+' checks, binary files, forms, handlers, texture, silent WAV, timeout and abort PASS');
    };
})();
