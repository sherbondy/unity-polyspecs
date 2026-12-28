// Read the game panel's own color output. Never use a camera provider,
// the physical display or the Lens compositor as a fallback.
function polyScreenCapture(S){
    let last=null,request=null;
    const writes=[];
    const fail=message=>{throw S.exception(message)};
    function size(scale=1){
        if(!S.doc.display)fail('Screen capture requires Game View. Use a camera RenderTexture in a spatial scene.');
        if(!Number.isInteger(scale)||scale<1)fail('Screenshot superSize must be a positive integer');
        const w=S.screen.width,h=Math.round(w/(S.doc.aspect||1.5));
        const width=w*scale,height=h*scale;
        if(width>4096||height>4096||width*height>4194304||width<1||height<1)
            fail('Game View capture exceeds 4096 per edge or 4,194,304 pixels');
        return {gameFrame:true,width,height,frame:S.time.frameCount};
    }
    const ready=t=>last&&last.frame===t.frame&&last.width===t.width&&last.height===t.height;
    function load(t){
        if(ready(t))return last;
        const pixels=S.adapter.readGameView?.(t.width,t.height);
        if(!pixels||pixels.length!==t.width*t.height*4)fail('Game View has no completed frame at the requested size');
        last={...t,pixels};
        return last;
    }
    function* fence(t){
        if(ready(t))return;
        if(S.adapter.deferDraw){
            if(request)fail('A Game View capture is already pending');
            request=t;
            try{
                yield {draw:t};
                load(t);
            }finally{request=null}
        }else load(t);
    }
    function* wait(type,name,args,stereo){
        if(type==='ScreenCapture'&&name!=='CaptureScreenshot')
            yield* fence(size(!stereo&&name==='CaptureScreenshotAsTexture'?args[0]:1));
        else if(type==='Texture2D'&&name==='ReadPixels'&&!S.targets.active&&S.doc.display)
            yield* fence(size());
    }
    function frame(scale){
        const t=size(scale);
        if(!ready(t)&&S.adapter.deferDraw)
            fail('Read Game View from Update or a coroutine after rendering');
        return load(t);
    }
    function texture(t,upload){
        const result=S.pixels.make([t.width,t.height,3,false,false]);
        try{
            S.pixels.row(result,0,t.pixels);
            if(upload)S.pixels.apply(result,false,false);
            return result;
        }catch(error){S.pixels.destroy(result);throw error}
    }
    function copy(dest){
        if(!dest?.target||dest.$dead||(dest.dimension??2)!==2||dest.owner)
            fail('CaptureScreenshotIntoRenderTexture needs a live 2D destination');
        const t=frame();
        if(t.width!==dest.width||t.height!==dest.height)
            fail('Match the screenshot RenderTexture to Screen.width and Screen.height');
        S.targets.uploaded(dest,t.pixels.slice());
    }
    function call(name,args,stereo){
        if(name==='CaptureScreenshotAsTexture')return texture(frame(stereo?1:args[0]),true);
        if(name==='CaptureScreenshotIntoRenderTexture')return copy(args[0]);
        if(name!=='CaptureScreenshot')fail('Unknown screen capture operation');
        const scale=stereo?1:args[1]??1;
        size(scale);
        let path=args[0];
        if(typeof path!=='string'||!path.trim())fail('Supply a screenshot file name');
        if(path[0]!=='/')path=S.storage.root+'/'+path;
        if(S.storage.fileKey(path).startsWith('stream/'))fail('StreamingAssets is read-only');
        writes.push({path,scale});
    }
    // File capture is queued. Calls early in Update must include later UI
    // and camera work. Share each completed draw and encoding for peers.
    function* flush(){
        const items=writes.splice(0);
        let current=0,bytes;
        for(const item of items){
            if(current!==item.scale){
                yield* fence(size(item.scale));
                const tmp=texture(frame(item.scale),false);
                try{bytes=S.images.call('EncodeToPNG',[tmp])}
                finally{S.pixels.destroy(tmp)}
                current=item.scale;
            }
            S.storage.file('WriteAllBytes',[item.path,bytes]);
        }
    }
    return {call,frame,wait,flush,
        begin(){last=null},
        get writing(){return writes.length!==0},
        get request(){return request}
    };
}
