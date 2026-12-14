function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const g=s.find('Probe').scripts[0];
        if(done||g.stage!==5)return;
        if(!g.accepted||!g.blocked||!g.opened||!g.carved||!g.bypassed||
            !(g.spacing>=.99&&g.swerve>.25&&g.detour>1.2))
            throw Error('Crowd or obstacle mismatch '+[g.accepted,g.blocked,g.opened,g.carved,g.bypassed,g.spacing,g.swerve,g.detour]);
        print('[PolySpecs] Crossing | two agents, moving gate, carved detour and open route PASS');
        done=true;
    };
})();
