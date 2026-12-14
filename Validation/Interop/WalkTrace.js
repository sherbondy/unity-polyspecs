function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,x=-3,advanced=false;
    return function(s){
        if(done)return;
        const d=s.find("Probe").scripts[0];
        if(!d.stage)return;
        const p=d.row;
        if(!d.requested||!d.walker.on||!Number.isFinite(p[0])||p[0]<x-.0001||p[0]>3.0001||p[1]>3.501)
            throw Error("Navigation walk "+d.updates+" at "+p[0]);
        if(p[0]>-.5&&p[4])advanced=true;
        x=p[0];
        if(d.stage===2){
            if(!advanced||Math.abs(x-3)>.0001||p[1]||p[4]||p[5]||p[7])throw Error("Navigation arrival");
            done=true;print("[PolySpecs] NavMeshAgent | six metres, acceleration, brake and arrival PASS");
        }
    };
})();
