function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==110||trial.summary!=='Cubemap PASS')
            throw Error('Cubemap step '+trial.checks);
        print('[PolySpecs] Cubemap and probe | 110 C# checks PASS');
    };
})();
