// Compare a 0.8 second C# simulation on Lens against Unity's 50 Hz run.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done)return;
        const p=s.find("Samples").scripts[0];
        if(p.frames!==40)return;
        const check=(ok,msg)=>{if(!ok)throw Error("FAIL particle "+msg)};
        check(p.count===5&&p.limit===1&&p.tint.r===255&&Math.abs(p.diameter-.12)<1e-5,"buffer");
        const expected=[.779742,.71299,.10953,1.128915,1.077307];
        for(let i=0;i<expected.length;i++)check(Math.abs(p.positions[i].x-expected[i])<.00002,"motion "+i);
        check(Math.abs(p.positions[3].y+.062631)<.00002,"velocity curve");
        done=true;
        print("[PolySpecs] Particle buffers, three drag modes and axis limits PASS");
    };
})();
