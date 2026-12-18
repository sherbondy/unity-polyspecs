function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==237||trial.summary!=='Signals PASS')
            throw Error('Signals step '+trial.checks);
        print('[PolySpecs] Signals | 237 C# checks PASS');
    };
})();
