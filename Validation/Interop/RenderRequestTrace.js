function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    return function(s){
        if(++tick!==24)return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.checks!==28||trial.trace!=='[Aa][A*aBb]')
            throw Error('Render request step '+trial.checks+' '+trial.trace);
        let peak=0;
        for(const key of ['single','stack','mirror']){
            const rgba=s.adapter.readTexture(trial[key]),sample=[];
            if(!rgba||rgba.length!==64*64*4)throw Error('Missing '+key);
            for(const x of [5,16,25,39,48,58]){
                const i=(64*32+x)*4;
                sample.push(rgba[i],rgba[i+1],rgba[i+2]);
            }
            for(let i=0;i<sample.length;i++)
                peak=Math.max(peak,Math.abs(sample[i]-requestPixels[key][i]));
            print('[PolySpecs] Request '+key+' | '+sample.join(',')+' | peak '+peak);
        }
        if(peak>2)throw Error('Render request peak '+peak);
        print('[PolySpecs] Render requests | '+trial.checks+' checks | peak '+peak+' PASS');
    };
})();
