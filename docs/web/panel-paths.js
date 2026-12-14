export function panelPaths(){
    const cache=new WeakMap();
    const rgba=(r,g,b,a)=>'rgba('+Math.round(r*255)+','+Math.round(g*255)+','+Math.round(b*255)+','+a+')';
    const color=c=>rgba(c.r,c.g,c.b,c.a);
    // Both samples emit flat Painter2D triangles. Batch adjacent faces of
    // the same color in a single path so their shared edges stay seamless.
    function paths(picture){
        if(cache.has(picture))return cache.get(picture);
        const {indices,vertices:v,stride}=picture,batches=[];
        let last,path;
        for(let i=0;i<indices.length;i+=3){
            const a=indices[i]*stride,b=indices[i+1]*stride,c=indices[i+2]*stride;
            const paint=rgba(v[a+8],v[a+9],v[a+10],v[a+11]);
            if(last!==paint){
                last=paint;path=new Path2D();batches.push({path,paint});
            }
            path.moveTo(v[a],-v[a+1]);path.lineTo(v[b],-v[b+1]);path.lineTo(v[c],-v[c+1]);path.closePath();
        }
        cache.set(picture,batches);
        return batches;
    }
    return {color,paths};
}
