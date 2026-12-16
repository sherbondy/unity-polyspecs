function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(frame===0){
            s.time.time=s.time.unscaledTime=s.time.loadedAt=polyStartTimes[0];
            s.time.fixedTime=s.time.fixedUnscaledTime=polyStartTimes[1];
            s.time.captureDeltaTime=Math.fround(.02);
        }
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('Phases stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Phases data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Phases | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
