function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Values').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==50)
            throw Error('Object boundary '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Object boundaries | 50 checks, boxed values, casts, variance, collections, inheritance and reflection PASS');
    };
})();
