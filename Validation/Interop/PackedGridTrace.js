function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==65)return;
        const trial=s.find('Trigger').scripts[0];
        const kit=s.doc.mutableMeshes;
        if(!kit.some(m=>m.basis)||!kit.some(m=>m.basis===''))throw Error('Missing mesh residuals');
        const archive=s.doc.collisionMeshes;
        if(archive.length!==1||archive[0].source==null||!kit[archive[0].source]?.basis)
            throw Error('Missing shared mesh collider');
        if(trial.checks!==30||trial.summary!=='PackedGrid PASS')
            throw Error('PackedGrid step '+trial.checks);
        print('[PolySpecs] PackedGrid | 30 C# checks PASS');
    };
})();
