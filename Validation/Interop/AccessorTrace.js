function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==99)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('Accessor stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        for(let i=0;i<t.phase;i++)
            print('[PolySpecs] Accessor phase '+i+' '+t.phaseChecks[i]+' '+t.phaseValues[i]);
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Accessor data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Accessor | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
