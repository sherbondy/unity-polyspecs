// Exercise a native Lens VideoTextureProvider using generated color bars.
// Require a real native time change after seek, not just a changed C# field.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let phase=0,at=0;
    return (s,submit)=>{
        if(phase>3)return;
        const p=s.find('Monitor').scripts[0],v=p.player,t=s.time.time;
        const assert=(ok,msg)=>{if(!ok)throw Error("FAIL video "+phase+" "+msg+" "+p.frame+" "+v.control?.currentTime)};
        assert(t-at<6,'timeout');
        const action=name=>{s.signal(s.find(name).control,'onClick');phase++;at=t};
        if(!phase){
            if(p.ready!==1||p.frame<6)return;
            assert(p.bound&&p.shown>0&&p.count===90,"metadata");
            assert(s.video.outputs.get(p.$node.parts[0].texture)===v.id,'binding');
            if(v.control){
                const material=global.PolySpecs.object(p.$node.id).getComponent('Component.RenderMeshVisual').mainMaterial;
                assert(material.mainPass.baseTex.control.isSame(v.control),'native texture');
            }
            action('Seek');
        }else if(phase===1&&t-at>.38){
            assert(!v.isPlaying&&v.isPaused&&p.seeked===1&&p.frame===45&&p.clock==='00:01','seek');
            if(v.control)assert(Math.abs(v.control.currentTime-1.5)<.075,'native seek');
            action("Step");
        }else if(phase===2&&t-at>.25){
            assert(p.seeked===2&&p.frame===46,'step');
            if(v.control)assert(Math.abs(v.control.currentTime-46/30)<.075,'native step');
            action('Resume');
        }else if(phase===3&&s.time.frameCount>=64&&p.frame>=51){
            assert(v.isPlaying||p.frame===89,'resume');
            print('[PolySpecs] 90 frames, pause, seek, step and resume, silent video PASS');
            phase=4;
        }
    };
})();
