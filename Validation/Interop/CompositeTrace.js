// Compare the C# state transitions to the recorded Unity reference.
function polyExtension(){}
polyExtension.beforeTick=s=>{
    if(s.time.frameCount!==10)return;
    const p=s.find("Composite test").scripts[0];
    if(p.samples!==14||p.sources!==2||!p.original||!p.manual||!p.deferred||!p.linked)
        throw Error("FAIL composite timing");
    if(p.paths.join(",")!=="2,2,2,1,0,1,1,1,1,2,1,0,2,1,0,0"||
        p.points.join(",")!=="8,8,8,8,0,8,4,8,4,12,8,0,8,14,0,0"||
        p.counts.join(",")!=="2,4,4,3,0,3,1,3,1,4,2,0,2,3,0,0")throw Error("FAIL composite topology");
    const hash=p.rows.reduce((a,b)=>Math.imul(16777619,a^b)>>>0,2166136261);
    if(hash!==3956374245)throw Error("FAIL composite occupancy");
    print("[PolySpecs] 14 states, 2002 point queries and tile composition PASS");
};
