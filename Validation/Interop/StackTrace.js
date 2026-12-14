function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s,send,entries,comfort,output){
        if(++tick%10!==7||tick>57)return;
        const probe=s.find('Probe').scripts[0];
        const index=Math.floor(tick/10);
        if(probe.checks!==5||probe.phase!==index+1)throw Error('Stack phase '+probe.phase+' checks '+probe.checks);
        if(output){
            const t=ProceduralTextureProvider.createFromTexture(output);
            const w=t.getWidth(),h=t.getHeight(),bytes=new Uint8Array(4*w);
            t.control.getPixels(0,Math.floor(h/2),w,1,bytes);
            let code='';
            for(let x=32;x<=168;x+=34){
                const k=4*Math.floor(w*x/200);
                code+=bytes[k]>170?'R':bytes[k+1]>170?'G':bytes[k+2]>170?'B':'?';
            }
            if(code!==stackReference[index])throw Error('Stack '+index+' got '+code+' expected '+stackReference[index]);
        }
        if(tick===57)print(output?'[PolySpecs] Stack | 30 pixels, overlay order, disable, depth, clear and restore PASS':
            '[PolySpecs] Stack | overlay API PASS');
    };
})();
