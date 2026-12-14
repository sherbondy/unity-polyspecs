function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const probe=s.find('Tables').scripts[0],ref=tableReference.facts;
        if(!probe||probe.used!==ref.length)throw Error('Incomplete collection probe '+probe?.used);
        for(let i=0;i<ref.length;i++){
            if(probe.facts[i]!==ref[i])
                throw Error('Collection fact '+i+' expected '+ref[i]+' got '+probe.facts[i]);
        }
        print('[PolySpecs] Hash sets, maps, multi-values and queues | '+ref.length+' Unity integers PASS');
        done=true;
    };
})();
