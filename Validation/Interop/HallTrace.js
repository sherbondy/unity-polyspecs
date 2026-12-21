// Sample the client's own output only. The verifier reads the desktop
// reference outside Lens Studio after the authenticated build finishes.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,sent=false;
    const say=message=>print('[PolySpecs] '+message);
    return function(state){
        const tick={frameDelta:1/30};
        if(sent)return tick;
        const c=state.find('Client').scripts[0];
        if(state.exceptionCount||c.failure||++frame>360){
            sent=true;
            throw Error('Trial stopped in '+c.$type+' phase '+c.phase+' after '+c.checks+' checks '+(c.failure||''));
        }
        if(!c.complete||frame<96)return tick;
        const name=c.$type.replace(/Trial$/,'');
        sent=true;
        state.apiUsage.emit(say);
        for(let i=0;i<c.phase;i++)say(name+' phase '+i+' '+c.phaseChecks[i]+' '+c.phaseValues[i]);
        const bytes=new Uint8Array(c.count*4),view=new DataView(bytes.buffer);
        for(let i=0;i<c.count;i++)view.setFloat32(i*4,c.samples[i],true);
        for(let i=0;i<bytes.length;i+=384)
            say(name+' data '+i+' '+Base64.encode(bytes.slice(i,i+384)));
        say(name+' | '+c.checks+' checks, '+c.count+' measurements PASS');
        return tick;
    };
})();
