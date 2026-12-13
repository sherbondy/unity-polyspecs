// Exercise the same native mesh slot through five topology changes,
// including zero-area geometry and the transition back to a plain sprite.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let t=0;
    return s=>{
        if(++t%7||t>49)return;
        const n=s.find("Adjust"),p=n.scripts[0];
        const o=global.PolySpecs.object(n.id).getChild(0);
        const mesh=o.getComponent('Component.RenderMeshVisual').mesh;
        const assert=(ok,msg)=>{if(!ok)throw Error("FAIL sliced sprite "+p.phase+" "+msg)};
        assert(p.phase===t/7-1,"step");
        if(p.phase!==4)assert(!!mesh,"native mesh");
        if(p.phase===3)assert(n.parts[0].slice.x.count===2&&p.border===2,"threshold");
        if(p.phase===5)assert(p.border===1&&Math.abs(p.readback.x-2.37)<.001,"replacement");
        if(p.phase===6){
            assert(!n.parts[0].slice,"simple");
            print("[PolySpecs] Nine-slice, continuous and adaptive tiles PASS");
        }else s.signal(s.find("Next").control,"onClick");
    };
})();
