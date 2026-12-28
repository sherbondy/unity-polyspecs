function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,frame=0;
    return function(s){
        if(done||++frame<65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete){
            if(frame>240)throw Error('Alloy stopped after '+t.count+' calls');
            return;
        }
        done=true;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const length=t.results.reduce((n,x)=>n+4+2*x.length,4);
        const bytes=new Uint8Array(length),view=new DataView(bytes.buffer);
        let at=0;
        function word(n){view.setUint32(at,n,true);at+=4}
        word(t.count);
        for(const value of t.results){
            if(typeof value!=='string')throw Error('Missing Alloy value');
            word(value.length);
            for(let j=0;j<value.length;j++){
                view.setUint16(at,value.charCodeAt(j),true);at+=2;
            }
        }
        for(let j=0;j<length;j+=384)
            print('[PolySpecs] Alloy data '+j+' '+Base64.encode(bytes.slice(j,j+384)));
        print('[PolySpecs] Alloy | '+t.count+' observations PASS');
    };
})();
