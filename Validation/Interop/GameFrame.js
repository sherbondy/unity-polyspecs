// Capture only the rendered game panel at the end of the measured replay.
// The public receipt keeps dimensions, counts and a digest.
function polyGameFrame(output,rows){
    const texture=ProceduralTextureProvider.createFromTexture(output);
    const w=texture.getWidth(),h=texture.getHeight(),columns=128;
    if(!(w>0&&h>0))throw Error('Game view is empty');
    const scan=new Uint8Array(w*4),pixels=new Uint8Array(rows*columns*4);
    let at=0;
    for(let y=0;y<rows;y++){
        texture.control.getPixels(0,Math.floor((y+.5)*h/rows),w,1,scan);
        for(let x=0;x<columns;x++){
            const offset=4*Math.floor((x+.5)*w/columns);
            for(let i=0;i<4;i++)pixels[at++]=scan[offset+i];
        }
    }
    print('[PolySpecs] Surface probe '+w+' '+h);
    for(let i=0;i<pixels.length;i+=384)
        print('[PolySpecs] Surface data '+i+' '+Base64.encode(pixels.slice(i,i+384)));
}
