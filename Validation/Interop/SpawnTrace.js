function polyExtension(){}
polyExtension.beforeTick=(function(){
    let checked=0,complete=false;
    return s=>{
        if(complete||!s.time.frameCount)return;
        const probe=s.find('Factory').scripts[0];
        const boundary=spawnData.offsets[s.time.frameCount-1];
        if(probe.used!==boundary)throw Error('Spawn frame '+s.time.frameCount+' recorded '+probe.used+' expected '+boundary);
        for(;checked<boundary;checked++){
            const got=probe.values[checked],expected=spawnData.values[checked];
            if(got!==expected)throw Error('Spawn field '+checked+' got '+got+' expected '+expected);
        }
        if(checked===spawnData.values.length){
            if(s.nodes.length!==2)throw Error('Unexpected surviving nodes '+s.nodes.length);
            complete=true;
            print('[PolySpecs] '+checked+' Unity script and asset lifecycle values PASS');
        }
    };
})();
