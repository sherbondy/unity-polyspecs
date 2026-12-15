function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Regex').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==53)
            throw Error('Regex '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Regex contracts | 53 checks, pattern syntax, captures and replacement PASS');
    };
})();
