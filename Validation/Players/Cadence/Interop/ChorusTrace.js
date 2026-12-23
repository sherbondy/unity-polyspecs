function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.phase!==8)throw Error('Chorus stopped after '+t.count+' readings');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Chorus marks '+JSON.stringify(t.marks.slice(0,t.phase)));
        for(let i=0;i<t.count;i+=32)
            print('[PolySpecs] Chorus series '+i+' '+JSON.stringify(t.readings.slice(i,Math.min(i+32,t.count))));
        print('[PolySpecs] Chorus | '+t.count+' animator readings');
    };
})();
