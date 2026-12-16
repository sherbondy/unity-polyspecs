function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,frame=0;
    return function(s){
        if(done||++frame<3)return;
        const trial=s.find('Catalog').scripts[0];
        if(trial.failure)throw Error('Request failed '+trial.failure+' after '+trial.checks);
        if(frame>4000)throw Error('Request timeout after '+trial.checks);
        if(!trial.complete||frame<65)return;
        if(trial.checks!==22||trial.callbacks!==1)throw Error('Missing web check '+trial.checks);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        done=true;
        print('[PolySpecs] HTTPS | '+trial.checks+' checks, '+trial.bytes+' bytes, GET, completion order, 404 and abort PASS');
    };
})();
