function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||!d.phase)return;
        let peak=0;
        if(d.results.length!==profileReference.length)throw Error('Profile outputs '+d.results.length+' expected '+profileReference.length);
        for(let i=0;i<profileReference.length;i++){
            const expected=profileReference[i],e=Math.abs(expected-d.results[i]);
            if(!(e<.00015+.000003*Math.abs(expected)))throw Error('Profile result '+i+' got '+d.results[i]+' expected '+expected);
            peak=Math.max(peak,e);
        }
        if(d.checks!==28||d.asks!==1||d.quits||d.rendered!==5)throw Error('Incomplete diagnostics');
        if(s.time.frameCount<64)return;
        if(d.frames[0].cpuMainThreadFrameTime<=0||!Number.isFinite(d.frames[0].cpuMainThreadFrameTime))
            throw Error('CPU timer unavailable');
        s.pause(true);s.pause(false);
        if(d.focused!==11)throw Error('Pause or resume signal missing');
        done=true;
        print('[PolySpecs] Profile | '+d.results.length+' Unity settings, '+d.checks+' checks, timed scopes, focus and quit veto PASS');
    };
})();
