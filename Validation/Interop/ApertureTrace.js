function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,settle=0;
    return function(s,submit,entries,comfort,output){
        const d=s.find('Probe').scripts[0];
        if(done||d.phase!==4||++settle<4)return;
        if(d.results.length!==apertureReference.length||d.results.length!==525)throw Error('Missing render target samples');
        let peak=0,wrong=0,first='';
        for(let i=0;i<d.results.length;i++){
            const e=Math.abs(apertureReference[i]-d.results[i]);
            if(!(e<=.025)){
                if(!wrong)first=' first '+i+' got '+d.results[i]+' expected '+apertureReference[i];
                wrong++;
            }
            peak=Math.max(peak,e);
        }
        if(output){
            const tex=ProceduralTextureProvider.createFromTexture(output);
            const w=tex.getWidth(),h=tex.getHeight(),pixels=new Uint8Array(w*h*4);
            tex.control.getPixels(0,0,w,h,pixels);
            let pos=0,diffs=0,channel='',peak=0;
            for(let k=0;k<2;k++)for(let j=-2;j<=2;j++)for(let i=-3;i<=3;i++){
                const x=Math.floor((.5+((k?2.1:-2.1)+i*.5)/8.8)*w),y=Math.floor((.5+j*.5/4.4)*h);
                for(let c=0;c<3;c++){
                    const actual=pixels[(x+y*w)*4+c]/255,expected=panelReference[pos++];
                    peak=Math.max(peak,Math.abs(actual-expected));
                    if(!(Math.abs(actual-expected)<=.025)){
                        if(!diffs)channel=[k,i,j,c,actual,expected].join('/');
                        diffs++;
                    }
                }
            }
            if(diffs)throw Error('Monitor '+diffs+' channels '+channel);
            print('[PolySpecs] Display | 70 monitor pixels, peak '+peak+' PASS');
        }
        done=true;
        if(wrong)throw Error('Aperture channels '+wrong+first);
        print('[PolySpecs] Aperture | 175 pixel samples, two targets, depth, layers and perspective | peak '+peak+' PASS');
    };
})();
