function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==212||trial.summary!=='RayField PASS')
            throw Error('RayField step '+trial.checks);
        print('[PolySpecs] RayField | 212 C# checks PASS');
    };
})();
