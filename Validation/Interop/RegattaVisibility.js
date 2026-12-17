// Local diagnostic. Compare the same frozen pose with the visibility
// optimization enabled, disabled and enabled again. Never used for the lap.
(function(){
    let samples=[],freeze=0,logical=0,tick,vis,full,skipped=0,baseline=0;
    const orig=polyExtension.beforeTick;
    const stops=[155,318,510,581,777];
    function frame(output){
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),pixels=new Uint8Array(w*h*4);
        t.control.getPixels(0,0,w,h,pixels);
        return pixels;
    }
    function difference(a,b){
        let dif=0,hi=0,s=0,count=0;
        for(let i=0;i<a.length;i+=4){
            const k=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
            hi=Math.max(hi,k);s+=k;
            if(k)dif++;
            if(k>4)count++;
        }
        return [dif,hi,count,s].join('/');
    }
    function log(message){print('[PolySpecs] Frozen | '+logical+' '+message)}
    polyExtension.beforeTick=function(s,send,entries,comfort,output){
        if(freeze){
            if(freeze===3||freeze===4||freeze===7||freeze===8||freeze===11){
                samples.push(frame(output));
            }
            if(freeze===4){
                s.visibility=null;
                for(const n of s.visible)n.culled=false;
            }
            if(freeze===8)s.visibility=vis;
            if(freeze===11){
                const [a,b,c,d,e]=samples;
                log(skipped+' culled of '+full+' | AA '+difference(a,b)+' AB '+difference(b,c)+' BB '+difference(c,d)+' BA '+difference(d,e)+' AA2 '+difference(a,e));
                samples.length=0;s.tick=tick;freeze=0;
                if(logical===stops[stops.length-1]){
                    log('comparison complete');
                    s.tick=function(){};
                    polyExtension.beforeTick=function(){};
                    return;
                }
                return orig(s,send,entries,comfort,output);
            }else{
                ++freeze;
                return {frameDelta:0};
            }
        }
        if(stops.includes(++logical)){
            tick=s.tick;
            vis=s.visibility;
            full=s.visible.size;
            skipped=[...s.visible].filter(n=>n.culled&&n.kind==='MeshRenderer').length;
            s.tick=()=>s.adapter.sync(s);
            freeze=1;
            return {frameDelta:0};
        }
        return orig(s,send,entries,comfort,output);
    }
})();
