function polyExtension(){}
polyExtension.beforeTick=(function(){
    let i=0,probed=0;
    return function(s,send,entries,comfort,output){
        const t=s.find('Press').scripts[0];
        if(probed<6&&t.frame===[15,30,60,75,90,120][probed]){
            if(!output)throw Error('Sprite Press camera target unavailable');
            const capture=ProceduralTextureProvider.createFromTexture(output);
            const w=capture.getWidth(),h=capture.getHeight(),buf=new Uint8Array(4),pixels=[];
            for(const xy of [[-1.4,0],[-1.01,-0.29],[-0.92,0.19],[-0.35,-0.28],[-0.32,0.16],[-1.04,0.46],[-1.04,0.59],[-1.04,0.77],[-0.97,0.92],[-0.55,0.57],[-0.22,0.43],[-0.21,0.33],[-0.05,0.26],[0.27,0.26],[0.97,0.23],[0.32,-0.35],[0.92,-0.36],[0.54,0.065],[0.73,0.085],[0.84,0.29],[0.5,0.55],[1.29,-0.37]]){
                capture.control.getPixels(Math.floor((.5+xy[0]*.3)*w),Math.floor((.5+xy[1]*.4)*h),1,1,buf);
                pixels.push(buf[0],buf[1],buf[2]);
            }
            print('[PolySpecs] Sprite Press sample '+JSON.stringify({frame:t.frame,width:w,height:h,weight:s.find('Left').morph?.weights[0],pixels}));
            probed++;
        }
        if(++i!==387)return;
        if(probed!==6)throw Error('Missing rendered phases');
        if(!t.complete||t.failure||t.frame!==360)
            throw Error('Sprite Press stage '+t.stage+', checks '+t.checks+', '+t.failure);
        const l=s.find('Left'),r=s.find('Right');
        if(!l.morph||r.morph||l.sprite!==t.stamp||r.sprite!==t.copy||r.parts[0].mesh===l.parts[0].mesh)
            throw Error('Sprite renderer assignment');
        const pixels=s.adapter.readTexture(t.atlas);
        if(!pixels||pixels.length!==t.atlas.width*t.atlas.height*4)
            throw Error('Atlas readback length');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Sprite Press data '+JSON.stringify({checks:t.checks,changes:t.changes,measurements:t.measurements.slice(0,t.used)}));
        print('[PolySpecs] Sprite Press | atlas, sprite change, override and blend PASS');
    };
})();
