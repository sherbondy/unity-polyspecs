// A build with camera access disabled still exposes the
// manager so applications can detect an unavailable subsystem normally.
// Pool by native stream descriptor, not by resolution. A game can show
// one world sensor through AR Foundation and WebCamTexture at once.
function polyCameraStreams(host){
    const slots=new Map();
    let refused=false;
    function receive(slot,row){
        const src=slot.source;
        if(!row||!slot.sinks.size||row.width!==src.width||row.height!==src.height||
            row.format!==src.format||!Number.isFinite(row.timestampNs)||row.timestampNs<0)return;
        // Hold the most recent native frame only. Consumers fetch texture
        // and image independently, at most once per delivered frame.
        const frame={width:src.width,height:src.height,format:src.format,ns:row.timestampNs,
            timestamp:row.timestampNs/1e9,exposure:row.exposureNs>0?row.exposureNs/1e9:null,
            data:row.data,texture:row.texture||null,readImage:row.readImage,readTexture:row.readTexture};
        for(const sink of slot.sinks)sink(frame);
    }
    function open(source,sink){
        let slot=slots.get(source);
        if(!slot){
            slot={source,sinks:new Set([sink]),stream:null};
            try{slot.stream=host.start(source,row=>receive(slot,row))}catch{}
            refused=!slot.stream||!!slot.stream.failed;
            if(!slot.stream){slot.sinks.clear();return null}
            slots.set(source,slot);
        }else slot.sinks.add(sink);
        return {
            get interrupted(){return slot.stream.interrupted},
            get failed(){return slot.stream.failed},
            close(){
                if(!slot.sinks.delete(sink)||slot.sinks.size)return;
                slots.delete(source);
                slot.stream.close();
            }
        };
    }
    function upload(frame){
        if(!frame)return null;
        if(frame.readTexture){
            try{frame.texture=frame.readTexture()}catch{frame.texture=null}
            frame.readTexture=null;
        }
        return frame.texture;
    }
    return {open,upload,blocked:()=>refused&&!slots.size,retry:()=>{refused=false}};
}

