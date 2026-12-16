// Observe the same public component values as the player recorder.
// Run after the previous frame's simulation, before advancing the new one.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    function output(raw){
        const bytes=new Uint8Array(raw.buffer);
        for(let i=0;i<bytes.length;i+=384)
            print('[PolySpecs] Fabric '+frame+' '+i+' '+Base64.encode(bytes.slice(i,i+384)));
    }
    return function(s){
        const clock={frameDelta:Math.fround(1/50)};
        if(frame===110||s.time.frameCount===0)return clock;
        const trial=s.find('Client').scripts[0];
        if(s.time.frameCount!==++frame||s.exceptionCount||trial.step!==frame)
            throw Error('FAIL cloth component clock '+s.time.frameCount);
        const vertices=s.call('Cloth','get_vertices',trial.cloth,[]);
        if(vertices.length!==143)throw Error('FAIL component vertex count '+vertices.length);
        const raw=new Float32Array(1+143*3+(frame===110?trial.count:0));
        raw[0]=s.call('Cloth','get_enabled',trial.cloth,[]);
        let i=1;
        for(const v of vertices){
            raw[i++]=v.x;raw[i++]=v.y;raw[i++]=v.z;
        }
        if(frame===110)for(let j=0;j<trial.count;j++)raw[i++]=trial.samples[j];
        output(raw);
        if(frame===110)
            print('[PolySpecs] Cloth components | '+trial.count+' values, 110 frames, 15730 vertices sampled');
        return clock;
    };
})();
