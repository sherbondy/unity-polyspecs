// Observe the game after completed frames, using only public camera output
// and the live Cinemachine brain. Start the same random stream in both players.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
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
        // A camera-only scene can have no calls to UnityEngine.Random.
        // Keep the exported player's module selection intact for this test.
        if(frame===0&&typeof polySceneRandom==='function')s.call('Random','InitState',null,[0x505356]);
        if(frame===2||frame===30||frame===60){
            const views=s.cameras.screenViews().filter(x=>x.base).map(x=>inspect(s,x));
            const data={frame,views,image:image(output)};
            print('[PolySpecs] Course data '+JSON.stringify(data));
            if(frame===60){
                s.apiUsage?.emit(value=>print('[PolySpecs] '+value));
                print('[PolySpecs] Course | 60 frames captured');
            }
        }
        frame++;
        return {frameDelta:1/30};
    };
})();
