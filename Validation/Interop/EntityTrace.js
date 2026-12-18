function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==8)return;
        const t=s.find('Directory').scripts[0];
        if(t.checks!==34||t.summary!=='Ready'||t.keyHash!==t.objectHash||
            t.alternateHash!==1429507002||t.written!=='1985229328:-19088744'||
            t.hexadecimal!=='76543210:-19088744'||t.formatted!=='76543210:FEDCBA98')
            throw Error('EntityId check '+t.checks);
        print('[PolySpecs] EntityId | '+t.checks+' checks, hash '+t.alternateHash+', '+t.formatted+' PASS');
    };
})();
