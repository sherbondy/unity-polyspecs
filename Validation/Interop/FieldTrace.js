function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const root=s.find("Seed field"),children=s.childNodes(root);
        if(children.length!==64)throw Error("Guide cube count "+children.length);
        let i=fieldReference.values.length-64*8;
        const check=value=>{
            if(!(Math.abs(fieldReference.values[i]-value)<.00001))throw Error("Guide value "+i);
            i++;
        };
        for(const n of children){
            if(!n.visible||!n.components.MeshRenderer)throw Error("Missing guide cube");
            check(n.p.x);check(n.p.y);check(n.p.z);
            const sign=n.q.w<0?-1:1;
            check(n.q.x*sign);check(n.q.y*sign);check(n.q.z*sign);check(n.q.w*sign);
            check(n.s.x);
        }
        done=true;
        print("[PolySpecs] SeededField guide | 64 poses and scales PASS");
    };
})();
