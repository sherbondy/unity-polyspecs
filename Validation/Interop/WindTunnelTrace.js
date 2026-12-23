function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure||t.stage!==21)throw Error('Wind tunnel interrupted after '+t.checks+' checks '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        print('[PolySpecs] Wind stages '+JSON.stringify(t.sections.slice(0,t.stage)));
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Wind data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Wind tunnel | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
