// Deliver the controller sample before gameplay. Only record after
// LateUpdate so the callback edges, physics and visible UI share a frame.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const step={frameDelta:1/60},intervals=[],batch=[];
    let frame=0,previous,done=false;
    function record(s){
        const t=s.find('Observer').scripts[0],p=t.position,v=t.stick,m=t.muzzle;
        if(t.observed!==frame)throw Error('Missing sample at frame '+frame+' saw '+t.observed);
        const row=[frame,t.state,t.navigations,t.presses,t.releases,t.enemies,t.shots,
            +!!t.onMesh,+!!t.menu,/^\d+$/.test(t.wave)?Number(t.wave):-1,t.health,
            p.x,p.y,p.z,v.x,v.y,m.x,m.y,m.z];
        if(!row.every(Number.isFinite))throw Error('Invalid Sentry state at frame '+frame);
        batch.push(row);
        if(batch.length===2){
            print('[PolySpecs] Sentry data '+JSON.stringify(batch));
            batch.length=0;
        }
    }
    return function(s,submit){
        if(done)return step;
        const now=Number(getRealTimeNanos());
        if(previous!=null){
            intervals.push(Math.round((now-previous)/1000));
            record(s);
        }
        previous=now;
        if(frame===360){
            if(s.exceptionCount)throw Error('Sentry callbacks failed');
            s.apiUsage.emit(v=>print('[PolySpecs] '+v));
            for(let i=0;i<intervals.length;i+=48)
                print('[PolySpecs] Sentry intervals '+i+' '+JSON.stringify(intervals.slice(i,i+48)));
            print('[PolySpecs] Sentry | '+frame+' controller samples');
            done=true;
            return step;
        }
        ++frame;
        const held=frame>=146&&frame<208||frame>=244&&frame<306;
        const aim=frame<146?[0,0]:frame<244?[.8,.6]:[-.6,.8];
        submit({slot:2,x:.5,y:.5,held,strength:held?1:0,ray:[.1,.1,0,0,0,1]});
        global.PolySpecs.setController(2,{primary2DAxisClick:frame===12,primary2DAxis:aim});
        return step;
    };
})();
