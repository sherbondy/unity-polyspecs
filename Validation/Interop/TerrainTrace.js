function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done)return;
        const p=s.find("Earth").scripts[0];
        if(!p.complete)return;
        for(const key of ["staged","rebuilt","cleared","deferred","resumed","complete"])
            if(p[key]!==4)throw Error("FAIL terrain "+key+" "+p[key]);
        // Packed Unity OverlapPoint reference, one bit per query.
        const expected=[
            0,0,12,28,8188,8188,8188,8156,8140,8140,8128,8128,8128,8128,
            0,0,24,60,3964,8188,8188,8156,65052,130056,130048,63488,0,0,
            112,248,504,240,496,1008,2032,1016,126,124,56,0,0,0,
            112,504,248,240,496,2032,2032,444,254,124,24,0,0,0];
        for(let i=0;i<expected.length;i++)if(p.rows[i]!==expected[i])throw Error("FAIL terrain row "+i+" "+p.rows[i]);
        done=true;
        print("[PolySpecs] Tile terrain 1120 queries PASS");
    };
})();
