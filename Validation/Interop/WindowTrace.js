function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    const observed=[];
    return function(s,send,entries,comfort,output){
        if(++frame%10!==7||frame>77)return;
        const trial=s.find('Windows').scripts[0];
        const phase=Math.floor(frame/10);
        if(trial.phase!==phase||!output)throw Error('Windows on frame '+frame);
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),row=new Uint8Array(4*w);
        let code='';
        for(let j=0;j<4;j++){
            t.control.getPixels(0,Math.floor((2*j+1)*h/8),w,1,row);
            for(let i=0;i<8;i++){
                const k=4*Math.floor((2*i+1)*w/16);
                code+=row[k]>170?(row[k+1]>170?'Y':'R'):row[k+1]>170?'G':row[k+2]>170?'B':'?';
            }
        }
        if(code!==windowsReference[phase])throw Error('Windows '+phase+' saw '+code+' expected '+windowsReference[phase]);
        observed.push(code);
        if(frame===77){
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Windows data '+JSON.stringify(observed));
            print('[PolySpecs] Windows | 256 pixels, horizontal, vertical, quadrants, inset, depth and camera handoff PASS');
        }
    };
})();
