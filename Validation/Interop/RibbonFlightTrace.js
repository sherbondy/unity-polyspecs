function polyExtension(){}
polyExtension.beforeTick=(function(){
    let seen=0,complete=false;
    function mesh(m){
        const indices=m.parts[0].indices;
        let topology=0;
        for(const i of indices){
            if(i<0||i>=m.vertexCount)throw Error('Invalid ribbon triangle');
            topology=(Math.imul(topology,31)+i)|0;
        }
        // Sample every element, including vertices that are hidden by a turn.
        const sums=[];
        let weight=0;
        function measure(items,keys){
            let s=0,q=0;
            for(const item of items)for(const k of keys){
                const x=item[k];
                if(!Number.isFinite(x))throw Error('Invalid ribbon channel');
                s+=x*(++weight%29+1);q+=x*x;
            }
            sums.push(items.length,Math.round(s*10000),Math.round(q*10000));
        }
        measure(m.vertices,'xyz');measure(m.normals,'xyz');measure(m.tangents,'xyzw');
        measure(m.colors,'rgba');measure(m.uv,'xy');
        return [m.vertexCount,indices.length,topology,...sums];
    }
    function channels(demo){
        if(!demo.layout)throw Error('Particle stream configuration was lost');
        const a=[];
        for(const list of [demo.tiles,demo.phases,demo.vector,demo.tint,demo.centers,demo.widths]){
            let j=0,sum=0,square=0;
            for(const z of list)for(const k of 'xyzw'){
                const x=z[k];
                if(!Number.isFinite(x))throw Error('Invalid particle data');
                sum+=x*(++j%13+1);square+=x*x;
            }
            a.push(list.length,Math.round(sum*1000),Math.round(square*1000));
        }
        return a;
    }
    function drawn(s,name){
        const n=s.find(name);
        const part=s.particles.geometry(n).get('particle-trail-0');
        return part?part.indices.length:0;
    }
    return function(s){
        if(complete)return;
        const demo=s.find('Flight').scripts.find(x=>x.$type==='RibbonFlight');
        if(demo.captures>seen){
            if(demo.captures!==++seen||s.exceptionCount)throw Error('Incomplete trail sequence');
            print('[PolySpecs] Flight mesh '+JSON.stringify([demo.tick,demo.jetCount,demo.ribbonCount,demo.stored,
                demo.trailBuffer,!!demo.roundTrip,demo.streamCount,!!demo.restoredMaterial,
                mesh(demo.strip),mesh(demo.ribbon),mesh(demo.heads),drawn(s,'Comets'),drawn(s,'Pennants'),channels(demo)]));
        }
        if(s.time.frameCount>=160){
            complete=true;
            if(seen!==24||s.exceptionCount)throw Error('Trail sequence stopped early');
            s.host.flushIntervals();
            print('[PolySpecs] Flight finished');
        }
    };
})();
