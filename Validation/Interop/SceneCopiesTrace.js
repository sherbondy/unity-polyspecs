function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==25||trial.summary!=='SceneCopies PASS')
            throw Error('SceneCopies step '+trial.checks);
        print('[PolySpecs] SceneCopies | 25 C# checks PASS');
    };
})();
