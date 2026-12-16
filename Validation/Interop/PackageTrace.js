function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,frame=0;
    return function(s){
        if(frame===0){
            const epoch=0/*UnityClock*/;
            s.time.captureDeltaTime=1/60;
            s.time.unscaledTime=s.time.time=s.time.loadedAt=epoch;
            s.time.fixedTime=s.time.fixedUnscaledTime=Math.floor(epoch/s.time.fixedDeltaTime)*s.time.fixedDeltaTime;
        }
        if(done||++frame<2)return;
        const trial=s.find('Client').scripts[0];
        if(trial.failure)throw Error('Integration failed '+trial.failure+' at '+trial.checks);
        if(frame>1000)throw Error('Integration timeout at '+trial.checks);
        if(!trial.complete||frame<65)return;
        if(!trial.checks||!trial.count)throw Error('Missing integration measurements');
        done=true;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const samples=trial.observations.slice(0,trial.count);
        if(!samples.every(Number.isFinite))throw Error('Invalid integration values');
        const raw=new Uint8Array(samples.length*4),view=new DataView(raw.buffer);
        for(let i=0;i<samples.length;i++)view.setFloat32(i*4,samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Package data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Package '+trial.$type+' | '+trial.checks+' checks, '+trial.count+' measurements sampled');
    };
})();
