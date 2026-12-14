function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const probe=s.find('Buffers').scripts[0];
        const facts=bufferFacts.facts;
        if(probe.used!==facts.length)throw Error('Missing observations '+probe.used);
        for(let i=0;i<facts.length;i++){
            const v=probe.facts[i];
            if(!Number.isFinite(v)||Math.abs(v-facts[i])>.00001)
                throw Error('Buffer '+i+' expected '+facts[i]+' got '+v);
        }
        print('[PolySpecs] Native arrays, slices, lists, references, mesh and line | '+facts.length+' Unity values PASS');
        done=true;
    };
})();