function polyARCamera(M,S,C){
    const {value,ar,sub,array}=C.values,{copy,v2}=M;
    const owner=ar+'ARCameraManager',service=sub+'XRCameraSubsystem',descriptor=service+'Descriptor',
        config=sub+'XRCameraConfiguration',event=ar+'ARCameraFrameEventArgs',light=ar+'ARLightEstimationData',
        keywords=sub+'XRShaderKeywords',frameType=sub+'XRCameraFrame',intrinsics=sub+'XRCameraIntrinsics',
        parameters=sub+'XRCameraParams';
    const types=new Set([owner,service,descriptor,config,event,light,frameType,intrinsics,keywords,parameters]);
    const host=S.doc.ar.camera==='local'?C.host.camera:null;
    const streams=polyCameraStreams(host);
    const cpu=polyARCameraImages(M,S,C);
    const handles=t=>types.has(t)||cpu.handles(t)||!!web?.handles(t);
    const initialLight=()=>value(light,{averageBrightness:null,averageColorTemperature:null,colorCorrection:null,
        averageIntensityInLumens:null,mainLightIntensityLumens:null,averageMainLightBrightness:null,mainLightColor:null,
        mainLightDirection:null,ambientSphericalHarmonics:null});
    const emptyKeywords=()=>value(keywords,{enabledKeywords:C.lists.readOnly([]),disabledKeywords:C.lists.readOnly([])});
    const frameKeys=['timestampNs','averageBrightness','averageColorTemperature','colorCorrection','projectionMatrix',
        'displayMatrix','averageIntensityInLumens','exposureDuration','exposureOffset','mainLightDirection',
        'mainLightColor','mainLightIntensityLumens','ambientSphericalHarmonics','cameraGrain','noiseIntensity','exifData'];
    const defaults=['System.Int64','System.Single','System.Single','Color','Matrix4x4','Matrix4x4','System.Single',
        'System.Double','System.Single','Vector3','Color','System.Single','Rendering.SphericalHarmonicsL2',
        sub+'XRTextureDescriptor','System.Single',sub+'XRCameraFrameExifData'];
    const phaseIndex=name=>name==='Timestamp'?0:frameKeys.findIndex(k=>k.toLowerCase()===name.toLowerCase());
    const raw=x=>x?.$box?x.value:x;
    const makeList=values=>S.collections.create('List',values);
    const fail=(kind,message)=>{throw S.exception(message,'System.'+kind+'Exception')};
    function zero(type){
        if(web?.handles(type))return web.zero(type);
        if(cpu.handles(type))return cpu.zero(type);
        switch(type){
            case config:return value(config,{resolution:v2(),framerate:null,depthSensorSupported:0,nativeConfigurationHandle:0});
            case intrinsics:return value(intrinsics,{resolution:v2(),focalLength:v2(),principalPoint:v2()});
            case parameters:return value(parameters,{zNear:0,zFar:0,screenWidth:0,screenHeight:0,screenOrientation:0});
            case frameType:return value(frameType,{properties:0,nativePtr:0,trackingState:0});
            case light:return initialLight();
            case keywords:return emptyKeywords();
            case event:return value(event,{lightEstimation:initialLight(),timestampNs:null,projectionMatrix:null,
                displayMatrix:null,exposureDuration:null,exposureOffset:null,textures:null,propertyNameIds:null,
                shaderKeywords:emptyKeywords(),cameraGrainTexture:null,noiseIntensity:0});
        }
        return null;
    }
    let configs=null,stream=null,active=null,last=null,latest=null,revision=0,selection=null,texture=null,closed=false;
    // Camera textures are session-owned. Clear each material slot that
    // still displays this stream before releasing it, including on pause.
    const bindings=new Map();
    function forget(pass,key){
        const row=bindings.get(pass);
        if(!row)return;
        if(key===undefined){bindings.delete(pass);return}
        row.delete(key);
        if(!row.size)bindings.delete(pass);
    }
    function refresh(id,blank=false,remove=false){
        let source;
        for(const [pass,row] of bindings)for(const [key,entry] of row){
            if(entry.id!==id)continue;
            try{
                if(pass[key]!==entry.shown){forget(pass,key);continue}
                if(source===undefined)source=blank?null:asset(id)||null;
                const current=source||entry.fallback;
                if(current!==entry.shown)pass[key]=current;
                entry.shown=current;
                if(remove)forget(pass,key);
            }catch{forget(pass,key)}
        }
    }
    function clear(id,remove=false){refresh(id,true,remove)}
    function unbind(){
        if(texture){clear(texture.id,true);texture.$dead=true;texture=null}
    }
    function bind(id,pass,key,fallback){
        const source=asset(id);
        if(!source&&!web?.lookup(id))return;
        let row=bindings.get(pass);
        if(!row){
            if(bindings.size>=1024)fail('InvalidOperation','Too many active camera material bindings');
            row=new Map();
            bindings.set(pass,row);
        }
        const shown=source||fallback;
        pass[key]=shown;
        row.set(key,{id,shown,fallback});
    }
    const present=()=>!!host&&host.available!==false&&!closed;
    function discover(){
        if(configs)return configs;
        configs=[];
        if(!present())return configs;
        let sources;
        try{sources=host.streams()}catch(e){return configs}
        for(const row of sources||[]){
            const {width:w,height:h,fps}=row;
            if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||w*h>4194304||
                !Number.isFinite(fps)||fps<=0||row.format!==1&&row.format!==3)continue;
            const item=value(config,{resolution:v2(w,h),framerate:Math.floor(fps),
                depthSensorSupported:1,nativeConfigurationHandle:configs.length+1});
            configs.push({item,row});
        }
        return configs;
    }
    function describe(d){
        const supported=present();
        for(const k of ['AverageBrightness','AverageColorTemperature','AverageIntensityInLumens','CameraGrain',
            'ColorCorrection','DisplayMatrix','ProjectionMatrix','FocusModes','FaceTrackingAmbientIntensityLightEstimation',
            'FaceTrackingHDRLightEstimation','WorldTrackingAmbientIntensityLightEstimation',
            'WorldTrackingHDRLightEstimation','ExifData','CameraTorchMode'])d['supports'+k]=false;
        d.supportsTimestamp=d.supportsCameraConfigurations=d.supportsCameraImage=supported;
        d.supportsImageStabilization=1;
    }
    const running=c=>active===c&&!!stream&&!stream.failed;
    function stop(){
        const prior=stream;
        revision++;stream=active=latest=last=null;
        unbind();
        if(prior)prior.close();
    }
    function reset(){
        stop();configs=null;selection=null;
        for(const c of C.managers)if(c.kind==='Camera')c.refused=false;
    }
    function release(c){if(active===c)stop()}
    function initialize(c,raw){
        c.autoFocusRequested=raw.autoFocusRequested??true;
        c.imageStabilizationRequested=raw.imageStabilizationRequested??false;
        c.requestedLightEstimation=raw.requestedLightEstimation??0;
        c.requestedCameraTorchMode=raw.requestedCameraTorchMode??0;
        c.requestedFacingDirection=raw.requestedFacingDirection??1;
        c.requestedBackgroundRenderingMode=raw.requestedBackgroundRenderingMode??0;
        c.listeners=null;
        c.refused=false;
    }
    function available(c){
        return !!c&&present()&&c.requestedFacingDirection!==2&&!c.refused&&discover().length>0;
    }
    function take(c){
        if(!available(c))return;
        if(!selection)selection=discover()[0];
        const epoch=++revision,source=selection.row;
        active=c;
        stream=streams.open(source,row=>{if(revision===epoch&&!closed)latest=row});
        if(!stream||stream.failed){c.refused=true;stop()}
    }
    function stamp(n){return S.i64.make(n>>>0,Math.floor(n/4294967296))}
    function events(c){
        const row=last;
        if(!c.listeners)return;
        const evt=zero(event);
        evt.timestampNs=stamp(row.ns);evt.exposureDuration=row.exposure;
        if(row.texture&&!texture){
            texture={$type:'Texture2D',id:':camera:'+revision,width:row.width,height:row.height,
                name:'Camera',filter:1,wrap:1,format:4,mipmapCount:1,readable:false};
        }
        const visible=row.texture&&texture;
        evt.textures=makeList(visible?[texture]:[]);
        evt.propertyNameIds=makeList(visible?[S.call('Shader','PropertyToID',null,['_MainTex'])]:[]);
        try{S.broadcast(c.listeners,[evt])}
        catch(e){S.reportCallback(e,'ARCameraManager.frameReceived')}
    }
    function tick(on){
        web?.tick();
        cpu.advance();
        if(closed)return;
        let camera=null;
        for(const c of C.managers){
            if(c.kind!=='Camera')continue;
            if(!C.enabled(c)||!on){c.refused=false;continue}
            if(!camera&&c.requestedFacingDirection!==2)camera=c;
        }
        if(active&&(active!==camera||stream.failed||!present())){
            if(stream.failed)active.refused=true;
            stop();
        }
        if(camera&&!active)take(camera);
        if(stream?.interrupted){
            latest=last=null;
            unbind();
            return;
        }
        if(latest&&stream){
            const next=latest;latest=null;
            if(last&&next.ns<=last.ns)return;
            // The session reuses its GPU texture. Keep an issued texture
            // live even if the game stops listening after the first frame.
            if((active.listeners||texture)&&!streams.upload(next)&&texture)unbind();
            last=next;events(active);
        }
    }
    function equal(type,a,b){
        if(type!==a?.$type||type!==b?.$type)return false;
        if(type===keywords)return a.enabledKeywords===b.enabledKeywords&&a.disabledKeywords===b.disabledKeywords;
        for(const k of Object.keys(a)){
            if(k[0]==='$'||a[k]===b[k])continue;
            if(type===event&&(k==='textures'||k==='propertyNameIds'))return false;
            if(k==='shaderKeywords'){if(!equal(keywords,a[k],b[k]))return false;continue}
            if(k==='lightEstimation'){if(!equal(light,a[k],b[k]))return false;continue}
            if(a[k]==null||b[k]==null||!S.collections.equal(a[k],b[k]))return false;
        }
        return Object.keys(a).length===Object.keys(b).length;
    }
    function structure(type,name,target,args){
        const x=raw(S.get(target)),[a,b]=args;
        if(name==='.ctor'){
            const out=zero(type);
            if(type===config){
                out.nativeConfigurationHandle=a;out.resolution=copy(b);
                out.framerate=args[2]||null;out.depthSensorSupported=args[3]??0;
            }else if(type===intrinsics){
                out.focalLength=copy(a);out.principalPoint=copy(b);out.resolution=copy(args[2]);
            }else if(type===keywords){
                out.enabledKeywords=a;out.disabledKeywords=b;
            }else if(type===frameType){
                const indices=[0,1,2,3,4,5,9,10,11,14,13,12,15,16,17,18];
                for(let i=0;i<indices.length;i++)if(indices[i]<args.length)
                    out[frameKeys[i]]=copy(args[indices[i]]);
                out.trackingState=args[6];out.nativePtr=args[7];out.properties=args[8];
            }else throw Error(type+'.ctor');
            if(target?.$ref)S.write(target,out);
            return out;
        }
        if(name==='Equals')return +equal(type,x,raw(a));
        if(name==='op_Equality'||name==='op_Inequality')return +(equal(type,raw(a),raw(b))===(name==='op_Equality'));
        if(name==='GetHashCode'){
            if(type===keywords)return S.boxes.hash(type);
            return Object.keys(x).sort().reduce((n,k)=>{
                if(k[0]==='$'||k==='shaderKeywords'||k==='lightEstimation')return n;
                return Math.imul(n,397)^S.boxes.hash(x[k]);
            },0);
        }
        if(name==='ToString'){
            if(type===config)return x.resolution.x+'x'+x.resolution.y+' @ '+x.framerate+' Hz';
            if(type===event)return 'Camera frame '+(x.timestampNs==null?'':S.i64.string(x.timestampNs,false,'D'));
            return type.split('.').pop()+' ('+Object.keys(x).filter(k=>k[0]!=='$'&&x[k]!=null).join(', ')+')';
        }
        const key=name.slice(4);
        if(type===light&&name.startsWith('get_')&&x[key]==null){
            const unit=n=>Math.fround(Math.min(1,Math.max(0,n)));
            if(key==='averageBrightness'&&x.averageIntensityInLumens!=null)return unit(x.averageIntensityInLumens/2000);
            if(key==='averageIntensityInLumens'&&x.averageBrightness!=null)return Math.fround(2000*unit(x.averageBrightness));
            if(key==='averageMainLightBrightness'&&x.mainLightIntensityLumens!=null)return unit(x.mainLightIntensityLumens/2000);
        }
        if(name.startsWith('get_')&&Object.prototype.hasOwnProperty.call(x,key))return copy(x[key]);
        if(name.startsWith('set_')&&Object.prototype.hasOwnProperty.call(x,key)){
            if(target?.$ref)S.write(target,{...x,[key]:copy(a)});
            else x[key]=copy(a);
            return;
        }
        if(type===config){
            if(name==='get_width')return x.resolution.x;
            if(name==='get_height')return x.resolution.y;
        }
        if(type===event){
            if(name==='TryGetExifData'){S.write(a,S.zero(sub+'XRCameraFrameExifData'));return 0}
            if(name==='get_enabledMaterialKeywords'||name==='get_disabledMaterialKeywords')return makeList([]);
            if(name==='get_enabledShaderKeywords'||name==='get_disabledShaderKeywords')return S.collections.readOnly(makeList([]));
        }
        if(type===frameType){
            const read=name.startsWith('TryGet'),has=name.startsWith('get_has');
            const i=phaseIndex(name.slice(read?6:has?7:4));
            if(i>=0){
                const found=!!(x.properties&(1<<i));
                if(has)return +found;
                const actual=found&&x[frameKeys[i]]!=null?copy(x[frameKeys[i]]):defaults[i].startsWith('System.')?0:S.zero(defaults[i]);
                if(read){S.write(a,actual);return +found}
                return actual;
            }
        }
        throw Error(type+'.'+name);
    }
    function call(type,name,target,args,generic,param){
        if(web?.handles(type))return web.call(type,name,target,args);
        if(cpu.handles(type))return cpu.call(type,name,target,args,generic,param);
        if(type!==owner&&type!==service)return structure(type,name,target,args);
        const x=S.get(target),provider=type===service,c=provider?x.manager:x,[a,b]=args;
        const has=running(c),current=has?last:null;
        switch(name){
            case 'add_frameReceived':case 'remove_frameReceived':
                c.listeners=S.combine(c.listeners,a,name[0]==='r');return;
            case 'get_running':case 'get_permissionGranted':return +has;
            case 'GetPermissionState':return has?2:c.refused?-1:0;
            case 'get_currentCamera':case 'get_currentFacingDirection':return +has;
            case 'get_currentCameraTorchMode':case 'get_currentLightEstimation':
            case 'get_imageStabilizationEnabled':case 'get_autoFocusEnabled':
            case 'get_currentRenderingMode':case 'get_currentCameraBackgroundRenderingMode':
            case 'get_supportedCameraBackgroundRenderingMode':case 'DoesCurrentCameraSupportTorch':
            case 'get_invertCulling':case 'get_requiresPremultipliedBackgroundColor':return 0;
            case 'get_cameraMaterial':return null;
            case 'get_requestedCamera':return c.requestedFacingDirection;
            case 'set_requestedCamera':case 'set_requestedFacingDirection':
                c.requestedFacingDirection=(a?.$i64?a.lo:a)&3;
                if(c.requestedFacingDirection===2)release(c);
                c.refused=false;return;
            case 'get_requestedCameraBackgroundRenderingMode':return c.requestedBackgroundRenderingMode||3;
            case 'set_requestedCameraBackgroundRenderingMode':c.requestedBackgroundRenderingMode=a===3?0:a;return;
            case 'get_requestedLightEstimation':return provider?c.requestedLightEstimation<<16:c.requestedLightEstimation;
            case 'set_requestedLightEstimation':c.requestedLightEstimation=provider?((a?.$i64?a.lo:a)>>>16)&31:a;return;
            case 'get_autoFocusRequested':case 'get_imageStabilizationRequested':case 'get_requestedBackgroundRenderingMode':
            case 'get_requestedFacingDirection':case 'get_requestedCameraTorchMode':return c[name.slice(4)];
            case 'set_autoFocusRequested':case 'set_imageStabilizationRequested':case 'set_requestedBackgroundRenderingMode':
            case 'set_requestedCameraTorchMode':c[name.slice(4)]=a;return;
            case 'GetConfigurations':return array(discover().map(k=>copy(k.item)),a,zero(config),32);
            case 'get_currentConfiguration':return has?copy(selection.item):null;
            case 'set_currentConfiguration':{
                const next=a==null?discover()[0]:discover().find(k=>equal(config,k.item,a));
                if(!next&&a!=null)fail('Argument','The camera configuration is not available');
                if(next!==selection){stop();selection=next}
                c.refused=false;return;
            }
            case 'TryGetIntrinsics':
                // StreamingSession does not expose a calibrated projection.
                S.write(a,zero(intrinsics));return 0;
            case 'TryAcquireLatestCpuImage':{
                const result=cpu.acquire(current);
                S.write(a,result||cpu.zero(sub+'XRCpuImage'));return +!!result;
            }
            case 'TryGetLatestFrame':{
                const f=zero(frameType);
                if(current){
                    f.properties=1;
                    f.timestampNs=stamp(current.ns);f.trackingState=C.tracking()?2:1;
                    if(current.exposure!=null){
                        f.exposureDuration=current.exposure;
                        f.properties|=128;
                    }
                }
                S.write(b,f);return +!!current;
            }
            case 'GetTextureDescriptors':return array([],a,S.zero(sub+'XRTextureDescriptor'),1);
            case 'TryGetRenderingParameters':S.write(a,S.zero(sub+'XRCameraBackgroundRenderingParams'));return 0;
            case 'GetShaderKeywords2':return emptyKeywords();
            case 'GetShaderKeywords':case 'GetMaterialKeywords':
                for(const arg of args)if(arg?.$ref)S.write(arg,name==='GetMaterialKeywords'?makeList([]):S.collections.readOnly(makeList([])));
                return;
        }
        throw Error(type+'.'+name);
    }
    const web=S.doc.ar.webcam?polyWebCamTexture(M,S,{value,streams,cpu,discover,clear,refresh,present}):null;
    const lookup=id=>texture&&id===texture.id?texture:web?.lookup(id)||null;
    const asset=id=>texture&&id===texture.id?last?.texture||null:web?.asset(id)||null;
    function pause(on){web?.pause(on);if(on)reset()}
    function close(){
        closed=true;web?.close();stop();cpu.close();bindings.clear();
    }
    const accessible=()=>present()&&!streams.blocked()&&discover().length>0;
    function retry(){
        if(!configs?.length)configs=null;
        streams.retry();
        for(const c of C.managers)if(c.kind==='Camera')c.refused=false;
    }
    return {handles,call,zero,describe,initialize,available,release,reset,tick,close,lookup,asset,bind,forget,pause,web,accessible,retry};
}
