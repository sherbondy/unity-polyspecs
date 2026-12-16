function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('Texture stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Texture data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        if(t.left===t.right||!t.left.data||t.right.data||t.left.data.length!==64)throw Error('Texture storage');
        if(s.find('A').parts[0].texture!==t.left.id||s.find('B').parts[0].texture!==t.right.id)
            throw Error('Wrong material binding');
        const a=s.adapter.readTexture(t.left),b=s.adapter.readTexture(t.right);
        if(a?.length!==256||b?.length!==2048||a[(4*8+4)*4+3]!==122||b[8]!==2||b[9]!==54)
            throw Error('Procedural texture readback '+[a?.length,b?.length,a?.[147],b?.[8],b?.[9]].join('/'));
        print('[PolySpecs] Texture | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
