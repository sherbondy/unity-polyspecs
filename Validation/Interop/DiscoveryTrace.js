function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==24||trial.summary!=='Discovery PASS')
            throw Error('Discovery step '+trial.checks);
        print('[PolySpecs] Discovery | 24 C# checks PASS');
    };
})();
