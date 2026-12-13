function polyExtension(){}
polyExtension.beforeTick=(function(){
    let at=0;
    return s=>{
        if(++at!==32)return;
        const check=(ok,msg)=>{if(!ok)throw Error("FAIL stencil "+msg)};
        for(let i=0;i<2;i++){
            const mask=s.find("Mask "+i),n=s.find("Color "+i);
            const pass=o=>o.getComponent("Component.RenderMeshVisual").mainMaterial.mainPass;
            const writer=pass(global.PolySpecs.object(mask.id));
            const reader=pass(global.PolySpecs.object(n.id).getChild(0));
            check(mask.stencilWrite===(1<<i)&&n.stencilRead===mask.stencilWrite,"scope");
            check(!writer.colorMask.x&&!writer.depthWrite&&writer.stencilState.enabled,"color mask");
            check(writer.stencilState.writeMask===mask.stencilWrite,"writer bit");
            check(reader.stencilState.readMask===mask.stencilWrite&&reader.stencilState.enabled,"reader bit");
            check(reader.stencilState.stencilCompareFunction===(i?StencilFunction.Equal:StencilFunction.NotEqual),"comparison");
        }
        print("[PolySpecs] Sorting groups and inside/outside sprite masks PASS");
    };
})();
