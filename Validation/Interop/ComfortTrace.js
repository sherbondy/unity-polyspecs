// Use the unscaled time deltas captured by ComfortChecks. Only this
// exported validation scene supplies a replay clock to the host.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let index=0,original=null,worst=0,drawn=0;
    const check=(ok,message)=>{if(!ok)throw Error('Vignette '+index+' '+message)};
    function compare(a,b,key){
        const delta=Math.abs(a-b);
        check(delta<.00002,key+' '+a+' vs '+b);
        worst=Math.max(delta,worst);
    }
    return (s,send,entries,mesh)=>{
        if(index>=comfortData.rows.length)return;
        if(!original){
            original=s.tick;
            s.tick=dt=>original(comfortData.rows[index]?.dt??dt);
            return;
        }
        const node=s.find('Comfort'),p=node.scripts[0],ref=comfortData.rows[index];
        check(p.frame===index+1,'Update step');
        check(p.checks===7&&comfortData.checks===7,'controller settings '+p.checks);
        compare(p.aperture,ref.size,'aperture');
        compare(p.feather,ref.feather,'feather');
        compare(p.vertical,ref.y,'offset');
        compare(node.p.y,ref.y,'carrier');
        compare(s.time.timeScale,ref.scale,'timeScale');
        check(!!p.locked===ref.locked,'lock');
        for(const key of ['inner','outer'])for(const k of ['r','g','b','a'])
            compare(p[key][k],ref[key][k],key+' '+k);
        const effect=s.comfort.effect();
        check(!!effect===(ref.size<1),'effect state');
        if(effect){
            drawn++;
            compare(effect.aperture,ref.size,'effect aperture');
            if(entries){
                check(!!mesh,'missing effect mesh');
                const colors=mesh.getVertexDataForAttribute('color');
                const points=mesh.getVertexDataForAttribute('position');
                check(points.length===448*3&&mesh.getIndexBuffer().length===2304,'ring topology');
                check(colors.length===448*4&&colors[3]===0&&colors[colors.length-1]>.1,'feather alpha');
                const radius=points[6*64*3]/1.003;
                check(radius>0&&Number.isFinite(radius),'projection');
                compare(points[0]/radius,ref.size,'mesh aperture');
            }
        }else if(entries)check(!mesh,'stale overlay');
        if(++index===comfortData.rows.length){
            s.tick=original;
            print('[PolySpecs] Comfort peak error '+worst.toFixed(7)+' visible '+drawn);
            print('[PolySpecs] XRI vignette, 72 frames with overlap, pause and reversal PASS');
        }
    };
})();
