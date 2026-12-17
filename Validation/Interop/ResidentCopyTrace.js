function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==40||trial.textureCPU!==7||trial.cubeCPU!==3||trial.summary!=='ResidentCopy PASS')
            throw Error('ResidentCopy step '+trial.checks);
        print('[PolySpecs] ResidentCopy | 40 C# checks, player CPU 7 3 PASS');
    };
})();
