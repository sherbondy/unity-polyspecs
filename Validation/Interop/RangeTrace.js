function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const c=s.find('Quay').scripts[0];
        if(c.failure||!c.complete||c.checks!==32||!c.delayed||c.callbacks!==2||c.retired!==1)
            throw Error('Addressables '+c.checks+' '+c.failure);
        if(s.doc.addresses.length!==2||s.doc.addresses.some(r=>r.keys.includes('unreferenced')))
            throw Error('Unrelated group member exported');
        const item=s.doc.addresses.find(r=>r.keys.includes('supply/crate'));
        const ink=s.doc.addresses.find(r=>r.keys.includes('supply/ink'));
        if(!ink||!item||!ink.dependencies.some(n=>item.dependencies.includes(n)))
            throw Error('Missing shared texture dependency');
        if(s.addresses.count()||s.find('Crate(Clone)'))throw Error('Release left active assets');
        print('[PolySpecs] Addressables | 32 checks alongside pointer storage PASS');
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('Range stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Range data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Range | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
