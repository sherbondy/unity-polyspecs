// A measured pass can run over an offscreen texture with no active camera.
// Use the same coefficients as a camera resolve. Work on one RGBA8 color
// surface at a time. Never read the display, camera feed or viewer layers.
function polyFilterSurface(M,S,src,dst,grade,sequence,viewport,scaleBias,scissor){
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
    const linear=!!S.doc.targets?.linear;
    const readLinear=linear&&!!(src.sRGB??src.isDataSRGB);
    const writeLinear=linear&&dst.sRGB;
    const input=S.targets.data(src);
    if(input.length!==sw*sh*4)fail('Expected one RGBA8 mip level');
    // Test pixel centers in destination space. Use the original
    // viewport for UVs so clipping never stretches the source.
    const x0=scissor?Math.max(0,Math.ceil(scissor.x-left-.5)):0;
    const y0=scissor?Math.max(0,Math.ceil(scissor.y-bottom-.5)):0;
    const x1=scissor?Math.min(width,Math.ceil(scissor.x+scissor.width-left-.5)):width;
    const y1=scissor?Math.min(height,Math.ceil(scissor.y+scissor.height-bottom-.5)):height;
    if(x1<=x0||y1<=y0)return;
    const bytes=x1-x0===w&&y1-y0===h||!dst.created?new Uint8Array(w*h*4):S.targets.data(dst).slice();
    const decode=new Float32Array(256);
    for(let i=0;i<256;i++){
        const a=i/255;
        decode[i]=readLinear&&a>.04045?((a+.055)/1.055)**2.4:readLinear?a/12.92:a;
    }
    const decodeAt=(i,c)=>c===3?Math.fround(input[i+c]/255):decode[input[i+c]];
    const point=src.filter===0;
    function sample(x,y,c){
        x=Math.max(0,Math.min(sw-1,x));y=Math.max(0,Math.min(sh-1,y));
        if(point)return decodeAt((Math.floor(y+.5)*sw+Math.floor(x+.5))*4,c);
        const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=(j*sw+i)*4;
        if(!u&&!v)return decodeAt(k,c);
        const l=i+1<sw?k+4:k,z=j+1<sh?sw*4:0;
        return (decodeAt(k,c)*(1-u)+decodeAt(l,c)*u)*(1-v)+(decodeAt(k+z,c)*(1-u)+decodeAt(l+z,c)*u)*v;
    }
    const pixel=new Float64Array(4),out=new Float64Array(4);
    // With pass -1 every pass reads the same input and writes the same
    // destination. The measured shaders overwrite (no blending).
    const filter=sequence?.[sequence.length-1];
    for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
        const x=((i+.5)/width*sx+bx)*sw-.5,y=((j+.5)/height*sy+by)*sh-.5;
        const target=((j+bottom)*w+left+i)*4;
        if(filter){
            out.fill(0);
            // The impulse image records output locations, so source
            // offsets run in reverse raster order. Accumulate samples in
            // raster order with the precision of an HLSL float4.
            for(let n=filter.taps.length-1;n>=0;n--){
                const [u,v,weight]=filter.taps[n];
                const px=x+u*filter.step,py=y+v*filter.step;
                for(let c=0;c<4;c++)out[c]=Math.fround(out[c]+Math.fround(sample(px,py,c)*weight));
            }
            if(filter.multiplier)for(let c=0;c<3;c++)out[c]*=filter.multiplier[c];
            if(filter.alpha)out[3]=out[3]*filter.alpha[0]+filter.alpha[1];
        }else{
            for(let c=0;c<4;c++)pixel[c]=sample(x,y,c);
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
                    for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++)if(u||v)
                        for(let c=0;c<4;c++)out[c]+=grade[k++]*(sample(x+u,y+v,c)-pixel[c]);
                }
            }
        }
        for(let c=0;c<4;c++){
            // The pixel shader returns a float, then the render target
            // packs that value to UNorm. Keep the rounding boundary.
            let v=Math.max(0,Math.min(1,Math.fround(out[c])));
            if(writeLinear&&c!==3)v=v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055;
            bytes[target+c]=Math.round(v*255);
        }
    }
    S.targets.uploaded(dst,bytes);
}
