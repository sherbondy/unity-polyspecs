function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Producers').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==82)
            throw Error('Producers '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Producers contracts | 82 checks, batches, filters, deferred writes and startup PASS');
    };
})();
