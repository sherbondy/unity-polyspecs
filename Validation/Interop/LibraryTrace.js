function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==31||trial.summary!=='Library PASS')
            throw Error('Library step '+trial.checks);
        print('[PolySpecs] Library | 31 C# checks PASS');
    };
})();
