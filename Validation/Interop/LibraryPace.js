// No step override, artificial input or per-frame pose transfer. The player
// chooses its own time step. Keep one run of 60 warm-up and 240 timed frames.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let finished=false;
    const sampled=[];
    return function(s){
        if(finished||s.time.frameCount<1)return;
        if(s.exceptionCount)throw Error('Exception during reference run');
        const frame=s.time.frameCount;
        if(frame===60||frame===180||frame===301){
            let active=0,running=0;
            for(const n of s.nodes)if(!n.dead&&s.active(n)){
                active++;
                for(const script of n.scripts)if(script.$running)running++;
            }
            sampled.push({frame,active,running});
        }
        if(frame===301){
            const intervals=s.host.flushIntervals();
            print('[PolySpecs] Library timing '+JSON.stringify({intervals,sampled,faults:s.exceptionCount}));
            print('[PolySpecs] Library timing complete');
            finished=true;
        }
    };
})();
