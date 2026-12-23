// Copy the previous post-update samples, then stop the clock before printing.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const step={frameDelta:1/30},intervals=[];
    let frame=0,previous,done=false;
    return function(s){
        if(done)return step;
        const now=Number(getRealTimeNanos());
        if(previous!=null){
            intervals.push(Math.round((now-previous)/1000));
            const t=s.find('Observer').scripts[0];
            if(t.frame!==frame||s.exceptionCount)throw Error('Routes frame '+frame);
            if(frame===240){
                if(t.values.length!==t.size||!t.values.every(Number.isFinite))throw Error('Incomplete navigation samples');
                done=true;
                const bytes=new Uint8Array(t.size*4),view=new DataView(bytes.buffer);
                for(let i=0;i<t.size;i++)view.setFloat32(i*4,t.values[i],true);
                s.apiUsage.emit(value=>print('[PolySpecs] '+value));
                for(let i=0;i<intervals.length;i+=48)
                    print('[PolySpecs] Routes intervals '+i+' '+JSON.stringify(intervals.slice(i,i+48)));
                for(let i=0;i<bytes.length;i+=384)
                    print('[PolySpecs] Routes data '+i+' '+Base64.encode(bytes.slice(i,i+384)));
                print('[PolySpecs] Routes | '+t.label+' '+frame+' frames');
                return step;
            }
        }
        previous=now;
        ++frame;
        return step;
    };
})();
