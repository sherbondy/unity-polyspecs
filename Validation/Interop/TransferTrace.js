function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Transfer').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==250)
            throw Error('Request constructors '+sample.checks+' '+sample.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Transfer contracts | 250 checks, requests, handlers, native data, encoding and multipart PASS');
    };
})();
