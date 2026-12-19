function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        const i=Math.floor(frame/3),m=i<16?i^(i>>1):0;
        s.actions.setGamepad({layout:"Gamepad",leftTrigger:m&1?m&4?1:.75:0,
            rightTrigger:m&2?m&8?.625:1:0,buttonSouth:!!(m&4),buttonEast:!!(m&8)});
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('CompositeBindings stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] CompositeBindings data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] CompositeBindings | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
