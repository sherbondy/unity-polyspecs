function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==43||trial.summary!=='StreamData PASS')
            throw Error('StreamData step '+trial.checks);
        print('[PolySpecs] StreamData | 43 C# checks PASS');
    };
})();
