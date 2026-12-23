// Record the Timeline's own playback. All clock and property evaluation
// takes place inside the Lens from the exported tracks and bindings.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const step={frameDelta:1/30},intervals=[];
    let frame=0,previous,done=false;
    function record(s){
        const t=s.find('Observer').scripts[0];
        if(t.frame!==frame)throw Error('Expected sequence frame '+frame+', received '+t.frame);
        const row=[frame,t.active,t.movieState,t.canState,t.movieTime,t.canTime,t.volume];
        for(let i=0;i<12;i++){
            const p=t.positions[i],q=t.rotations[i];
            row.push(p.x,p.y,p.z,q.x,q.y,q.z,q.w);
        }
        if(!row.every(Number.isFinite))throw Error('Invalid sequence pose at frame '+frame);
        for(let start=0;start<row.length;start+=36)
            print('[PolySpecs] Cutscene data '+frame+' '+start+' '+JSON.stringify(row.slice(start,start+36)));
    }
    return function(s){
        if(done)return step;
        const now=Number(getRealTimeNanos());
        if(previous!=null){
            intervals.push(Math.round((now-previous)/1000));
            record(s);
        }
        previous=now;
        if(frame===660){
            if(s.exceptionCount)throw Error('Timeline callbacks failed');
            s.apiUsage.emit(v=>print('[PolySpecs] '+v));
            for(let i=0;i<intervals.length;i+=48)
                print('[PolySpecs] Cutscene intervals '+i+' '+JSON.stringify(intervals.slice(i,i+48)));
            print('[PolySpecs] Cutscene | '+frame+' samples');
            done=true;
        }else ++frame;
        return step;
    };
})();
