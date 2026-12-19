function polyExtension(){}
polyExtension.beforeTick=(function(){
    let complete=false;
    return function(s){
        if(complete)return;
        const f=s.time.frameCount;
        if(!f)s.actions?.setKeys([]);
        if(f===3){
            const component=s.find('Parameter test').scripts.find(x=>x.$type==='InputValueProbe');
            if(!component?.finished||component.checks<40||s.exceptionCount)throw Error('Incomplete parameter survey');
            print('[PolySpecs] Input values '+JSON.stringify([component.checks,component.values]));
        }
        if(f>=166){
            complete=true;
            if(s.exceptionCount)throw Error('Input parameter survey');
            s.host.flushIntervals();
            print('[PolySpecs] Parameter survey finished');
        }
    };
})();
