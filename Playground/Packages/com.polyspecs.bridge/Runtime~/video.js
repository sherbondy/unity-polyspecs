// One local silent decoder per exported player. Native time drives UI
// while playing. The deterministic portable clock covers headless tests.
function polyVideo(M,S){
    const players=new Set(),textures=new Map(),outputs=new Map();
    let serial=0;
    function attach(n,data){
        const c=n.video=S.attach(n,'Video.VideoPlayer');
        c.$enabled=data.enabled;
        players.add(c);
    }
    function hydrate(n,remap){
        const c=n.video;
        Object.assign(c,S.decode(n.raw.video,remap));
        const {name,frameCount,frameRate,length,width,height}=c;
        c.clip={$type:'Video.VideoClip',name,frameCount,frameRate,length,width,height};
        c.texture={$type:'Texture',id:c.id,width,height,name};
        textures.set(c.id,c.texture);
        c.time=0;c.frame=0;c.isPrepared=false;c.isPlaying=false;c.isPaused=false;
        c.control=S.adapter.videoControl?.(c.id);
        if(c.control){c.control.volume=0;c.control.mixToSnap=false}
        bind(c);
    }
    function unbind(c){
        if(c.link&&outputs.get(c.link)===c.id)outputs.delete(c.link);
        c.link=null;
    }
    function bind(c){
        unbind(c);
        if(c.renderMode===2&&c.targetTexture){
            c.link=c.targetTexture.id;
            outputs.set(c.link,c.id);
        }else if(c.renderMode===3&&c.targetMaterialRenderer){
            for(const p of c.targetMaterialRenderer.$node.parts||[])S.visual.property(p,c.targetMaterialProperty||'_MainTex',c.id);
        }
    }
    function release(c){
        if(c.control&&c.loaded&&(c.control.status===VideoStatus.Playing||c.control.status===VideoStatus.Paused))c.control.stop();
        c.loaded=false;c.isPrepared=false;c.isPaused=false;c.isPlaying=false;
        c.time=0;c.frame=0;c.pending=null;
    }
    function dispose(c){
        release(c);unbind(c);players.delete(c);textures.delete(c.id);
    }
    function playNative(c){
        const ctrl=c.control;
        if(!ctrl||!c.isPrepared)return;
        ctrl.playbackRate=M.clamp(c.playbackSpeed,.1,4);
        if(c.isPlaying&&c.playbackSpeed>0){
            if(ctrl.status===VideoStatus.Paused)ctrl.resume();
            else if(ctrl.status===VideoStatus.Stopped)ctrl.play(c.isLooping?-1:1);
        }else if(ctrl.status===VideoStatus.Playing)ctrl.pause();
    }
    function prepare(c){
        if(c.loaded)return;
        c.loaded=true;
        if(c.control){
            if(c.control.status===VideoStatus.Unloaded)c.control.load(c.isLooping);
        }
    }
    function play(c){
        prepare(c);
        if(c.isPlaying)return;
        c.isPlaying=true;c.isPaused=false;
        if(c.time>=c.length)seek(c,0);
        playNative(c);
        S.broadcast(c.startedListeners,[c]);
    }
    function enable(c,on){
        if(!!c.live===!!on)return;
        c.live=!!on;
        if(!on)release(c);
        else if(c.playOnAwake)play(c);
        else if(c.control)prepare(c);
    }
    function seek(c,value){
        prepare(c);
        c.time=M.clamp(value,0,Math.max(0,(c.frameCount-1)/c.frameRate));
        c.frame=Math.min(c.frameCount-1,Math.floor(c.time*c.frameRate+1e-6));
        c.pending=c.time;
    }
    function tick(){
        for(const c of players){
            enable(c,c.$enabled&&S.active(c.$node));
            if(!c.live||!c.loaded)continue;
            const ctrl=c.control;
            if(!c.isPrepared){
                if(ctrl&&(!ctrl.isPlaybackReady||ctrl.status===VideoStatus.Preparing||ctrl.status===VideoStatus.Unloaded))continue;
                c.isPrepared=true;
                playNative(c);
                S.broadcast(c.prepareCompletedListeners,[c]);
            }
            if(c.pending!=null){
                if(ctrl&&!ctrl.seek(c.pending))continue;
                c.pending=null;
                S.broadcast(c.seekCompletedListeners,[c]);
                continue;
            }
            if(!c.isPlaying||c.playbackSpeed<=0)continue;
            let t=ctrl?ctrl.currentTime:c.time+S.time.unscaledDeltaTime*c.playbackSpeed;
            const loop=ctrl&&c.isLooping&&t+2/c.frameRate<c.time;
            if(t>=c.length||loop||ctrl&&!c.isLooping&&ctrl.status===VideoStatus.Stopped&&c.time>0){
                if(c.isLooping)t%=c.length;
                else{t=c.length;c.isPlaying=false}
                c.time=t;c.frame=Math.min(c.frameCount-1,Math.floor(t*c.frameRate+1e-6));
                S.broadcast(c.loopPointReachedListeners,[c]);
            }else{
                c.time=t;c.frame=Math.min(c.frameCount-1,Math.floor(t*c.frameRate+1e-6));
            }
        }
    }
    function render(name,x,a,b,d){
        if(name==='.ctor'){
            const t={$type:'RenderTexture',id:':rt:'+(++serial),width:a,height:b,depth:d,name:'RenderTexture',target:true,created:false};
            textures.set(t.id,t);return t;
        }
        if(name==='Create')return +(x.created=x.width>0&&x.height>0);
        if(name==='IsCreated')return +!!x.created;
        if(name==='Release'){outputs.delete(x.id);x.created=false;return}
        throw Error('RenderTexture.'+name);
    }
    function call(type,name,x,args){
        const [a,b,d]=args;
        if(type==='RenderTexture')return render(name,x,a,b,d);
        switch(name){
            case 'Prepare':return prepare(x);
            case 'Play':return play(x);
            case 'Pause':
                x.isPaused=x.isPlaying||x.isPaused;x.isPlaying=false;
                return playNative(x);
            case 'Stop':return release(x);
            case 'StepForward':return seek(x,(x.frame+1)/x.frameRate);
            case 'get_canStep':case 'get_canSetTime':case 'get_canSetPlaybackSpeed':return 1;
            case 'set_time':return seek(x,a);
            case 'set_frame':return seek(x,Number(a)/x.frameRate);
            case 'set_playbackSpeed':x.playbackSpeed=M.clamp(a,0,4);return playNative(x);
        }
        if(name.startsWith('get_'))return x[name.slice(4)];
        if(name.startsWith('set_')){
            x[name.slice(4)]=a;
            if(name.startsWith('set_target')||name==='set_renderMode')bind(x);
            return;
        }
        if(name.startsWith('add_')||name.startsWith('remove_')){
            const remove=name.startsWith('remove_'),key=name.slice(remove?7:4)+'Listeners';
            x[key]=S.combine(x[key],a,remove);return;
        }
        throw Error(type+'.'+name);
    }
    function close(){for(const c of players)release(c)}
    return {attach,hydrate,dispose,enable,tick,call,close,textures,outputs};
}
