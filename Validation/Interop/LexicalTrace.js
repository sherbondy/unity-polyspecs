function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,done=false;
    return function(state){
        if(done||++tick<155)return;
        let cnt=0,read=0;
        const keys=Object.keys(lexicalReference);
        if(keys.length!==4)throw Error('Expected four clients');
        for(const name of keys){
            const ref=lexicalReference[name],client=state.find(name).scripts[0];
            if(!client.complete||client.checks!==ref.checks||client.count!==ref.samples.length)
                throw Error('Incomplete '+name+' after '+client.checks+' checks');
            for(let i=0;i<ref.samples.length;i++){
                if(client.samples[i]!==Math.fround(ref.samples[i]))throw Error(name+' differs at '+i);
            }
            cnt+=client.checks;read+=client.count;
        }
        done=true;
        print('[PolySpecs] Lexical | '+cnt+' checks, '+read+' values, sorted collections, culture, string search and hash sets PASS');
    };
})();
