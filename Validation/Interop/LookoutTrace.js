function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Lookout').scripts[0];
        if(t.failure||frame>720)throw Error('Lookout stopped at '+t.checks+' '+t.failure);
        if(!t.complete||frame<8)return;
        if(!s.doc.cullingGroups||s.culling.count()||s.find('Lookout camera')||s.find('Reference point'))
            throw Error('Lookout leaked a culling group or helper object');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Lookout data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Lookout | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
