function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Tasks').scripts[0];
        if(!sample.finished||sample.failure||sample.checks!==106)
            throw Error('Tasks stopped after '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Tasks | '+sample.checks+' checks, await, delay, results, faults and cancellation PASS');
    };
})();
