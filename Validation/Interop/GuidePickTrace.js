function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s,submit,entries){
        if(++frame!==15)return;
        const p=s.find('Query').scripts.find(c=>c.$type==='GuidePickProbe');
        if(p.hits!==2)throw Error('ScreenPick expected a hit followed by a miss');
        const n=p.signal.$node,mesh=n.parts[0].picture;
        if(mesh.vertices.length!==36||mesh.indices.length!==3)throw Error('Signal triangle');
        if(entries){
            const view=entries[n.id].visuals[0];
            if(!view.visual.enabled||view.clip.builder.getIndicesCount()!==3)throw Error('Signal upload');
        }
        print('[PolySpecs] ScreenPick and Signal examples, triangle and two queries PASS');
    };
})();
