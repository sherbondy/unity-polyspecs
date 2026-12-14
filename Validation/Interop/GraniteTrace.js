function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,frames=0;
    return function(s){
        const p=s.find('Probe').scripts[0];
        if(done||++frames<80||p.step<90)return;
        const y=p.ball.$node.p.y;
        if(!s.physics.world3D||p.checks!==116||p.moves!==16||p.error>.0001||Math.abs(y-.35)>.003)
            throw Error('Granite checks '+p.checks+' moves '+p.moves+' error '+p.error+' y '+y);
        print('[PolySpecs] Granite | 16 mesh recooks, convex clone and native landing PASS');
        done=true;
    };
})();
