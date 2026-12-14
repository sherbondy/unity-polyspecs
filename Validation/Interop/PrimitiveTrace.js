function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return s=>{
        if(done||!s.time.frameCount)return;
        const item=s.find('Catalogue').scripts[0];
        let count=0;
        for(const key of ['names','facts','sizes'])for(const [i,expected] of primitiveData[key].entries()){
            const got=item[key][i];
            if(key==='sizes'?(!Number.isFinite(got)||Math.abs(expected-got)>.001):expected!==got)
                throw Error('Primitive '+key+' '+i+' got '+got+' expected '+expected);
            count++;
        }
        print('[PolySpecs] Six built-in primitive meshes, default colliders and '+count+' Unity values PASS');
        done=true;
    };
})();
