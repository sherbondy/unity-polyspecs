function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const probe=s.find('Inline values').scripts[0],ref=fixedReference.facts;
        if(!probe||probe.used!==ref.length)throw Error('Incomplete collection probe '+probe?.used);
        for(let i=0;i<ref.length;i++){
            if(probe.facts[i]!==ref[i])
                throw Error('Collection fact '+i+' expected '+ref[i]+' got '+probe.facts[i]);
        }
        for(let i=0;i<fixedReference.labels.length;i++)if(probe.labels[i]!==fixedReference.labels[i])
            throw Error('Label '+i+' expected '+fixedReference.labels[i]+' got '+probe.labels[i]);
        print('[PolySpecs] Fixed strings, lists and sorting | '+ref.length+' integers and '+fixedReference.labels.length+' Unity strings PASS');
        done=true;
    };
})();
