function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const sample=s.find("Keyboard").scripts[0];
        if(!sample.complete||sample.failure||sample.checks!==12)
            throw Error('Keyboard session '+sample.checks+' '+sample.failure);
        print('[PolySpecs] Software keyboard | 12 checks, session, character limit, selection and input module PASS');
    };
})();
