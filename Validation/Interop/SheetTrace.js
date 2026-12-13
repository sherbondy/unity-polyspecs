function polyExtension(){}
function sheetDelta(row,position,uv,corners){
    const samples=new Set();
    let error=0;
    for(let i=0;i<4;i++){
        const k=(uv[2*i+1]>.5?2:0)+(uv[2*i]>.5?1:0);
        samples.add(k);
        for(let j=0;j<3;j++){
            const x=position[3*i+j]*(j===2?-1:1);
            error=Math.max(error,Math.abs(row.points[k*3+j]-x));
            corners[k*3+j]=x;
        }
    }
    if(samples.size!==4||position.length!==12)throw Error('Missing billboard corner');
    return error;
}
polyExtension.beforeTick=(function(){
    let completed=0,max=0;
    return (s,send,entries)=>{
        const step=s.find("Streaks").scripts[0].step;
        if(!step||completed===step)return;
        if(completed+1!==step)throw Error('Skipped billboard check');
        const start=step-1;
        const data=new Float32Array(72);
        {
            for(let i=0;i<6;i++){
                const row=sheetSamples[start+48*i],n=s.find(row.name);
                const batch=entries[n.id].batches.values().next().value;
                const mesh=batch.visual.mesh;
                const d=sheetDelta(row,mesh.getVertexDataForAttribute("position"),mesh.getVertexDataForAttribute("texture0"),data.subarray(12*i,12*i+12));
                if(!(d<.0001))throw Error('Sheet '+row.name+' '+start+' error '+d);
                max=Math.max(max,d);
            }
        }
        // Preserve the exact Float32 values of all four corners per quad. One
        // line per pose keeps the log count below the Simulator capture cap.
        print('[PolySpecs] Quad '+start+' '+Array.from(new Uint32Array(data.buffer)).join(','));
        if(++completed===48){
            print('[PolySpecs] Sheet maximum error '+max.toFixed(7));
            print('[PolySpecs] Six billboard settings, 288 bakes and 3456 coordinates PASS');
            return;
        }
    };
})();
