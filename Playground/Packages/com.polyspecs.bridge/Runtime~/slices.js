// Nine-sliced and tiled sprite geometry. Split only along repeating UV
// seams. Use the actual sprite pivot and atlas rectangle, in Unity units.
function polySlices(M,S){
    const {clamp,v2}=M;
    function axis(pixels,ppu,pivot,lo,hi,size,mode,adaptive,threshold){
        const source=pixels/ppu;
        const span=Math.max(0,size);
        const ratio=lo+hi>0?Math.min(1,span*ppu/(lo+hi)):1;
        const a=lo/ppu*ratio,b=hi/ppu*ratio,inner=Math.max(0,span-a-b);
        const step=(pixels-lo-hi)/ppu,start=-span*pivot/pixels;
        const continuous=mode===2&&!adaptive;
        const count=inner<=1e-7?0:mode!==2||step<=0?1:
            Math.max(1,Math.ceil(inner/step-(adaptive?clamp(threshold)*step/source:0)-1e-6));
        return {span,start,a,b,inner,step,count,continuous,u:lo/pixels,t:hi/pixels,ratio};
    }
    function bands(d,cap){
        const sections=[],end=d.start+d.span;
        const push=(from,to,u,v)=>{if(to>from+1e-8)sections.push([from,to,u,v])};
        const clip=d.continuous?d.ratio:1;
        push(d.start,d.start+d.a,0,d.u*clip);
        const count=Math.min(cap,d.count);
        const continuous=d.continuous&&count===d.count&&d.step>0;
        const step=continuous?d.step:d.inner/count;
        for(let i=0;i<count;i++){
            const x=d.start+d.a+i*step;
            const width=Math.min(step,d.inner-i*step);
            push(x,x+width,d.u,d.u+(1-d.u-d.t)*width/step);
        }
        push(end-d.b,end,1-d.t,1-d.t+d.t*clip);
        return sections;
    }
    // Bound both dimensions before allocating any arrays. Reserve room
    // for border cells, including for very long one-dimensional strips.
    function limits(x,y){
        const total=(x+2)*(y+2);
        if(total<=16383)return [x,y];
        const nx=clamp(Math.floor(Math.sqrt(16383*(x+2)/(y+2)))-2,1,5459);
        const ny=clamp(Math.floor(16383/(nx+2))-2,1,5459);
        return [nx,ny];
    }
    function geometry(d,uv){
        const [cx,cy]=limits(d.x.count,d.y.count);
        const columns=bands(d.x,cx),rows=bands(d.y,cy);
        const vertices=[],indices=[];
        const [sx,sy,tx,ty]=d.uv;
        const point=(x,y,u,v)=>{
            u=u*sx+tx;v=v*sy+ty;
            if(uv){u=u*uv[0]+uv[2];v=v*uv[1]+uv[3]}
            vertices.push(x,y,0,0,0,1,u,v);
        };
        for(const [left,right,u0,u1] of columns)for(const [bottom,top,v0,v1] of rows){
            const i=vertices.length/8;
            point(left,bottom,u0,v0);point(left,top,u0,v1);point(right,top,u1,v1);point(right,bottom,u1,v0);
            indices.push(i,i+1,i+2,i,i+2,i+3);
        }
        return {vertices,indices};
    }
    function build(n){
        const image=n.sprite,a=n.slice,part=n.parts?.[0];
        if(!part||!image)return;
        if(!a?.[0]||n.skin){
            part.slice=null;
            n.bounds={center:image.center,size:image.size};return;
        }
        const b=image.border||[0,0,0,0],r=image.rect;
        const x=axis(r[2],image.ppu,image.pivot[0],b[0],b[2],a[1],a[0],a[3],a[4]);
        const y=axis(r[3],image.ppu,image.pivot[1],b[1],b[3],a[2],a[0],a[3],a[4]);
        part.slice={x,y,uv:image.uv||[1,1,0,0]};
        n.bounds={center:[x.start+x.span*.5,y.start+y.span*.5,0],size:[x.span,y.span,image.size[2]]};
    }
    function change(n,values){
        if(n.slice&&values.every((v,i)=>n.slice[i]===v))return;
        n.slice=values.slice();
        build(n);
    }
    function call(n,name,value){
        const a=n.slice||(n.slice=[0,n.sprite?.size[0]??1,n.sprite?.size[1]??1,0,.5]);
        if(name==='get_size')return v2(a[1],a[2]);
        const index=name.endsWith('drawMode')?0:name.endsWith('tileMode')?3:4;
        if(name.startsWith('get_'))return a[index];
        const b=a.slice();
        if(name==='set_size'){b[1]=Math.max(0,value.x);b[2]=Math.max(0,value.y)}
        else b[index]=index===4?clamp(value):value;
        change(n,b);
    }
    return {build,geometry,call,change};
}
