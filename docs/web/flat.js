// Shared canvas adapter for the unlit, flat-color sample meshes.
// Positions are pixel coordinates. The greatest depth wins.
export function raster(canvas){
    const {width:w,height:h}=canvas;
    const ctx=canvas.getContext('2d');
    const image=ctx.createImageData(w,h);
    const color=new Uint32Array(image.data.buffer),depth=new Float32Array(w*h);
    const pixel=c=>Math.round(c*255);
    const ink=c=>pixel(c.r)|(pixel(c.g)<<8)|(pixel(c.b)<<16)|(255<<24);
    function face(pts,i,j,k,paint){
        const ax=pts[i],ay=pts[i+1],az=pts[i+2];
        const bx=pts[j],by=pts[j+1],bz=pts[j+2],cx=pts[k],cy=pts[k+1],cz=pts[k+2];
        const u=by-cy,t=cx-bx,r=cy-ay,l=ax-cx;
        const area=u*(ax-cx)+t*(ay-cy);
        if(Math.abs(area)<.00001)return;
        const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),right=Math.min(w-1,Math.max(ax,bx,cx));
        const top=Math.max(0,Math.ceil(Math.min(ay,by,cy))),bottom=Math.min(h-1,Math.max(ay,by,cy));
        const dx=u/area,dy=r/area;
        for(let y=top;y<=bottom;y++){
            let a=(u*(left-cx)+t*(y-cy))/area,b=(r*(left-cx)+l*(y-cy))/area;
            for(let x=left,o=w*y+left;x<=right;x++,o++,a+=dx,b+=dy){
                if(a<-.00001||b<-.00001||a+b>1.00001)continue;
                const z=cz+a*(az-cz)+b*(bz-cz);
                if(z>depth[o]){depth[o]=z;color[o]=paint}
            }
        }
    }
    return {w,h,ctx,image,color,depth,ink,face};
}
