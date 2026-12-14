function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||s.time.frameCount<1)return;
        const entry=s.find('Workshop').scripts[0];
        if(entry.complete!==12||shapeWorkshop.length!==12)throw Error('Workshop did not retain all renderers');
        let count=0,indices=0,error=0;
        function compare(a,b,what){
            if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>0.0001)throw Error(what+' got '+a+' expected '+b);
            count++;error=Math.max(error,Math.abs(a-b));
        }
        function vectors(values,source,key){
            if(values.length*3!==source.length)throw Error(key+' length '+values.length+' expected '+source.length/3);
            let i=0;
            for(const value of values)for(const axis of ['x','y','z'])compare(value[axis],source[i++],key+' '+i);
        }
        for(let i=0;i<shapeWorkshop.length;i++){
            const item=s.find('Shape '+i),expected=shapeWorkshop[i];
            if(!item||item.scripts.length||!item.components.MeshRenderer||!item.components.MeshFilter)
                throw Error('Shape '+i+' retained the wrong components');
            const mesh=item.drawMesh.mesh;
            vectors(mesh.vertices,expected.vertices,'vertex '+i);
            vectors(mesh.normals,expected.normals,'normal '+i);
            vectors([mesh.bounds.center,mesh.bounds.size],expected.bounds,'bounds '+i);
            const actual=s.call('Mesh','get_triangles',mesh,[]);
            if(actual.length!==expected.indices.length)throw Error('Index count '+i);
            for(let j=0;j<actual.length;j++){
                if(actual[j]!==expected.indices[j])throw Error('Index '+i+' at '+j);
                indices++;
            }
        }
        done=true;
        print('[PolySpecs] PICO Workshop 12 scripts removed | '+indices+' indices | '+count+' scalars | max '+error+' PASS');
    };
})();
