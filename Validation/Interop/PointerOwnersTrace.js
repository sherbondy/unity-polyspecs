function polyExtension(){}
polyExtension.beforeTick=(function(){
    const steps=[
        [1,'down',-220],[2,'down',220],[1,'move',-155],[2,'up',220],[1,'move',-284],[1,'up',-284],
        [3,'down',-220],[3,'move',220],[3,'up',220],
        [4,'down',220],[4,'move',0],[4,'up',0],[5,'down',220],[5,'up',220]
    ];
    let frame=0;
    return function(s){
        const k=frame++;
        if(k>=4&&k<4+steps.length*4&&k%4===0){
            const [id,phase,x]=steps[k/4-1],host=global.PolySpecs;
            const spot=host.gameToScreen(.5+x/1280,.5);
            if(!spot||!host.touch(id,spot.x,spot.y,phase))throw Error('Rejected contact '+k);
        }
        if(k!==65)return {frameDelta:.02};
        const t=s.find('Client').scripts[0];
        if(!t.checks||t.count!==17*t.checks)throw Error('Missing pointer records');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] PointerOwners data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] PointerOwners | '+t.checks+' checks, '+t.count+' measurements PASS');
    };
})();
