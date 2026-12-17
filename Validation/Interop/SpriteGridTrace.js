function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==120||trial.summary!=='SpriteGrid PASS')
            throw Error('SpriteGrid step '+trial.checks);
        print('[PolySpecs] SpriteGrid | 120 C# checks PASS');
    };
})();
