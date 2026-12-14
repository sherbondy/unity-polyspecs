function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        if(done)return;
        const d=s.find("Machine").scripts[0];
        if(d.phase!==32)return;
        let count=0;
        for(const k of ["flags","values"]){
            const row=machineReference[k];
            if(row.length!==d[k].length)throw Error("Missing "+k);
            for(let i=0;i<row.length;i++){
                if(!(Math.abs(row[i]-d[k][i])<.00001))throw Error("Machine "+k+" "+i+" got "+d[k][i]+" expected "+row[i]);
                count++;
            }
        }
        done=true;
        print("[PolySpecs] AnimatorControllerPlayable | "+count+" state, blend and pose checks PASS");
    };
})();
