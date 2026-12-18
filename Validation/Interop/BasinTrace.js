function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==8)return;
        const actual=s.find('Basins').scripts[0],want=basinReference;
        if(want.overloads!==47||want.count!==56||actual.count!==want.count||want.used<100||want.errors!==7||actual.errors!==want.errors||
            actual.used!==want.used||actual.tail!==want.tail)throw Error('Buffer summary '+[actual.count,actual.used,actual.tail]);
        let peak=0;
        for(let i=0;i<want.used;i++){
            const d=Math.abs(want.distances[i]-actual.distances[i]);
            if(actual.rows[i]!==want.rows[i]||!(d<=.001))
                throw Error('Buffer '+i+' expected '+[want.rows[i],want.distances[i]]+' observed '+[actual.rows[i],actual.distances[i]]);
            peak=Math.max(peak,d);
        }
        print('[PolySpecs] Basins | 47 overloads, 56 buffered queries, 3 null buffers, '+want.used+' counters and layers, peak '+Math.round(peak*1e6)+' um PASS');
    };
})();
