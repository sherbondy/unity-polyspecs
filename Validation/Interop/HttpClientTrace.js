function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Client').scripts[0];
        const run=t.active;
        if(t.failed||frame>5400)throw Error('Courier stopped in '+run?.stage+' after '+run?.checks+' checks '+t.failed);
        if(!t.complete||frame<65)return;
        const values=[run.checks,run.messages,run.redirects,run.cancellations,run.bodies].join(' ');
        if(values!=='494 9 54 2 4')throw Error('Unexpected Courier results '+values);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] HttpClient | '+values+' PASS');
        done=true;
    };
})();
