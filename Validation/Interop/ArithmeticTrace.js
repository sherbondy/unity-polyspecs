function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==773||trial.score!==214997||Math.abs(trial.sum+141.153091)>.002||trial.summary!=='Arithmetic PASS')
            throw Error('Arithmetic step '+trial.checks);
        print('[PolySpecs] Arithmetic | 773 C# checks PASS');
    };
})();
