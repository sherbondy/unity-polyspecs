function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,timed=false;
    return function(s,send,entries,comfort,output){
        if(done||!output||s.time.frameCount<5)return;
        if(timed&&s.time.frameCount<60)return;
        const probe=s.find('Probe').scripts[0];
        if(probe.results.length!==sketchReference.length||probe.results.some((x,i)=>x!==sketchReference[i]))
            throw Error('Span reference mismatch');
        if(probe.selected<3||probe.drawn<3)throw Error('Gizmo hook missing');
        // Texture y increases from the bottom of this camera render target.
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),bytes=new Uint8Array(4*9*9);
        function at(x,y,channel,expect=true){
            t.control.getPixels(Math.floor(w*(.5+x*.25))-4,Math.floor(h*(.5+y*.5))-4,9,9,bytes);
            let peak=0;
            for(let i=channel;i<bytes.length;i+=4)peak=Math.max(peak,bytes[i]);
            if((peak>=160)!==expect)throw Error('Pixel '+x+','+y+' channel '+channel+' got '+peak+' expected '+expect);
        }
        if(s.time.realtimeSinceStartup<.96){
            at(.5,-.5,1);
            timed=true;return;
        }
        if(s.time.realtimeSinceStartup<1.25||s.time.frameCount<60)return;
        at(-1.2,0,0);at(1.2,0,2);at(-1.2,.6,1);at(1.5,0,0);at(1.5,0,2);
        at(-.6,0,2);at(0,0,0);at(0,0,2,false);at(0,.42,1);at(.5,-.5,1,false);
        if(!timed)throw Error('Timed segment never visible');
        done=true;print('[PolySpecs] Sketch | '+probe.results.length+' span values, selection, solids, duration and depth PASS');
    };
})();
