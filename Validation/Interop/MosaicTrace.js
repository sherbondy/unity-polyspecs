function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    function expect(value,key){if(!value)throw Error('Mosaic '+key)}
    return function(s,submit,entries,comfort,output){
        if(++tick!==12&&tick!==28&&tick!==44)return;
        const world=s.find('World'),hud=s.find('HUD'),w=tick===28?213:320;
        const cam=world.components.Camera,other=hud.components.Camera;
        const texture=c=>s.call('Camera','get_targetTexture',c,[]);
        const image=s.targets.finalImage;
        expect(image?.base===texture(cam)&&image?.overlay===texture(other),'material binding');
        expect(image.base.width===w&&image.overlay.width===w,'target width '+image.base.width);
        expect(image.base.filter===0&&image.overlay.filter===0,'point sampling');
        expect(Math.abs(world.projection.size-w/48)<1e-5,'camera zoom');
        expect(s.call('Shader','GetGlobalInt',null,['_UnevenResolution'])===w%2,'odd width');
        const fit=s.find('Fitter').components['UI.AspectRatioFitter'];
        expect(s.call('UI.AspectRatioFitter','get_aspectRatio',fit,[])===2,'layout ratio');
        expect(Math.abs(s.world(s.find('Snap')).p.x-Math.round(-2.013*24)/24)<1e-5,'pixel snap');
        if(output){
            const snapshot=ProceduralTextureProvider.createFromTexture(output);
            const width=snapshot.getWidth(),height=snapshot.getHeight(),pixels=new Uint8Array(width*height*4);
            snapshot.control.getPixels(0,0,width,height,pixels);
            const test=(u,v,expectation)=>{
                const start=(Math.floor(v*height)*width+Math.floor(u*width))*4;
                const a=[pixels[start],pixels[start+1],pixels[start+2]];
                expect(a.every((k,i)=>Math.abs(k-expectation[i])<=6),u+'/'+v+' '+a+' expected '+expectation);
            };
            const point=(x,y,r,g,b)=>test(.5+x*24/w,.5+y*48/w,[r,g,b]);
            point(0,0,255,0,0);
            point(-2,0,0,255,0);
            point(2,0,0,0,255);
            point(2.6,2,255,255,0);
        }
        if(tick===44)print(output?'[PolySpecs] Mosaic | six source components, resize, crop, point sampling and overlays PASS':
            '[PolySpecs] Mosaic | dimensions and property bindings PASS');
        else world.scripts[0].tilesPerScreen=tick===12?9:12;
    };
})();
