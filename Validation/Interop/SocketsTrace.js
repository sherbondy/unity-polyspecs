function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,total=0,peak=0,done=false;
    return function(s){
        if(done||tick++%10!==0)return;
        const data=s.find('Readout').scripts[0];
        const row=Math.floor((tick-1)/10);
        if(row>0){
            const original=socketsReference[row-1].values;
            if((data.applied??0)!==row-1||data.values.length!==original.length)throw Error('Missing socket values');
            for(let i=0;i<original.length;i++){
                const e=Math.abs(original[i]-data.values[i]);
                if(!(e<.00015))throw Error('Socket row '+(row-1)+' item '+i+' got '+data.values[i]+' expected '+original[i]);
                peak=Math.max(peak,e);total++;
            }
        }
        if(row===socketsReference.length){
            done=true;
            print('[PolySpecs] Sockets | '+row+' steps, '+total+' comparisons, peak '+peak+' PASS');
            return;
        }
        data.command=row;
    };
})();
