function polyExtension(){}
polyExtension.beforeTick=(function(){
    let seen=0,peak=0;
    return function(s){
        if(seen>=tracksReference.length)return;
        const d=s.find("Tracks").scripts[0];
        if(!d.cursor)return;
        const ref=tracksReference[seen++];
        if(seen!==d.cursor||ref.length!==d.row.length)throw Error("Missing track frame");
        for(let i=0;i<ref.length;i++){
            const diff=Math.abs(ref[i]-d.row[i]);
            if(!(diff<.0001))throw Error("Timeline frame "+seen+" value "+i+" got "+d.row[i]+" expected "+ref[i]);
            peak=Math.max(peak,diff);
        }
        if(seen===tracksReference.length)
            print("[PolySpecs] Custom Timeline | "+(seen*ref.length)+" values, peak "+peak+" PASS");
    };
})();
