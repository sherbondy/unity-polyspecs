function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,phase=0,peak=0;
    return function(s){
        if(++frame!==14+22*phase||phase>=roomReference.rgb.length)return;
        const camera=s.find('Scope'),trial=s.find('Trigger').scripts[0];
        if(trial.step!==phase)throw Error('Unexpected room phase '+trial.step);
        const target=s.visual.texture(camera.projection.target);
        const rgba=s.adapter.readTexture(target);
        if(!rgba||rgba.length!==96*64*4)throw Error('Missing room output');
        const rgb=[];
        for(const [x,y] of roomReference.points){
            const i=(96*y+x)*4;
            rgb.push(rgba[i],rgba[i+1],rgba[i+2]);
        }
        const diff=Math.max(...rgb.map((x,i)=>Math.abs(x-roomReference.rgb[phase][i])));
        peak=Math.max(peak,diff);
        print('[PolySpecs] Grade '+phase+' | '+rgb.join(',')+' | peak '+diff);
        if(++phase===roomReference.rgb.length)print('[PolySpecs] Room sampled | peak '+peak);
    };
})();
