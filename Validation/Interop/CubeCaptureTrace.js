function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,peak=0;
    function compare(label,bytes){
        if(!bytes||bytes.length!==64*64*4)throw Error('Missing cube output '+label);
        const sample=[];
        for(const [x,y] of [[32,32],[16,32],[48,32],[32,16],[32,48]]){
            const i=(y*64+x)*4;
            sample.push(bytes[i],bytes[i+1],bytes[i+2]);
        }
        for(let i=0;i<sample.length;i++)peak=Math.max(peak,Math.abs(sample[i]-cubeReference[label][i]));
        print('[PolySpecs] Cube face '+label+' | '+sample.join(',')+' | peak '+peak);
    }
    return function(s){
        if(![18,37,60].includes(++tick))return;
        const trial=s.find('Trigger').scripts[0];
        if(trial.stage!==(tick===18?1:tick===37?2:3))
            throw Error('Cube render state '+trial.stage+', checks '+trial.checks);
        if(tick===60){
            compare('copy',s.adapter.readTexture(trial.copied));
            if(peak>2||trial.checks!==9)throw Error('Cube render peak '+peak+', checks '+trial.checks);
            print('[PolySpecs] Cubemap capture | '+trial.checks+' checks | peak '+peak+' PASS');
        }else for(let i=0;i<6;i++)compare((tick===18?'base':'mask')+i,s.cubes.read(trial.faces,i));
    };
})();
