// This file is linked only into standalone builds that opt into local
// camera frames. There is no frame transport or fallback RGB source.
function polyLensCamera(log){
    let provider;
    try{provider=require('LensStudio:CameraModule')}catch(e){return null}
    if(!provider||typeof provider.getCameras!=='function'||typeof CameraModule==='undefined')return null;
    const api=CameraModule;
    function streams(){
        const rows=[];
        for(const camera of provider.getCameras()||[]){
            if(camera.facing!==api.CameraFacing.World)continue;
            for(const stream of camera.getStreams()){
                if(stream.operation!==api.Operation.Streaming)continue;
                const format=stream.imageFormat===api.ImageFormat.Yuv420?1:
                    stream.imageFormat===api.ImageFormat.Y8?3:0;
                if(format)rows.push({stream,format,sensor:camera,name:camera.name,width:stream.width,height:stream.height,fps:stream.maxFrameRate});
            }
        }
        // Prefer the smallest color feed, then monochrome. Selection is
        // by the actual descriptor, including the sensor and stream mode.
        return rows.sort((a,b)=>a.format-b.format||a.width*a.height-b.width*b.height||b.fps-a.fps);
    }
    function start(spec,receive){
        const session=provider.createStreamingSession();
        if(!session)return null;
        let failed=false,closed=false,interrupted=false,started=false;
        function status(value){
            if(closed)return;
            if(value===api.StreamStatus.Disconnected)failed=true;
            interrupted=value===api.StreamStatus.Interrupted;
        }
        function frame(f){
            if(closed||failed||interrupted||!f)return;
            try{
                const stamp=f.getMetadata(api.MetadataKey.TimestampNs);
                if(stamp==null)return;
                receive({width:f.width,height:f.height,format:spec.format,timestampNs:stamp,
                    exposureNs:f.getMetadata(api.MetadataKey.ExposureTimeNs),
                    readImage:()=>f.imageData,readTexture:()=>f.texture});
            }catch(e){failed=true}
        }
        function close(){
            if(closed)return;
            closed=true;
            try{session.onNewFrame.remove(frame)}catch{}
            try{session.onStatusChanged.remove(status)}catch{}
            if(started){
                try{session.stop()}catch(e){log('Camera stream could not be stopped')}
            }
        }
        try{
            session.onNewFrame.add(frame);
            session.onStatusChanged.add(status);
            const config=new api.StreamConfig();
            config.stream=spec.stream;
            const result=session.start(config);
            started=result===api.Result.Success;
            if(!started){close();return null}
            return {close,get failed(){return failed},get interrupted(){return interrupted}};
        }catch(e){close();return null}
    }
    return {streams,start};
}
