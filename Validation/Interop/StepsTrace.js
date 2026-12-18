function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==100)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==1912||trial.summary!=='Steps PASS')
            throw Error('Steps sample '+trial.checks);
        print('[PolySpecs] Steps | 1912 C# checks PASS');
    };
})();
