function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==30||trial.summary!=='HighVolume PASS')
            throw Error('HighVolume step '+trial.checks);
        print('[PolySpecs] HighVolume | 30 C# checks PASS');
    };
})();
