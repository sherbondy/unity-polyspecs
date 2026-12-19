function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,render=false,independent=false,local=null,cache=false,first=null,remote=null;
    function hasFrame(bytes){
        if(bytes.length!==160*144*4)return false;
        function level(x,y){
            const i=4*(x+y*160);
            return Math.max(bytes[i],bytes[i+1],bytes[i+2])/255;
        }
        let bright=0;
        for(const x of [12,40,66,94,120,148]){
            for(const y of [5,20,124,138])if(level(x,y)>.08)return false;
            for(const y of [34,72,109])if(level(x,y)>.2)bright++;
        }
        return bright>=9;
    }
    return function(s){
        if(done||++frame<3)return;
        const t=s.find('Projector').scripts[0];
        if(t.failure||frame>3600)throw Error('Projector stopped at '+t.checks+' phase '+t.phase+' '+t.failure);
        const v=t.video,c=v.control;
        if(c&&v.texture&&(v.isPlaying||v.isPaused)){
            if(t.phase===5&&v.id!==first&&v.id!==remote&&c.currentTime>0&&v.texture.width===160&&v.texture.height===90)local=v.id;
            const screen=global.PolySpecs.object(t.screen.$node.id);
            const visual=screen?.getComponent('Component.RenderMeshVisual');
            const texture=visual?.mainMaterial.mainPass.baseTex;
            if(!render&&t.phase<3&&v.targetTexture?.created&&v.frame>=2&&
                texture?.getWidth()===160&&texture.getHeight()===144&&hasFrame(s.targets.data(v.targetTexture))){
                render=true;first=v.id;
            }
            if(texture?.control?.isSame(c)&&c.currentTime>0){
                if(t.phase===4&&first&&v.id!==first&&texture.getWidth()===128&&texture.getHeight()===96&&c.volume===0)
                    independent=true;
                if(t.phase===4)remote=v.id;
                if(t.phase===7&&v.id!==local&&v.id!==remote&&v.id!==first&&texture.getWidth()===160&&texture.getHeight()===90)cache=true;
            }
        }
        if(!t.complete||frame<65)return;
        if(!render||!independent||!local||!cache)throw Error('Projector native outputs '+[render,independent,!!local,cache]);
        print('[PolySpecs] Projector native render target and muted API texture PASS');
        print('[PolySpecs] Projector native StreamingAssets and cache PASS');
        print('[PolySpecs] Projector native 160x144 fitted color and border pixels PASS');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        const raw=new Uint8Array(t.count*4),view=new DataView(raw.buffer);
        for(let i=0;i<t.count;i++)view.setFloat32(i*4,t.samples[i],true);
        for(let i=0;i<raw.length;i+=384)
            print('[PolySpecs] Projector data '+i+' '+Base64.encode(raw.slice(i,i+384)));
        print('[PolySpecs] Projector | '+t.checks+' checks, '+t.count+' measurements PASS');
        done=true;
    };
})();
