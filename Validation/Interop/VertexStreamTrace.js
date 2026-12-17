function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,peak=0;
    return function(s){
        ++tick;
        if(tick!==24&&tick!==54&&tick!==84&&tick!==114)return;
        const scope=s.find('Scope'),trial=scope.scripts.find(x=>x.passes);
        if(!trial||trial.passes<tick-2||trial.checks!==cardPixels.marks[trial.phase])
            throw Error('Missing stream state on frame '+tick);
        const bytes=s.adapter.readTexture(s.visual.texture(scope.projection.target)),sample=[];
        if(!bytes||bytes.length!==16384)throw Error('No stream pixels');
        for(const x of [2,8,16,24,32,40,48,56,62]){
            const i=(64*32+x)*4;
            sample.push(bytes[i],bytes[i+1],bytes[i+2]);
        }
        for(let i=0;i<sample.length;i++)
            peak=Math.max(peak,Math.abs(sample[i]-cardPixels.samples[trial.phase][i]));
        print('[PolySpecs] Window '+tick+' '+trial.phase+' | '+sample.join(',')+' | peak '+peak);
        if(trial.phase<3)trial.phase++;
        if(tick===114){
            if(peak>2)throw Error('Vertex paint peak '+peak);
            print('[PolySpecs] Vertex streams | '+trial.passes+' frames | '+trial.checks+' value checks | peak '+peak+' PASS');
        }
    };
})();
