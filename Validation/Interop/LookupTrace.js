function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0,done=false;
    return function(s){
        if(done||++frames<65)return;
        const c=s.find('Lookup').scripts[0];
        if(c.failure||!c.complete||c.checks!==8||c.callbacks!==2)
            throw Error('Key lookup '+c.checks+' '+c.failure);
        if(s.doc.addresses.length!==2||s.addresses.count())throw Error('Lookup lifetime');
        done=true;
        print('[PolySpecs] Addressables | eight checks, dynamic keys, conversion and synchronous waiting PASS');
    };
})();
