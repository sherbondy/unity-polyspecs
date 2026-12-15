function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Numeric').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==54)
            throw Error('Numeric '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Numeric contracts | 54 checks, cultures, conversions and numeric ranges PASS');
    };
})();
