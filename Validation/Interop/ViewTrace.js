function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==66||trial.summary!=='View PASS')
            throw Error('Volume step '+trial.checks);
        print('[PolySpecs] Camera volume | 66 C# checks PASS');
    };
})();
