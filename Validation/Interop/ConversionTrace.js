function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==8)return;
        const client=s.find('Coordinates').scripts[0];
        if(client.count!==58)throw Error('Expected 58 values, found '+client.count);
        let matched=0;
        for(const key of ['scalars','cells','hashes']){
            const want=conversionReference[key],actual=client[key];
            if(actual.length!==want.length)throw Error(key+' length');
            for(let i=0;i<want.length;i++){
                if(want[i]!==actual[i])throw Error(key+'['+i+'] expected '+want[i]+' observed '+actual[i]);
                matched++;
            }
        }
        if(matched!==72)throw Error('Incomplete conversion reference');
        print('[PolySpecs] Mathematics | 14 conversions and '+matched+' values matched Unity PASS');
    };
})();
