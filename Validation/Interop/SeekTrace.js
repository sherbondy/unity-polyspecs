// The header provides only the scene number and Unity's clock. No expected
// positions, colors, target identities or nearest-neighbor results are inputs.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const end=180,step=polySeek.stage,record=[1,2,3,30,60,90,120,150,180];
    const bytes=(end*(3+(step>1?20*3:0))+record.length*56*3*(step>1?2:1))*4;
    const view=new DataView(new ArrayBuffer(bytes));
    let frame=0,last,at=0,red,blue,driver;
    function word(n){
        if(!Number.isFinite(n))throw Error('Non-finite sample at '+at);
        view.setFloat32(at,n,true);at+=4;
    }
    function point(p){word(p.x);word(p.y);word(p.z)}
    function group(s,name){
        return s.nodes.filter(n=>n.on&&!n.prefab&&n.scripts.some(p=>p.$type.endsWith('.'+name)));
    }
    function measure(s,entries,elapsed){
        if(s.exceptionCount)throw Error('Jobs101 exception on frame '+frame);
        if(frame===1){
            red=group(s,'Seeker');blue=group(s,'Target');
            if(red.length!==20||blue.length!==36)throw Error('Unexpected spawn '+red.length+'/'+blue.length);
            if(step>1)driver=s.find('Spawner').scripts.find(x=>x.$type.endsWith('.FindNearest'));
        }
        function array(data,n){
            if(!data||s.buffers.count(data)!==n)throw Error('Wrong query size on frame '+frame);
            for(let i=0;i<n;i++)point(s.buffers.get(data,i));
        }
        word(frame);word(elapsed);word(s.time.deltaTime);
        if(record.includes(frame)){
            for(const actor of red.concat(blue)){
                if(!actor.on||actor.prefab||!actor.parts.length)throw Error('Missing actor '+actor.name);
                if(entries&&!entries[actor.id]?.visuals.some(x=>x.visual.enabled))throw Error('Missing visual '+actor.name);
                point(actor.p);
            }
            if(step>1){
                array(driver.SeekerPositions,20);
                array(driver.TargetPositions,36);
            }
        }
        if(step>1)array(driver.NearestTargetPositions,20);
    }
    return function(s,send,entries){
        const next={frameDelta:frame===0?polySeek.first:polySeek.delta};
        if(frame>end)return next;
        const now=Number(getRealTimeNanos());
        if(frame)measure(s,entries,Math.round((now-last)/1000));
        last=now;
        if(++frame>end){
            if(at!==bytes)throw Error('Incomplete Jobs101 capture');
            const data=new Uint8Array(view.buffer);
            for(let i=0;i<data.length;i+=384)
                print('[PolySpecs] Seek data '+i+' '+Base64.encode(data.slice(i,i+384)));
            s.apiUsage.emit(v=>print('[PolySpecs] '+v));
            print('[PolySpecs] Seek '+step+' | 180 updates, 56 actors captured');
        }
        return next;
    };
})();
