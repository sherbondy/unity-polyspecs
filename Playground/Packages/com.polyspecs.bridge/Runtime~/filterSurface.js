// A measured pass can run over an offscreen texture with no active camera.
// Decode, filter and write in the logical color space of the Unity targets.
// Never read the display, camera feed or viewer layers.
function polyFilterSurface(M,S,src,dst,grade,sequence,viewport,scaleBias,scissor,bilinear,mip=0){
    const fail=msg=>{throw S.exception('Full-screen pass: '+msg)};
    if(!src||!dst?.target||src===dst||src.$dead||dst.$dead)fail('Use a live source and a different game RenderTexture');
    const w=dst.width,h=dst.height,{width:sw,height:sh}=S.targets.extent(src);
    if(w>1024||h>1024||sw>1024||sh>1024||!sw||!sh||src.$volume||src.dimension===4||dst.dimension===4||
        src.volumeDepth>1||dst.volumeDepth>1)fail('Use single color surfaces up to 1024 pixels per side');
    const left=viewport?.x??0,bottom=viewport?.y??0,width=viewport?.width??w,height=viewport?.height??h;
    if(![width,height,left,bottom].every(Number.isInteger)||width<=0||height<=0||Math.min(left,bottom)<0||
        left+width>w||bottom+height>h)fail('Viewport must fit the destination');
    const sx=scaleBias?.x??1,sy=scaleBias?.y??1,bx=scaleBias?.z??0,by=scaleBias?.w??0;
    if(![sx,sy,bx,by].every(Number.isFinite))fail('Invalid sampling rectangle');
    // Test pixel centers in destination space. Use the original
    // viewport for UVs so clipping never stretches the source.
    const x0=scissor?Math.max(0,Math.ceil(scissor.x-left-.5)):0;
    const y0=scissor?Math.max(0,Math.ceil(scissor.y-bottom-.5)):0;
    const x1=scissor?Math.min(width,Math.ceil(scissor.x+scissor.width-left-.5)):width;
    const y1=scissor?Math.min(height,Math.ceil(scissor.y+scissor.height-bottom-.5)):height;
    if(x1<=x0||y1<=y0)return;
    const io=S.transfers.filter(src,dst,mip,bilinear===undefined?src.filter===0:!bilinear,x1-x0===w&&y1-y0===h);
    const pixel=new Float64Array(4),out=new Float64Array(4),tap=new Float64Array(4);
    // With pass -1 every pass reads the same input and writes the same
    // destination. The measured shaders overwrite (no blending).
    const filter=sequence?.[sequence.length-1];
    for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
        const x=(i+.5)/width*sx+bx,y=(j+.5)/height*sy+by;
        const target=(j+bottom)*w+left+i;
        if(filter){
            out.fill(0);
            // The impulse image records output locations, so source
            // offsets run in reverse raster order. Accumulate samples in
            // raster order with the precision of an HLSL float4.
            for(let n=filter.taps.length-1;n>=0;n--){
                const [u,v,weight]=filter.taps[n];
                io.read(x+u*filter.step/io.width,y+v*filter.step/io.height,tap);
                for(let c=0;c<4;c++)out[c]=Math.fround(out[c]+Math.fround(tap[c]*weight));
            }
            if(filter.multiplier)for(let c=0;c<3;c++)out[c]*=filter.multiplier[c];
            if(filter.alpha)out[3]=out[3]*filter.alpha[0]+filter.alpha[1];
        }else{
            io.read(x,y,pixel);
            if(!grade)out.set(pixel);
            else{
                for(let c=0;c<4;c++){
                    let v=grade[5*c+4];
                    for(let p=0;p<4;p++)v+=pixel[p]*grade[5*c+p];
                    out[c]=v;
                }
                if(grade.length>=60){
                    let k=20;
                    for(let a=0;a<4;a++)for(let b=a;b<4;b++){
                        const v=Math.fround(pixel[a]*pixel[b]);
                        for(let c=0;c<4;c++)out[c]+=grade[k++]*v;
                    }
                }
                if(grade.length===92){
                    let k=60;
                    for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++)if(u||v){
                        io.read(x+u/io.width,y+v/io.height,tap);
                        for(let c=0;c<4;c++)out[c]+=grade[k++]*(tap[c]-pixel[c]);
                    }
                }
            }
        }
        io.write(target,out);
    }
    io.commit();
}
