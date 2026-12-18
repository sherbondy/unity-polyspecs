// Sample the Simulator output on the same rays used by the Unity camera.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let stage=0;
    return function(s,send,entries,comfort,output){
        const probe=s.find('Kiln').scripts[0];
        const frame=[36,85,130][stage];
        if(!frame||probe.frame<frame)return;
        if(!output)throw Error('Enamel camera has no color target');
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),buf=new Uint8Array(4),pixels=[];
        function sample(x,y){
            t.control.getPixels(Math.floor((x+2)*w/4),Math.floor((y+1.5)*h/3),1,1,buf);
            pixels.push([buf[0],buf[1],buf[2]]);
        }
        for(const center of [-1.26,0,1.26]){
            sample(center+.06,0);sample(center-.34,0);sample(center+.22,.5);sample(center+.22,-.5);
        }
        sample(-1.70,0);sample(-.51,0);
        print('[PolySpecs] Enamel sample '+JSON.stringify({frame,checks:probe.checks,pixels}));
        if(probe.checks!==[7,10,12][stage])throw Error('Unexpected Enamel state at '+frame+' checks '+probe.checks);
        if(++stage===3)print('[PolySpecs] Enamel | three phases, twelve material checks and 42 pixel samples recorded');
    };
})();
