function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=0,worst=0;
    return (s,send,entries)=>{
        const driver=s.find('Flight').scripts[0];
        const step=driver.step;
        if(!step||done===step)return;
        if(step!==done+1||driver.checks!==10||flightData.checks!==10)
            throw Error('Flight conditions '+driver.checks+' vs '+flightData.checks+' at '+step);
        const row=flightData.rows[done];
        const check=(a,b,k)=>{
            const d=Math.abs(a-b);
            if(!(d<.0001))throw Error('Flight '+done+' '+k+' '+a+' vs '+b);
            worst=Math.max(worst,d);
        };
        for(const key of ['point','velocity','animated','total']){
            let i=0;
            for(const axis of ['x','y','z'])check(driver[key][axis],row[key][i++],key+'.'+axis);
        }
        check(driver.remaining,row.remaining,'remaining');
        const n=driver.source.$node;
        const uv=[];
        if(entries){
            const batch=entries[n.id].batches.values().next().value;
            if(!batch.visual.enabled)throw Error('Flight renderer disabled');
            const values=batch.visual.mesh.getVertexDataForAttribute("texture0");
            for(const x of values)uv.push(x);
        }else{
            const mesh=s.particles.geometry(n).values().next().value;
            for(let j=0;j<mesh.vertices.length;j+=12)uv.push(mesh.vertices[j+6],mesh.vertices[j+7]);
        }
        if(uv.length!==8)throw Error('Flight missing texture quad');
        for(let a=0;a<2;a++){
            const xs=[uv[a],uv[2+a],uv[4+a],uv[6+a]];
            check(Math.min(...xs),row.uv[a],'start'+a);
            check(Math.max(...xs),row.uv[a+2],'end'+a);
        }
        if(++done===96){
            print('[PolySpecs] Flight peak absolute error '+worst.toFixed(7));
            print('[PolySpecs] Runtime emitter, 96 paths and 1632 motion and UV values PASS');
        }
    };
})();
