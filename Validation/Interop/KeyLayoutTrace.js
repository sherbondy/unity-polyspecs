function polyExtension(){}
polyExtension.beforeTick=(function(){
    let probe,previous=0,finished=false;
    const batch=[];
    function flush(){
        if(batch.length)print('[PolySpecs] Layout rows '+JSON.stringify(batch.splice(0)));
    }
    return function(s){
        if(finished)return;
        if(!probe)probe=s.find('Key survey').scripts.find(t=>t.$type==='KeyLayoutProbe');
        if(s.exceptionCount||!probe)throw Error('Key survey component');
        const i=probe.index,frame=s.time.frameCount;
        if(i>previous){
            if(i!==previous+1||!probe.matched)throw Error('Key identity '+i);
            previous=i;
            batch.push([probe.code,probe.label,probe.full,probe.path,probe.compact,probe.layout,probe.lookup]);
            if(i===1||i===2||i===3)print('[PolySpecs] Layout callback '+JSON.stringify([
                i,probe.changes,probe.length,probe.preedit,probe.commits,probe.text,!!probe.canceled
            ]));
            if(batch.length>=6)flush();
        }
        if(frame>=168){
            if(!probe.done||!probe.subscribed||i!==probe.count||!i)throw Error('Key survey unfinished');
            flush();
            const intervals=s.host.flushIntervals();
            print('[PolySpecs] Layout run '+JSON.stringify({frame,intervals,count:i,faults:s.exceptionCount}));
            print('[PolySpecs] Layout concluded');
            finished=true;
        }
    };
})();
