// The original manager creates, dispatches, reads and releases one
// structured buffer in Update. Observe it after all scripts have run.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const dt=1/60,step={frameDelta:dt},intervals=[];
    let agents,frame=0,previous,done=false;
    function record(s){
        const row=new Uint8Array(12+agents.length*64),view=new DataView(row.buffer);
        let at=0;
        function integer(x){if(!Number.isInteger(x))throw Error("Invalid count");view.setInt32(at,x,true);at+=4}
        function number(x){if(!Number.isFinite(x))throw Error("Non-finite flock result");view.setFloat32(at,x,true);at+=4}
        function vector(v){number(v.x);number(v.y);number(v.z)}
        integer(frame);number(s.time.deltaTime);integer(agents.length);
        for(const a of agents){
            vector(a.position);
            vector(a.forward);
            integer(a.numPerceivedFlockmates);
            vector(a.avgFlockHeading);
            vector(a.centreOfFlockmates);
            vector(a.avgAvoidanceHeading);
        }
        for(let i=0;i<row.length;i+=384)
            print('[PolySpecs] Flock data '+frame+' '+i+' '+Base64.encode(row.slice(i,i+384)));
    }
    return function(s){
        if(done)return step;
        const now=Number(getRealTimeNanos());
        if(previous==null){previous=now;return step}
        intervals.push(Math.round((now-previous)/1000));
        previous=now;
        if(!agents){
            agents=s.nodes.filter(n=>s.active(n)).flatMap(n=>n.scripts||[]).filter(x=>x.$type==='Boid');
            if(agents.length!==48)throw Error('Flock spawned '+agents.length);
        }
        ++frame;
        record(s);
        if(frame!==240)return step;
        if(s.exceptionCount)throw Error('Flock callbacks failed');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        for(let i=0;i<intervals.length;i+=48)
            print('[PolySpecs] Flock intervals '+i+' '+JSON.stringify(intervals.slice(i,i+48)));
        print('[PolySpecs] Flock | '+frame+' frames with '+agents.length+' agents');
        done=true;
        return step;
    };
})();
