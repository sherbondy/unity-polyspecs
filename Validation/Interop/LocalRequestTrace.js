function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Archive').scripts[0];
        if(s.doc.webOrigins?.length||s.adapter.webRead)throw Error('Offline Lens unexpectedly includes networking');
        if(!sample.complete||sample.failure||sample.transfers!==5||sample.checks!==12)
            throw Error('Offline check '+sample.checks+' '+sample.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Local files | 5 transfers, 12 checks, no InternetModule PASS');
    };
})();
