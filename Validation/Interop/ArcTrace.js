// Select the Workshop's Pinball entry in the Inspector at export.
// Drive the original UI Toolkit Flippers button through screen input.
// Keep game time independent of the wall-clock intervals below.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const step={frameDelta:1/60},samples=[],intervals=[];
    let seen=0,previous,done=false,started=false;
    const held=k=>(k>=20&&k<36)||(k>=83&&k<94)||(k>=151&&k<169)||
        (k>=196&&k<205)||(k>=238&&k<251)||(k>=284&&k<298);
    function flush(s){
        done=true;
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const data=new Uint8Array(samples.length*4),view=new DataView(data.buffer);
        for(let i=0;i<samples.length;i++)view.setFloat32(i*4,samples[i],true);
        print('[PolySpecs] Arc size '+samples.length);
        for(let i=0;i<data.length;i+=384)
            print('[PolySpecs] Arc data '+i+' '+Base64.encode(data.slice(i,i+384)));
        for(let i=0;i<intervals.length;i+=70)
            print('[PolySpecs] Arc intervals '+i+' '+JSON.stringify(intervals.slice(i,i+70)));
        print('[PolySpecs] Arc | '+seen+' frames sampled PASS');
    }
    return function(s,send,entries,comfort,output){
        if(done||s.loadingScene||s.waitingForRender)return step;
        const name=s.scenes.destination().entry.name;
        if(name!=='Pinball'){
            if(started)throw Error('Unexpected scene '+name);
            return step;
        }
        started=true;
        const now=Number(getRealTimeNanos());
        if(previous!=null)intervals.push(Math.round((now-previous)/1000));
        previous=now;
        const game=s.nodes.flatMap(n=>n.scripts||[]).find(x=>x.$type==='PinballContents');
        const button=game.m_FlipperButton;
        const ui=button['<button>k__BackingField'],b=ui.bounds;
        if(!(b.width>0&&b.height>0))throw Error('No button bounds');
        const pressed=!!button['<isPressed>k__BackingField'];
        if(pressed!==held(++seen))throw Error('Flippers at '+seen);
        const host=s.core2D,world=host.PhysicsGlobal_GetDefaultWorld();
        const bodies=host.PhysicsWorld_GetBodies(world,2).m_Buffer.values;
        samples.push(seen,+pressed,host.PhysicsWorld_GetCounters(world).m_ContactCount,bodies.length);
        for(const id of bodies){
            const p=host.PhysicsBody_GetPosition(id),d=host.PhysicsBody_GetRotation(id).direction;
            samples.push(p.x,p.y,d.x,d.y);
        }
        if(seen===320){
            if(output)polyGameFrame(output,72);
            flush(s);
        }
        else s.pointer((b.x+b.width/2)/ui.panel.width,1-(b.y+b.height/2)/ui.panel.height,held(seen+1));
        return step;
    };
})();
