function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const clock={frameDelta:1/60};
        if(done||s.time.frameCount<60)return clock;
        const t=s.find('Client').scripts[0];
        if(!t.complete&&s.time.frameCount<360)return clock;
        if(!t.complete||t.firstFailure||s.exceptionCount!==0)
            throw Error('FAIL transition, phase '+t.phase+', check '+t.firstFailure+', history '+t.history.slice(0,t.visit).join(','));
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        print('[PolySpecs] Transition data 0 '+Base64.encode(raw));
        print('[PolySpecs] Transition | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;return clock;
    };
})();
