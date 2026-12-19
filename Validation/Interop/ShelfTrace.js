function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Shelf').scripts[0];
        if(t.failure||frame>720)throw Error('Shelf stopped at '+t.checks+' '+t.failure);
        if(!t.complete||frame<65)return;
        if(s.doc.addressablesVersion!=='4.2.0'||s.doc.addresses.length!==5||
            s.doc.addresses.some(row=>row.primary.includes('Unused')))
            throw Error('Check the active catalog and asset stripping');
        if(t.asynchronous!==3||t.retired!==1||s.addresses.count()||s.find('Berry(Clone)'))
            throw Error('Shelf retained a lease, a task or an instance');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        print('[PolySpecs] Shelf data 0 '+Base64.encode(raw));
        print('[PolySpecs] Shelf | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
