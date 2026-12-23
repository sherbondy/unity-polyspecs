function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure||t.stage!==256)throw Error('Cadence failure after '+t.checks+' checks '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Cadence groups '+JSON.stringify(Array.from(t.counts)));
        print('[PolySpecs] Cadence | '+t.checks+' coroutine events');
    };
})();
