// Contrast at a 15 cm ledge and on a flat wall in the same render target.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    const values=[];
    return function(s){
        frame++;
        if(frame!==14&&frame!==29&&frame!==44&&frame!==61)return;
        const lens=s.find("Contact"),step=s.find("Ledge");
        const surface=s.visual.texture(lens.projection.target);
        const image=s.adapter.readTexture(surface);
        if(!image||image.length!==192*128*4)throw Error("Missing color image");
        function mean(left,right){
            let total=0;
            for(let y=20;y<108;y++)for(let x=left;x<right;x++)total+=image[4*(192*y+x)+1];
            return total/((right-left)*88);
        }
        const lit=mean(140,180),edge=mean(97,101);
        values.push([lit,edge]);
        print("[PolySpecs] Occlusion "+frame+" "+lit.toFixed(2)+" "+edge.toFixed(2));
        if(frame===14)step.p.z=3.25;
        if(frame===29){lens.projection.ortho=false;step.p.z=3.1}
        if(frame===44)step.p.z=3.25;
        if(frame===61){
            for(let i=0;i<4;i++){
                const [wall,rim]=values[i];
                if(wall<30||rim<1||(i%2?Math.abs(wall-rim)>1.5:wall-rim<2))
                    throw Error("Depth edge assertion "+i+" "+values.join(" "));
            }
            print("[PolySpecs] Contact "+values.map(a=>(a[0]-a[1]).toFixed(2)).join(" ")+ " PASS");
        }
    };
})();
