function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Landfall').scripts[0];
        if(t.failure||frame>720)throw Error('Landfall stopped at '+t.checks+' '+t.failure);
        if(!t.complete||frame<65)return;
        if(s.doc.addressablesVersion!=='4.2.0'||s.doc.addresses.length!==2||s.doc.scenes.length!==3||
            s.doc.addresses.some(row=>row.primary.includes('Unused')))
            throw Error('Check the active catalog and asset stripping');
        if(t.loads!==9||t.unloads!==9||s.addresses.count()||s.find('Quarry marker')||s.find('Jetty marker'))
            throw Error('Landfall retained a scene or an operation');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        print('[PolySpecs] Landfall data 0 '+Base64.encode(raw));
        print('[PolySpecs] Landfall | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
