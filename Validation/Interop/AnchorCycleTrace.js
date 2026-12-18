// Observe the C# experiment. The Lens supplies all poses and operations.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let last=-1,done=false;
    return s=>{
        if(done)return;
        const f=s.time.frameCount;
        const test=s.nodes.find(n=>n.name==='XR Origin').scripts.find(c=>c.$type==='AnchorCycle');
        const completed=test.finished&&f>=120;
        if(completed||!test.finished&&(test.stage!==last||f%60===0)){
            const keys=['stage','error','created','removed','addedState','restoredState','nativeFrames','restoredFrames',
                'mode','isolated','deltas','batches','callbacks','addedWait','restoredWait','enumeration','cleanup','largestPositionError','largestAngleError','finished'];
            const r={frame:f,faults:s.exceptionCount};
            for(const k of keys)r[k]=test[k];
            if(!test.nativeFrames&&!test.restoredFrames)r.largestPositionError=r.largestAngleError=null;
            const h=test.target?.handle;
            const states=AnchorModule.AnchorTrackingState;
            r.enums=[states.Initializing,states.Ready,states.Tracking,states.Lost,states.Error];
            const check=(key,fn)=>{try{r[key]=fn()}catch(e){r[key]=String(e).slice(0,92)}};
            if(h){
                check("state",()=>h.tracker.state);
                check("node",()=>[h.node.enabled,h.tracker.enabled,!!h.tracker.anchor]);
                check("nonzero",()=>h.node.getTransform().getWorldPosition().length>0);
                check("read",()=>s.adapter.environment.anchors.read(h).state);
            }
            if(completed)r.intervals=s.host.flushIntervals();
            print('[PolySpecs] Surfaces report '+JSON.stringify(r));
            last=test.stage;
        }
        if(completed||f>=1050){
            done=true;
            print('[PolySpecs] Surfaces concluded');
        }
    };
})();
