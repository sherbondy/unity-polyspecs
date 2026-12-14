function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<2)return;
        const root=s.find('Seed field'),probe=root.scripts[0],{values,words,labels}=seedReference;
        if(probe.used!==values.length||probe.marked!==words.length)throw Error('Seed counts '+probe.used+' '+probe.marked);
        let max=0;
        function check(i,x){
            const err=Math.abs(values[i]-x);
            if(!Number.isFinite(err)||err>1e-5)throw Error('Seed value '+i+' expected '+values[i]+' got '+x);
            max=Math.max(max,err);
        }
        for(let i=0;i<values.length;i++)check(i,probe.values[i]);
        for(let i=0;i<words.length;i++)if(probe.words[i]!==words[i])
            throw Error('Seed word '+i+' expected '+words[i]+' got '+probe.words[i]);
        for(let i=0;i<labels.length;i++)if(probe.labels[i]!==labels[i])
            throw Error('Seed text '+i+' expected '+labels[i]+' got '+probe.labels[i]);
        const items=s.childNodes(root);
        if(items.length!==64)throw Error('Seeded count '+items.length);
        let k=values.length-8*items.length;
        for(const node of items){
            if(!node.visible||!node.components.MeshRenderer)throw Error('Missing cube');
            check(k++,node.p.x);check(k++,node.p.y);check(k++,node.p.z);
            const sign=node.q.w<0?-1:1;
            for(const a of ['x','y','z','w'])check(k++,node.q[a]*sign);
            check(k++,node.s.x);
        }
        print('[PolySpecs] 64 seeded poses | '+values.length+' values | '+words.length+
            ' words | '+labels.length+' strings | max '+max.toPrecision(4)+' PASS');
        done=true;
    };
})();
