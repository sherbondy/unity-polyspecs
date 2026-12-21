// Read the C# client's observations only after all updates finish.
// Expected values are kept outside the generated Lens.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==149)return {frameDelta:1/30};
        const client=s.find('Client').scripts[0];
        const name=({RoomTrial:'Acoustics',GeometryTrial:'Geometry',FilterTrial:'Filters',CastTrial:'Batches',SaveTrial:'Save graph',DeviceLayoutTrial:'Device layouts',FormationTrial:'Formation',ValleyTrial:'Valley',PanelTrial:'Panel layout'})[client.$type];
        if(!name||!client.complete||client.failure||s.exceptionCount)
            throw Error('Rig comparison stopped at '+client.checks+' '+client.failure);
        const say=message=>print('[PolySpecs] '+message);
        s.apiUsage.emit(say);
        for(let i=0;i<client.phase;i++)
            say(name+' phase '+i+' '+client.phaseChecks[i]+' '+client.phaseValues[i]);
        const data=new Uint8Array(client.count*4),view=new DataView(data.buffer);
        for(let i=0;i<client.count;i++)view.setFloat32(i*4,client.samples[i],true);
        for(let i=0;i<data.length;i+=384)
            say(name+' data '+i+' '+Base64.encode(data.slice(i,i+384)));
        say(name+' | '+client.checks+' checks, '+client.count+' measurements PASS');
    };
})();
