function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Assembly').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==32)
            throw Error('Assembly '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Assembly contracts | 32 checks, virtual slots, events, boxed JSON and anchored rects PASS');
    };
})();
