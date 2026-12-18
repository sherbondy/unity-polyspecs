function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(tick<0)return;
        ++tick;
        const trial=s.find('Trigger').scripts[0];
        if(tick<180&&trial.summary!=='Capacity PASS')return;
        tick=-1;
        if(trial.checks!==42||trial.summary!=='Capacity PASS')
            throw Error('Capacity step '+trial.checks);
        print('[PolySpecs] Capacity | 42 C# checks PASS');
    };
})();
