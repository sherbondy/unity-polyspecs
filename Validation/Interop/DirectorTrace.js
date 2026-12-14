function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Show').scripts[0];
        if(done||d.phase!==36)return;
        let count=0;
        for(const key of ['observed','values']){
            const values=directorReference[key];
            if(values.length!==d[key].length)throw Error('Missing director '+key);
            for(let i=0;i<values.length;i++,count++)
                if(!(Math.abs(values[i]-d[key][i])<.0001))throw Error('Director '+key+' '+i+' got '+d[key][i]+' expected '+values[i]);
        }
        done=true;
        print('[PolySpecs] Director | '+count+' timeline observations PASS');
    };
})();
