function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0,reported=false;
    return function(s){
        const p=s.find('Probe').scripts[0];
        if(reported||++frames<80||s.time.fixedTime<2.1)return;
        if(!p.ready||!s.physics.world3D||p.observations.length!==ridgeReference.length)
            throw Error('Ridge phase '+p.phase+' count '+p.observations.length);
        for(let i=0;i<ridgeReference.length;i++){
            if(!(Math.abs(p.observations[i]-ridgeReference[i])<.001))
                throw Error('Ridge '+i+' got '+p.observations[i]+' expected '+ridgeReference[i]);
        }
        if(Math.abs(p.ball.$node.p.y-.65)>.003)throw Error('Ridge landing '+p.ball.$node.p.y);
        print('[PolySpecs] Ridge | '+p.observations.length+' Unity values, terrain edits, Recast and PhysX PASS');
        reported=true;
    };
})();
