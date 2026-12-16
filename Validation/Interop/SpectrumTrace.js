function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(state){
        if(done)return;
        const t=state.find('Client').scripts[0];
        if(++frame>310)throw Error('Spectrum timeout');
        if(!t.complete||frame<160)return;
        if(t.steps!==6||t.checks!==43)throw Error('Incomplete spectrum test');
        print('[PolySpecs] Audio analysis | 43 checks, two frequencies, six FFT windows, stereo source and listener PASS');
        done=true;
    };
})();
