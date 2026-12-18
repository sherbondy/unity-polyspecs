function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==99||trial.summary!=='Gate PASS')
            throw Error('Gate step '+trial.checks);
        print('[PolySpecs] Gate | 99 C# checks PASS');
    };
})();
