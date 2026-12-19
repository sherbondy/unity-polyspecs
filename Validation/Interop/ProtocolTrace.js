function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Client').scripts[0];
        if(t.failure||frame>3600)throw Error('Protocol stopped after '+t.checks+' checks '+t.failure);
        if(!t.complete||frame<65)return;
        if(t.completions!==5)throw Error('Protocol completion count '+t.completions);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Protocol data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Protocol | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
