// Each lane stores exactly one bit in the red channel of a linear texture.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.time<.1)return;
        const n=s.find("Hand mask"),obj=global.PolySpecs.object(n.id);
        const pass=o=>o.getComponent("Component.RenderMeshVisual").mainMaterial.mainPass;
        const depth=pass(obj),ink=pass(obj.getChild(0));
        const check=(ok,msg)=>{if(!ok)throw Error("FAIL hand mask "+msg)};
        check(!depth.colorMask.x&&!depth.colorMask.w&&depth.depthWrite,"occlusion");
        check(ink.colorMask.x&&ink.colorMask.w&&ink.edgeOptions.x===4&&ink.edgeOptions.y===1,"visible pass");
        check(ink.digit0.x===1&&ink.digit1.y===1&&ink.digit2.z===1&&ink.digit3.x===1&&ink.digit4.z===1,"finger tints");
        if(!ink.baseTex||ink.baseTex.getWidth()<2){
            check(s.time.time<5,"texture timeout");return;
        }
        check(ink.baseTex.getWidth()===100&&ink.baseTex.getHeight()===12,"dimensions");
        done=true;
        print("[PolySpecs] Depth, edge and five-digit hand mask PASS");
    };
})();
