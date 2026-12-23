function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure||t.stage!==9||t.used!==156)throw Error('Menus failure after '+t.checks+' checks '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Menus groups '+JSON.stringify([t.stage,t.checks,t.used].concat(t.counts.slice(),t.readings.slice(0,t.used))));
        print('[PolySpecs] Menus | '+t.checks+' menu checks PASS');
    };
})();
