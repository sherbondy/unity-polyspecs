// Only acknowledge the actual C# client results, after delayed samples.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    const checks={"RoutesTrial":17,"DirectoryTrial":20,"HudTrial":16,"MeshSprayTrial":113,"MeterTrial":35,"ScoreProbe":25,"TreeProbe":7,"ReferenceTrial":26};
    return s=>{
        if(done||s.time.frameCount<60)return;
        for(const name of Object.keys(checks)){
            const client=s.find(name==='ReferenceTrial'?'Client':name).scripts[0];
            if(client.checks!==checks[name])throw Error(name+' reached '+client.checks+' checks');
            if(name==='ReferenceTrial'&&(!client.done||client.summary))throw Error('Graph '+client.summary);
            if(name==='MeterTrial'&&client.summary!=='Measured')throw Error('Recorder did not finish');
            if(name==='ScoreProbe'&&client.encoded.length!==1110)throw Error('JSON record length');
        }
        print('[PolySpecs] Player data | 259 checks across 8 player clients PASS');
        done=true;
    };
})();
