function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s,send,entries,comfort,output){
        if(++tick%10!==7||tick>147)return;
        const probe=s.find('Probe').scripts[0],index=Math.floor(tick/10);
        if(probe.checks!==9||probe.phase!==index+1)throw Error('Levels phase '+probe.phase+' checks '+probe.checks);
        if(output){
            const t=ProceduralTextureProvider.createFromTexture(output);
            const w=t.getWidth(),h=t.getHeight(),bytes=new Uint8Array(4);
            t.control.getPixels(Math.floor(w*.5),Math.floor(h*.5),1,1,bytes);
            const code=bytes[0]>170?'R':bytes[1]>170?'G':bytes[2]>170?'B':'-';
            const ref=index<12?detailReference[index]:['G','B','R'][index-12];
            if(code!==ref)throw Error('Levels '+index+' got '+code+' expected '+ref);
            if(index>=12&&w!==(index===14?1024:640))throw Error('Incorrect scaled panel width '+w);
        }
        if(tick===147)print(output?'[PolySpecs] Detail | 12 Unity pixels, quality bias, maximum LOD, scale and restore PASS':
            '[PolySpecs] Detail | LOD group API PASS');
    };
})();
