function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    function onSilhouette(near,rgb){
        if(!near)return false;
        // Require a mixture of actual samples from this one-texel cross.
        for(let i=0;i<near.length;i+=3)for(let j=i+3;j<near.length;j+=3){
            const a=near.slice(i,i+3),b=near.slice(j,j+3),d=b.map((v,k)=>v-a[k]);
            const len=d.reduce((s,v)=>s+v*v,0);
            if(len<.005)continue;
            const t=Math.max(0,Math.min(1,d.reduce((s,v,k)=>s+v*(rgb[k]-a[k]),0)/len));
            if(rgb.every((v,k)=>Math.abs(v-(a[k]+t*d[k]))<=.035))return true;
        }
        return false;
    }
    return function(s){
        const d=s.find('Probe').scripts[0];
        if(done||d.phase!==5)return;
        done=true;
        if(d.results.length!==756||d.results.length!==shiftReference.length)throw Error('Missing shifted pixels');
        const issues=[];
        let edges=0;
        for(let i=0;i<d.results.length;i+=3){
            const index=i/3,rgb=d.results.slice(i,i+3);
            if(rgb.every((v,k)=>Math.abs(v-shiftReference[i+k])<=.03))continue;
            if(onSilhouette(shiftEdges[index],rgb))edges++;
            else issues.push(index+'='+rgb.map(k=>Math.round(255*k)).join(','));
        }
        if(issues.length||edges>7)throw Error('Projection pixels '+issues.length+' edges '+edges+' first '+issues.slice(0,24).join('/'));
        print('[PolySpecs] Shift | 252 pixels, '+edges+' boundary blends, two physical gates, frustum and orthographic offset PASS');
    };
})();
