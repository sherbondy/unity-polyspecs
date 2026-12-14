function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0,done=false;
    return function(s){
        if(done||++frames<65)return;
        const c=s.find('Quay').scripts[0];
        if(c.failure||!c.complete||c.checks!==22||c.callbacks!==1||c.removed||c.late!==1)
            throw Error('ResourceRequest '+c.checks+' '+c.failure);
        if(s.doc.textAssets.length!==4||s.doc.textAssets.filter(r=>r.raw).length!==2)
            throw Error('Unexpected duplicate or incorrectly encoded files');
        done=true;
        print('[PolySpecs] Quay | 22 checks, UTF-8 and UTF-16, binary bytes, three requests PASS');
    };
})();
