function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==65)return;
        const t=s.find('Client').scripts[0];
        if(!t.complete||t.failure)throw Error('World text stopped at '+t.checks+' '+t.failure);
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] World text data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        for(const label of ['Authored','Dynamic']){
            const n=s.find(label),m=n.drawMesh?.mesh;
            if(!m||!m.vertexCount||!m.parts[0].indices.length||!n.parts[0].texture||n.worldText.fallback)
                throw Error('Missing text surface on '+label);
        }
        print('[PolySpecs] World text | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
