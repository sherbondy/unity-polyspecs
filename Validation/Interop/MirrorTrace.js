function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,max=0;
    return function(s){
        if(++frame%10!==8||frame>60)return;
        const i=Math.floor(frame/10);
        const trial=s.find('Trigger').scripts[0];
        const scope=s.find('Scope');
        if(!trial||trial.step!==i)throw Error('Mirror pose '+i);
        const dst=s.visual.texture(scope.projection.target);
        const bytes=s.adapter.readTexture(dst),sample=[];
        if(!bytes||bytes.length!==64*64*4)throw Error('Mirror readback');
        for(const x of [16,24,32,40,48]){
            const j=(64*32+x)*4;
            sample.push(bytes[j],bytes[j+1],bytes[j+2]);
        }
        for(let j=0;j<sample.length;j++)max=Math.max(max,Math.abs(sample[j]-mirrorReference[i][j]));
        print('[PolySpecs] Mirror '+i+' | '+sample.join(',')+' | peak '+max);
        if(i===5){
            if(max>4)throw Error('Mirror peak '+max);
            print('[PolySpecs] Mirror faces | six directions | peak '+max+' PASS');
        }
    };
})();
