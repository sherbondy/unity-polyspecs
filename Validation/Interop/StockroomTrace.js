function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Stockroom').scripts[0];
        if(t.failure||frame>720)throw Error('Stockroom stopped at '+t.checks+' '+t.failure);
        if(!t.complete||frame<65)return;
        if(s.doc.addressablesVersion!=='4.2.0'||s.doc.addresses.length!==6||
            !s.doc.addresses.some(row=>row.keys.includes('supply/Unused')))
            throw Error('Check the active catalog and asset stripping');
        if(s.addresses.count()||s.find('Unused(Clone)'))
            throw Error('Stockroom retained a lease, a task or an instance');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        print('[PolySpecs] Stockroom data 0 '+Base64.encode(raw));
        print('[PolySpecs] Stockroom | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
