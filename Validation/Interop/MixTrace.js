function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,seen=0,previous=-.18,peak=0;
    return function(s){
        if(done)return;
        const driver=s.find('Mix').scripts[0];
        if(!driver.cursor)return;
        const ref=mixReference[seen++];
        if(seen!==driver.cursor||driver.row.length!==ref.length)throw Error('Missing control sample');
        for(let j=0;j<ref.length;j++){
            const diff=Math.abs(driver.row[j]-ref[j]);
            if(!(diff<.0001))throw Error('Mixer '+seen+' value '+j+' got '+driver.row[j]+' expected '+ref[j]);
            peak=Math.max(diff,peak);
        }
        const pos=s.find('Glider').p.x;
        if(!(pos<=.1801&&pos>=previous-.0001))throw Error('Clip moved backward');
        previous=pos;
        if(seen===80){
            if(!(pos>-.11))throw Error('Starter clip failed to advance');
            print('[PolySpecs] Playables | seven scripts, '+(ref.length*seen)+' mixer values, clip advanced PASS');
            done=true;
        }
    };
})();
