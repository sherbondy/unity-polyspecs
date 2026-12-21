function polyExtension(){}
polyExtension.beforeTick=(function(){
    const periods=[],say=x=>print('[PolySpecs] '+x);
    let frame=0,last=0;
    const bytes=(name,raw)=>{
        for(let i=0;i<raw.length;i+=384)
            say(name+' '+i+' '+Base64.encode(raw.slice(i,i+384)));
    };
    const data=new Uint8Array(8*180*12),view=new DataView(data.buffer);
    let layer,points,at=0;
    return function(s){
        if(frame>180)return {frameDelta:1/30};
        if(s.exceptionCount)throw Error('Managed exception at '+frame);
        const now=Number(getRealTimeNanos());
        if(frame)periods.push(Math.round((now-last)/1000));
        last=now;
        if(!frame){
            layer=s.nodes.find(n=>n.tilemap&&s.active(n)).tilemap;
            points=Array.from(layer.cells.values(),r=>r.p).sort((a,b)=>a.z-b.z||a.y-b.y||a.x-b.x);
            if(points.length!==8)throw Error('Tile count');
        }else for(const p of points){
            const call=k=>s.call(layer.$type,k,layer,[p]);
            const id=call('GetSprite')?.name;
            if(!/^WaterfallTiles_[0-9]+$/.test(id))throw Error('Missing sprite '+id);
            view.setInt32(at,call('GetAnimationFrame'),true);
            view.setFloat32(at+4,call('GetAnimationTime'),true);
            view.setInt32(at+8,Number(id.slice(id.lastIndexOf('_')+1)),true);at+=12;
        }
        if(frame===180){
            for(let i=0;i<periods.length;i+=48)say('Periods '+periods.slice(i,i+48).join(' '));
            s.apiUsage.emit(say);
            if(at!==data.length)throw Error('Incomplete trace');
            say('Locations '+points.map(p=>[p.x,p.y,p.z].join(',')).join(' '));
            bytes('Cascade data',data);
            say('Cascade | '+frame+' frames, '+points.length+' tiles PASS');
            frame++;
            return {frameDelta:1/30};
        }
        const dt=1/30;
        frame++;return {frameDelta:dt};
    };
})();
