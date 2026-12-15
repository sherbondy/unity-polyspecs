function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find('Calendar').scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==49)
            throw Error('DateTime '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Calendar contracts | 49 checks, ticks, calendars, timestamps, culture and offsets PASS');
    };
})();
