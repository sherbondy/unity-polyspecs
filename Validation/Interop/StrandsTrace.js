// Record after the previous frame's LateUpdate. Capture positions and
// orientations in world space. Defer logging until the clock has stopped.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const step={frameDelta:1/60},intervals=[];
    let frame=0,previous,done=false,bytes,view,size=0;
    function index(i){view.setUint32(size,i,true);size+=4}
    function scalar(x){
        if(!Number.isFinite(x))throw Error('Non-finite animation pose');
        view.setFloat32(size,x,true);size+=4;
    }
    function record(t,s){
        if(frame===1){
            bytes=new Uint8Array(4+25*(4+28*t.joints.length));
            view=new DataView(bytes.buffer);
            index(t.joints.length);
        }
        index(frame);
        for(const bone of t.joints){
            const {p,q}=s.world(bone.$node);
            scalar(p.x);scalar(p.y);scalar(p.z);
            scalar(q.x);scalar(q.y);scalar(q.z);scalar(q.w);
        }
    }
    return function(s){
        if(done)return step;
        const now=Number(getRealTimeNanos());
        if(previous!=null){
            intervals.push(Math.round((now-previous)/1000));
            const t=s.find('Observer').scripts[0];
            if(t.failure||t.frame!==frame||s.exceptionCount)throw Error('Strands frame '+frame+' '+t.failure);
            if(frame===1||frame%8===0)record(t,s);
            if(frame===192){
                if(bytes.length!==size)throw Error('Incomplete pose buffer');
                done=true;
                s.apiUsage.emit(value=>print('[PolySpecs] '+value));
                for(let i=0;i<intervals.length;i+=48)
                    print('[PolySpecs] Strands intervals '+i+' '+JSON.stringify(intervals.slice(i,i+48)));
                for(let i=0;i<size;i+=384)
                    print('[PolySpecs] Strands data '+i+' '+Base64.encode(bytes.slice(i,i+384)));
                print('[PolySpecs] Strands | '+t.experiment+' '+frame+' frames');
                return step;
            }
        }
        previous=now;
        ++frame;
        return step;
    };
})();
