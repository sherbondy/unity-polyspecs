function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const root=s.find('Geometry'),probe=root.scripts[0],facts=numericReference.facts;
        if(probe.used!==facts.length)throw Error('Missing observations '+probe.used);
        const children=s.childNodes(root);
        if(children.length!==12)throw Error('Ring incomplete');
        let max=0;
        function check(i,v){
            const err=Math.abs(v-facts[i]);
            if(!Number.isFinite(err)||err>.00001)throw Error('Numeric '+i+' expected '+facts[i]+' got '+v);
            max=Math.max(err,max);
        }
        for(let i=0;i<facts.length;i++)check(i,probe.facts[i]);
        let i=facts.length-36;
        for(const node of children){
            check(i++,node.p.x);check(i++,node.p.y);check(i++,node.p.z);
            if(!node.visible||!node.components.MeshRenderer)throw Error('Hidden cube');
        }
        print('[PolySpecs] Vectors, swizzles, transforms and 12 rendered cubes | '+facts.length+' Unity values | max '+max.toPrecision(4)+' PASS');
        done=true;
    };
})();
