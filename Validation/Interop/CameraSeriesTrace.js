// All 20 levels run in one player. The only captured inputs are the
// opening clocks and the frame numbers at which levels become available.
// Camera poses, viewports, selections and actor state never enter the Lens.
function polyExtension(){}
polyExtension.initialFrame=polySchedule.initial;
polyExtension.beforeTick=(function(){
    const interval={frameDelta:1/30};
    let started=false,i=0,stage,current,clock,done=false,viewsRead=0;
    function inspect(s,{n,info}){
        const brain=n.scripts.find(x=>x.$type==='Unity.Cinemachine.CinemachineBrain');
        const live=brain?.m_BlendManager?.m_CurrentLiveCameras?.CamB;
        const w=s.cameras.motion(n);
        return {name:n.name,channels:brain?.ChannelMask??0,active:live?.$node?.name??'',
            ortho:!!info.ortho,viewport:info.rect||[0,0,1,1],
            lens:info.ortho?info.size:info.fov,near:info.near,far:info.far,aspect:info.aspect,
            position:w.p,rotation:w.q};
    }
    function image(output){
        if(!output)return null;
        const t=ProceduralTextureProvider.createFromTexture(output),w=t.getWidth(),h=t.getHeight();
        let light=0,min=255,max=0,opaque=0;
        const row=new Uint8Array(w*4);
        for(let y=0;y<9;y++){
            t.control.getPixels(0,Math.floor((2*y+1)*h/18),w,1,row);
            for(let x=0;x<16;x++){
                const i=4*Math.floor((2*x+1)*w/32);
                const v=(row[i]+row[i+1]+row[i+2])/3;
                min=Math.min(min,v);max=Math.max(max,v);light+=v;
                if(row[i+3]>0)opaque++;
            }
        }
        return {width:w,height:h,min,max,light,opaque};
    }
    return function(s,send,entries,comfort,output){
        if(done)return interval;
        const scene=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
        const shots=polySchedule.frames;
        if(!started){
            if(s.doc.scenes.length!==21||shots.length!==20)throw Error('View catalog changed');
            stage=scene('GetActiveScene');
            if(stage.name!=='Stage'||s.time.frameCount!==shots[0])throw Error('View opening frame');
            clock=shots[0];started=true;
        }else{
            if(s.time.frameCount!==clock-1||s.exceptionCount)throw Error('View frame '+clock);
            if(i<shots.length){
                const frame=clock-shots[i];
                if(frame===1){
                    current=scene('GetSceneByName',s.doc.scenes[i+1].name);
                    if(!current.loaded||s.scenes.loaded.length!==2||!scene('SetActiveScene',current))
                        throw Error('View activation '+i);
                }
                if(frame===2||frame===30||frame===60){
                    const views=s.cameras.screenViews().filter(x=>x.base).map(x=>inspect(s,x));
                    const data={index:i,name:current.name,frame,tick:s.time.frameCount,
                        time:s.time.time,fixed:s.time.fixedTime,views,image:image(output)};
                    viewsRead+=views.length;
                    print('[PolySpecs] View data '+JSON.stringify(data));
                    if(frame===60){
                        if(!scene('SetActiveScene',stage)||!scene('UnloadSceneAsync',current))
                            throw Error('View unload '+i);
                        i++;
                    }
                }
            }else if(s.scenes.loaded.length===1){
                if(viewsRead!==69||scene('GetActiveScene')!==stage)throw Error('View count '+viewsRead);
                done=true;
                s.apiUsage?.emit(line=>print('[PolySpecs] '+line));
                print('[PolySpecs] Views | 20 levels, 69 camera samples PASS');
                return interval;
            }
        }
        if(i<shots.length&&clock===shots[i]){
            if(s.scenes.loaded.length!==1)throw Error('View residency '+i);
            s.call('Random','InitState',null,[0x505356]);
            scene('LoadScene',s.doc.scenes[i+1].index,1);
        }
        clock++;
        return interval;
    };
})();
