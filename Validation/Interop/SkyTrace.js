function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    const observed=[],errors=[];
    return function(s,send,entries,comfort,output){
        if(++frame%10!==7||frame>97)return;
        const trial=s.find('Sky').scripts[0],phase=Math.floor(frame/10);
        if(trial.phase!==phase||!output)throw Error('Sky on frame '+frame);
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),row=new Uint8Array(4*w),values=[];
        for(let j=0;j<5;j++){
            t.control.getPixels(0,Math.floor((2*j+1)*h/10),w,1,row);
            for(let i=0;i<5;i++){
                const k=4*Math.floor((2*i+1)*w/10);
                values.push(row[k],row[k+1],row[k+2]);
            }
        }
        observed.push(values);
        const delta=values.map((v,i)=>Math.abs(v-skyReference[phase][i]));
        const peak=Math.max(...delta);
        errors.push(peak);
        print('[PolySpecs] Sky data '+phase+' '+JSON.stringify(values));
        if(frame===97){
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            print('[PolySpecs] Sky errors '+JSON.stringify(errors));
            print('[PolySpecs] Sky | 250 pixels, translation, projection and camera rotation '+(Math.max(...errors)<=9?'PASS':'FAIL'));
        }
    };
})();
