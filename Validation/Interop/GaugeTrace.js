function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure||t.stage!==5)throw Error('Gauge failure after '+t.checks+' checks '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Gauge groups '+JSON.stringify(t.counts.slice()));
        print('[PolySpecs] Gauge | '+t.checks+' host checks PASS');
    };
})();
