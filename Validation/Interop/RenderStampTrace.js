function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==30&&tick!==72)return;
        const scope=s.find('Scope'),trial=scope.scripts.find(x=>x.raster);
        if(!trial||trial.raster!==trial.unsafeDraw||trial.raster!==trial.extra||trial.raster<tick-2||
            s.visual.shaderValue('GetGlobalFloat','_ProofStamp')!==7.25)
            throw Error('Missing stamp pass on frame '+tick);
        if(tick===30)print('[PolySpecs] Shadow texture handles | Unity '+stampPixels.shadowInputs+' | Lens '+trial.shadowInputs);
        const targets={primary:s.visual.texture(scope.projection.target),
            copy:trial.tint,extra:s.visual.shaderValue('GetGlobalTexture','_ProofOutput'),side:trial.separate};
        let peak=0;
        for(const key of ['primary','extra','copy','side']){
            const rgba=s.adapter.readTexture(targets[key]),sample=[];
            if(!rgba||rgba.length!==64*64*4)throw Error('Missing '+key);
            for(const x of [2,8,16,24,32,40,48,56,62]){
                const i=(64*32+x)*4;
                sample.push(rgba[i],rgba[i+1],rgba[i+2]);
            }
            for(let i=0;i<sample.length;i++)
                peak=Math.max(peak,Math.abs(sample[i]-stampPixels[key==='copy'?'extra':key][i]));
            print('[PolySpecs] Ink '+tick+' '+key+' | '+sample.join(',')+' | peak '+peak);
        }
        if(peak>2)throw Error('Render stamp peak '+peak);
        if(tick===72)print('[PolySpecs] Render stamps | '+trial.raster+' frames | peak '+peak+' PASS');
    };
})();
