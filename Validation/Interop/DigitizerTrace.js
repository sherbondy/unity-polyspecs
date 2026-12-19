function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Digitizer').scripts[0];
        if(t.failure||frame>720)throw Error('Digitizer stopped at '+t.checks+' '+t.failure);
        if(!t.complete||frame<65)return;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Digitizer data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Digitizer | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
