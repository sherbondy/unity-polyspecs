// Replay the Unity player's pointer presses into the exported menu and gun.
// Record wall time separately. All gameplay stays inside the original scripts.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const pointerStart=[[320.5,236.5,0],[320.5,236.5,0],[320.5,236.5,0],[320.5,236.5,1],[320.5,236.5,1],[320.5,236.5,0],[320.500031,236.5,0],[0,480,0]];
    const impulseScripts=s=>{
     const script=t=>s.nodes.flatMap(n=>n.scripts||[]).find(x=>x.$type===t)
     return {menu:script("MainMenu"),gun:script("GunController"),game:script("GameManager"),waves:script("WaveSpawner"),bullets:script("BulletMovementSystem")}
    }
    function readImpulse(s,group){
     const {gun,game,waves,bullets}=group;
     const host=s.core2D,c=host.PhysicsWorld_GetCounters(host.PhysicsGlobal_GetDefaultWorld())
     const direction=gun.m_AimDirection
     return [+!!game.m_Started,game.m_Score||0,game.m_Health,+!!gun['<isFiring>k__BackingField'],
         Math.min((waves.m_Set||0)+1,waves.m_Waves.length),waves.m_Alive||0,s.buffers.count(bullets.m_States),
         c.m_BodyCount,c.m_ShapeCount,c.m_ContactCount,direction?.x??1,direction?.y??0]
    }
    function driveImpulse(s,group,next){
     if(next<9)return
     if(next<=16){
         const input=pointerStart[next-9]
         if(next===12){
             const a=group.menu.m_StartButton,b=a.bounds
             const x=input[0]*a.panel.width/640,y=(1-input[1]/480)*a.panel.height
             if(!(b.width>0&&b.height>0&&x>=b.x&&x<=b.x+b.width&&y>=b.y&&y<=b.y+b.height))
                 throw Error('Start button outside recorded click')
         }
         s.pointer(input[0]/640,input[1]/480,!!input[2])
     }else{
         const j=(next-17)/21
         s.pointer(.5+.25*Math.sin(j),.5+.4*Math.cos(j),next>17&&next<378)
     }
    }
    const step={frameDelta:1/60},values=[],intervals=[];
    let frame=0,group,previous,peak=0,rendered=0,combined=0,uploads=0;
    return function(s,send,entries,comfort,output){
        if(frame>380||s.loadingScene||s.waitingForRender)return step;
        const now=Number(getRealTimeNanos());
        if(previous!=null)intervals.push(Math.round((now-previous)/1000));
        previous=now;
        if(!frame){
            s.call('Random','InitState',null,[4859]);
            group=impulseScripts(s);
        }
        if(frame>=10){
            values.push(...readImpulse(s,group));
            const draws=s.commands.draws;
            if(s.commands.spriteStats){
                combined+=s.commands.spriteStats.combined;
                uploads+=s.commands.spriteStats.submissions;
            }
            if(draws.length){
                peak=Math.max(peak,draws.length);
                rendered+=draws.length;
            }
        }
        if(++frame<=380){
            driveImpulse(s,group,frame);
        }else{
            const raw=new Uint8Array(values.length*4),view=new DataView(raw.buffer);
            for(let i=0;i<values.length;i++)view.setFloat32(i*4,values[i],true);
            if(output)polyGameFrame(output,96);
            s.apiUsage.emit(value=>print('[PolySpecs] '+value));
            for(let i=0;i<intervals.length;i+=70)
                print('[PolySpecs] Shooter intervals '+i+' '+JSON.stringify(intervals.slice(i,i+70)));
            for(let i=0;i<raw.length;i+=384)
                print('[PolySpecs] Shooter data '+i+' '+Base64.encode(raw.slice(i,i+384)));
            const layers=['Far','Mid','Near','Hero'].map(name=>{
                const fx=s.find(name).fx;
                return [fx.items.length,fx.submitted?.surfaces||0];
            });
            print('[PolySpecs] Shooter instances '+combined+' '+uploads+' '+JSON.stringify(layers));
            print('[PolySpecs] Shooter commands '+peak+' '+rendered);
            print('[PolySpecs] Shooter | '+values.length/12+' frames sampled PASS');
        }
        return step;
    };
})();
