function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0,done=false;
    return function(s){
        if(done||++frames<65)return;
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
        done=true;
        print('[PolySpecs] Addressables | 32 checks, prefab, shared texture, callbacks and release PASS');
    };
})();
