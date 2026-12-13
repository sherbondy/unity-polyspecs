// Unity positions and widths are in canvas units. Read them back from
// native transforms after each C# mutation has reached the Lens host.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const x=[3.5,-33.5,-51.33334,-112.8,116.5,-109.30714];
    const width=[227,109,137.33333,118.4,107,107];
    const count=[14,16,15,16,16,14];
    let frame=0,phase=0;
    return s=>{
        if(++frame%8||phase>=x.length)return;
        const p=s.find("Board").scripts[0],n=s.find("North"),o=global.PolySpecs.object(n.id);
        const check=(ok,msg)=>{if(!ok)throw Error("FAIL auto layout "+phase+" "+msg)};
        check(p.phase===phase&&p.parents===1&&p.shown===count[phase],"hierarchy");
        const at=o.getTransform().getLocalPosition().x;
        const scale=o.getChild(0).getTransform().getLocalScale().x;
        check(Math.abs(at-x[phase])<.002,"x "+at);
        check(Math.abs(scale*n.raw.rect[2]-width[phase])<.002,"width "+scale);
        if(phase===2){
            const b=s.nodes.find(v=>v.name==="B"&&!v.prefab);
            check(Math.abs(b.rect[2]-68.33333)<.002,"prefab");
            check(global.PolySpecs.object(b.id).getChild(0).enabled,"prefab graphic");
        }
        if(++phase<x.length)s.signal(s.find("Advance").control,"onClick");
        else print("[PolySpecs] Prefab, grid, stretch and native uGUI reflow PASS");
    };
})();
