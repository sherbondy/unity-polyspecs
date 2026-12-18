function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==14||trial.summary!=='Wake PASS')
            throw Error('Wake step '+trial.checks);
        print('[PolySpecs] Wake | 14 C# checks PASS');
    };
})();
