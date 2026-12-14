function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        const d=s.find('Override').scripts[0];
        if(done||d.phase!==12)return;
        const values=overrideReference;
        for(const k of ['checks','positions','state']){
            if(values[k].length!==d[k].length)throw Error('Missing override '+k);
            for(let i=0;i<values[k].length;i++)
                if(!(Math.abs(values[k][i]-d[k][i])<.00001))throw Error('Override '+k+' '+i+' got '+d[k][i]+' expected '+values[k][i]);
        }
        done=true;
        print('[PolySpecs] Animator | overrides, 24 positions and runtime component PASS');
    };
})();
