function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0;
    function check(ok,label){if(!ok)throw Error('Batch '+label)}
    return function(s,submit,entries,comfort,output){
        if(++tick!==5&&tick!==10&&tick!==17&&tick!==27&&tick!==47)return;
        const first=tick<20,last=tick===47,d=s.find('Probe').scripts[0];
        check(d.phase===(first?1:last?3:2),'phase '+d.phase);
        check(d.hits===(last?2:1),'registrations '+d.hits);
        check(s.nodes.length===3,'GameObjects '+s.nodes.length);
        check(s.commands.draws.length===(first?10:last?0:5),'draws '+s.commands.draws.length);
        if(output){
            const snapshot=ProceduralTextureProvider.createFromTexture(output);
            const width=snapshot.getWidth(),height=snapshot.getHeight(),pixels=new Uint8Array(width*height*4);
            snapshot.control.getPixels(0,0,width,height,pixels);
            const results=[];
            for(let row=0;row<2;row++)for(let i=-2;i<=2;i++){
                const y=row?.25:.75,x=.5+i/6;
                const off=(Math.floor(height*y)*width+Math.floor(width*x))*4;
                results.push(4*+(pixels[off]>150)+2*+(pixels[off+1]>150)+ +(pixels[off+2]>150));
            }
            const top=first?'42165':'00000',bottom=last?'00000':'63754';
            check(results.join('')===top+bottom,'screen '+results.join('')+' expected '+top+bottom);
        }
        if(last)print(output?'[PolySpecs] Batch | 50 pixels, ten draws, instances, property blocks and removal PASS':
            '[PolySpecs] Batch | ten draws and removal PASS');
    };
})();
