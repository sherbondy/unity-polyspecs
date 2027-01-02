// Game-local state. A Lens can adjust its own presentation quality, never
// the user's display frequency, OS settings or Unity Editor preferences.
function polyEnvironment(M,S){
    const p=S.doc.host||{},q=p.quality,time=S.time;
    const events=Object.create(null),stack=p.stack?.slice()||[1,1,1,1,1];
    const current={platform:p.platform??39,runInBackground:!!p.runInBackground,backgroundLoadingPriority:1,isBatchMode:false,
        absoluteURL:'',dataPath:'/data',streamingAssetsPath:'/data/StreamingAssets',temporaryCachePath:'/cache',
        companyName:p.companyName||'',productName:p.productName||'',version:p.version||'',unityVersion:p.unityVersion||'',
        isConsolePlatform:false,genuineCheckAvailable:false,consoleLogPath:'',installMode:0,sandboxType:2,installerName:'',
        identifier:p.identifier||'',cloudProjectId:'',buildGUID:''};
    let notifying=false,quitting=false,asking=false;
    // Unity groups by callback order first, then combines delegates in
    // registration order inside each group. A removal during a callback
    // changes subsequent groups but not the multicast invocation in flight.
    const beforeRender=[];
    function registerRender(fn,remove){
        if(!fn)return;
        const method=fn.chain?fn.chain[fn.chain.length-1]:fn;
        const order=S.doc.types?.$beforeRender?.[method.id]??0;
        let i=0;
        while(i<beforeRender.length&&beforeRender[i].order<order)i++;
        const block=beforeRender[i];
        if(block?.order===order){
            block.fn=S.combine(block.fn,fn,remove);
            if(!block.fn)beforeRender.splice(i,1);
        }else if(!remove)beforeRender.splice(i,0,{order,fn});
    }
    const event=(source,fn)=>{
        const k=source.slice(source.indexOf('_')+1);
        if(k==='onBeforeRender')return registerRender(fn,source.startsWith('remove_'));
        events[k]=S.combine(events[k],fn,source.startsWith('remove_'));
    };
    function log(message,type,options=0,label,error){
        if(S.adapter.log)S.adapter.log(message);
        // A log handler can itself log. Deliver the original message once.
        if(notifying||!events.logMessageReceived&&!events.logMessageReceivedThreaded)return;
        notifying=true;
        try{
            // Both stack modes report managed frames. A Lens cannot
            // expose the native Unity Player or the host's internal frames.
            const trace=(options&1)||stack[type]===0?'':(error&&S.frames?.stackText(error))||S.frames?.unityTrace(label,'',true)||'';
            const args=[message,trace,type];
            S.broadcast(events.logMessageReceived,args);
            S.broadcast(events.logMessageReceivedThreaded,args);
        }finally{notifying=false}
    }
    // One code-loaded scope per standalone world. Run exit listeners
    // once after application events, including generated pool cleanups.
    const cleanup=[];
    function register(owner,slot,transition){
        if(transition&2)cleanup.push({owner,slot});
    }
    function close(request=false,exit=0){
        if(quitting||asking)return;
        asking=true;
        try{
            if(request&&events.wantsToQuit){
                const each=events.wantsToQuit.chain||[events.wantsToQuit];
                for(const fn of each)if(S.broadcast(fn,[])==0)return;
            }
            quitting=true;
            S.broadcast(events.unloading,[]);
            S.broadcast(events.quitting,[]);
            for(const n of S.nodes)if(!n.dead&&!n.prefab)S.hook(n,'OnApplicationQuit');
            for(const {owner,slot} of cleanup.splice(0)){
                try{S.run(S.method(slot,owner),[owner])}
                catch(error){log('Cleanup failed '+error,2)}
            }
            if(request)S.adapter.send?.('polyspecs.quit',String(exit));
        }finally{asking=false}
    }
    function application(name,a,b){
        if(name==='Quit')return close(true,a||0);
        if(name==='OpenURL'){
            if(typeof a!=='string'||!/^https?:\/\/[^\s/?#@\\]+(?:[/?#]|$)/i.test(a)||/[\x00-\x1F\x7F]/.test(a))
                return log('Application.OpenURL needs an absolute web URL without embedded credentials.',2);
            if(!S.adapter.links)return log('Application.OpenURL has no SnapOS destination on this host.',2);
            S.adapter.links.open(a);
            return;
        }
        if(name.startsWith('add_')||name.startsWith('remove_'))return event(name,a);
        if(name==='get_systemLanguage')return p.language?(S.adapter.language?.()??43):43;
        if(name==='get_internetReachability')return S.adapter.online?.()?2:0;
        if(name==='get_stackTraceLogType')return stack[3];
        if(name==='set_stackTraceLogType'){if(a>=0&&a<=2)stack[3]=a;return}
        if(name==='GetStackTraceLogType')return stack[a]??1;
        if(name==='SetStackTraceLogType'){if(a>=0&&a<5&&b>=0&&b<=2)stack[a]=b;return}
        const key=name.slice(4);
        if(name.startsWith('set_')){current[key]=key==='runInBackground'?!!a:a;return}
        const value=current[key];
        if(value===undefined)throw S.exception('Application setting unavailable: '+key);
        return typeof value==='boolean'?+value:value;
    }

    // Values describe the capabilities exposed by the bridge. Leave raw
    // hardware counters and hardware identifiers unavailable.
    const info={graphicsDeviceName:'Lens Studio',operatingSystem:'Snap OS',operatingSystemFamily:0,
        processorType:'n/a',deviceModel:'SPECS',graphicsDeviceType:4,graphicsDeviceVersion:'n/a',
        processorCount:0,systemMemorySize:0,deviceName:'n/a',graphicsMemorySize:0,processorFrequency:0,
        supportsAsyncCompute:0,maxComputeBufferInputsCompute:30,maxComputeWorkGroupSize:1024,
        maxComputeWorkGroupSizeX:1024,maxComputeWorkGroupSizeY:1024,maxComputeWorkGroupSizeZ:64,
        supportsAsyncGPUReadback:0,supportsInstancing:1,supportsComputeShaders:0,supports2DArrayTextures:0,
        supports3DRenderTextures:0,usesLoadStoreActions:0,copyTextureSupport:25,
        supportsCompressed3DTextures:0,supportsSparseTextures:0,maxTexture3DSize:0,maxTextureArraySlices:0,
        supports3DTextures:0,supportsCubemapArrayTextures:0,supportsRenderTextures:1,maxTextureSize:1024,
        maxCubemapSize:1024,supportsRenderToCubemap:1,supportedRenderTargetCount:1,graphicsMultiThreaded:0,graphicsUVStartsAtTop:0,
        usesReversedZBuffer:0,supportsShadows:0,supportsMotionVectors:0,supportsMultisampledTextures:0,
        // These describe features a game can use through the bridge.
        // Unknown identifiers must not turn into a shared synthetic ID.
        processorModel:'n/a',processorManufacturer:'n/a',deviceUniqueIdentifier:'n/a',
        graphicsDeviceVendor:'n/a',graphicsDeviceID:0,graphicsDeviceVendorID:0,
        supportsAccelerometer:0,supportsGyroscope:0,supportsLocationService:0,supportsVibration:0,
        renderingThreadingMode:1,foveatedRenderingCaps:0,hasTiledGPU:0,hasHiddenSurfaceRemovalOnGPU:0,
        hasDynamicUniformArrayIndexingInFragmentShaders:0,supportsRawShadowDepthSampling:0,
        supportsAnisotropicFilter:0,supportsGeometryShaders:0,supportsTessellationShaders:0,
        supportsRenderTargetArrayIndexFromVertexShader:0,supportsHardwareQuadTopology:0,
        supports32bitsIndexBuffer:1,supportsSeparatedRenderTargetsBlend:0,
        supportsMultisampled2DArrayTextures:0,supportsMultisampledBackBuffer:0,supportsMemorylessTextures:0,
        supportsBackbufferDepthMemoryless:0,supportsMultisampleAutoResolve:0,supportsMultisampledShaderResolve:0,
        supportsSwapChainPreTransform:0,supportsTextureWrapMirrorOnce:0,supportsVariableRateShading:0,
        maxTiledPixelStorageSize:0,supportsDynamicResolution:0,supportsBackbufferInMultipleRenderTargets:0,
        npotSupport:2,maxAnisotropyLevel:1,maxComputeBufferInputsVertex:0,maxComputeBufferInputsFragment:0,
        maxComputeBufferInputsGeometry:0,maxComputeBufferInputsDomain:0,maxComputeBufferInputsHull:0,
        computeSubGroupSize:0,supportsGpuRecorder:0,supportsGraphicsFence:0,supportsParallelPSOCreation:0,
        supportsRayTracingShaders:0,supportsRayTracing:0,supportsInlineRayTracing:0,supportsIndirectDispatchRays:0,
        supportsMachineLearning:0,supportedRandomWriteTargetCount:0,
        hasMipMaxLevel:0,supportsMipStreaming:0,hdrDisplaySupportFlags:0,supportsConservativeRaster:0,
        supportsMultiview:0,supportsStoreAndResolveAction:0,supportsMultisampleResolveDepth:0,
        supportsMultisampleResolveStencil:0,supportsIndirectArgumentsBuffer:0,supportsMultiDrawIndirect:0,
        supportsMultiDrawIndirectCountBuffer:0,maxDrawIndirectCount:0,supportsDepthFetchInRenderPass:0,
        supportsDepthAttachmentAsInputAttachment:0,

        deviceType:0,graphicsShaderLevel:0,unsupportedIdentifier:'n/a'};
    let batteryFrame=-1,level=-1,status=0;
    function power(){
        if(batteryFrame===time.frameCount)return;
        batteryFrame=time.frameCount;level=-1;status=0;
        try{
            const b=S.adapter.battery?.();
            const x=b?.batteryLevel;
            if(!Number.isFinite(x)||x<0||x>100)return;
            level=Math.fround(x/100);
            if(typeof b.isCharging==='boolean')status=x===100?4:b.isCharging?1:2;
        }catch{} // unavailable on older hosts
    }
    function device(name,a,b){
        if(name==='get_batteryLevel'||name==='get_batteryStatus'){
            power();return name==='get_batteryLevel'?level:status;
        }
        if(S.sensors&&/^get_supports(Accelerometer|Gyroscope|LocationService)$/.test(name))
            return S.sensors.capability(name);
        if(name==='get_supportsRendering')return +(S.adapter.rendering!==false);
        if(name==='get_supportsAudio')return +!!(S.adapter.audio||S.doc.voices);
        if(name==='get_maxGraphicsBufferSize')return S.i64.make(16777216,0);
        if(name==='SupportsVertexAttributeFormat'){
            const width=[4,2,1,1,2,2,1,1,2,2,4,4][a];
            return +!!(width&&Number.isInteger(b)&&b>0&&b<=4&&(width*b)%4===0);
        }
        if(name==='GetRenderTextureSupportedMSAASampleCount')return 1;
        if(name==='SupportsTypedUAVShaderLoadStoreOnGraphicsFormat')
            return +!!(S.compute?.supported()&&S.compute.images.supports(a));
        if(name==='get_maxConstantBufferSize')return S.compute?.supported()?65536:0;
        if(name==='get_constantBufferOffsetAlignment')return S.compute?.supported()?4:0;
        if(name==='get_supportsSetConstantBuffer'||name==='get_supportsIndirectArgumentsBuffer')return +!!S.compute?.supported();

        if(name==='get_supportsAsyncGPUReadback')return +!!S.readbacks;
        if(S.compute){
            if(name==='get_supportsComputeShaders'||name==='get_supports3DRenderTextures')return +S.compute.supported();
            if(name==='get_supports3DTextures'||name==='get_supports2DArrayTextures')return 1;
            if(name==='get_maxTexture3DSize'||name==='get_maxTextureArraySlices')return 256;
        }
        if(name==='SupportsRenderTextureFormat')return +(a===0||a===7||a===20);
        if(name==='SupportsTextureFormat')return +[3,4,5].includes(a);
        const value=info[name.slice(4)];
        if(value===undefined)throw S.exception('Unsupported SystemInfo query '+name);
        return value;
    }

    const pipelines=(q?.pipelines||[]).map(data=>({...data,$type:data.type}));
    let fallback=pipelines[q?.defaultPipeline]||null,batch=q?.batch??false,index=q?.index||0,queued=q?.maxQueuedFrames||0;
    const groups=q?.mipGroups||[];
    const levels=(q?.levels||[]).map(row=>({...row,renderPipeline:pipelines[row.pipeline]||null,
        mipLimits:groups.map((_,i)=>row.mipLimits?.[i]?.slice()||[0,0])}));
    const settings={$type:'QualitySettings',name:q?.objectName??''};
    let disableSwap=!!q?.disableSwapChainPreTransform;
    function mipGroup(level,name,value){
        const i=groups.indexOf(name);
        if(i<0)throw S.exception('Unknown texture mipmap limit group: '+name,'System.ArgumentException');
        const row=level.mipLimits[i];
        // The player's value type owns both accessors. Use a fresh copy
        // on every read so a local edit needs a matching explicit setter.
        const mode='<limitBiasMode>k__BackingField',bias='<limitBias>k__BackingField';
        if(value!==undefined){
            row[0]=value[mode]|0;row[1]=value[bias]|0;
            refreshMips(name);
            return;
        }
        const result=S.zero('TextureMipmapLimitSettings');
        result[mode]=row[0];result[bias]=row[1];
        return result;
    }
    function refreshMips(name){
        S.pixels?.refreshMips(name);
        S.adapter.mipChanges?.(name);
    }
    // The global graphics state is normally supplied by the active
    // profile. The Texture setter overrides it without editing the saved
    // quality level. Changing profiles restores the new level's setting.
    let globalMip=levels[index]?.globalTextureMipmapLimit??0;
    let globalAniso=levels[index]?.anisotropicFiltering??0;
    function mipLimit(t,policy=false){
        // Releasing CPU storage freezes the resident upload only. Scripts
        // still see the active policy through Texture2D.activeMipmapLimit.
        if(!policy&&t.$frozenMip!=null)return t.$frozenMip;
        if(t.ignoreMipmapLimit||!t.mipmapCount||t.mipmapCount<=1||t.vtOnly||t.target||t.builtin||t.$terrain||
            t.dimension&&t.dimension!==2&&t.dimension!==5||t.$type==='Cubemap')return 0;
        const level=levels[index];
        if(!level||level.globalTextureMipmapLimit===undefined)return t.activeMipmapLimit||0;
        const group=t.mipmapLimitGroup&&level.mipLimits[groups.indexOf(t.mipmapLimitGroup)];
        let limit=globalMip;
        if(group)limit=group[0]?group[1]:limit+group[1];
        // The 6.7 Metal reference keeps at least eight pixels on
        // the short axis for both 2D textures and array slices. A
        // partial mip chain may end before that residency floor.
        const w=t.sourceWidth||t.width,h=t.sourceHeight||t.height;
        const minimum=Math.max(8,t.gpuLayout?.blockWidth||0,t.gpuLayout?.blockHeight||0);
        const last=w&&h?Math.max(0,Math.floor(Math.log2(Math.min(w,h)/minimum))):t.mipmapCount-1;
        return M.clamp(limit,0,Math.min(last,t.mipmapCount-1));
    }
    const active=()=>levels[index]?.renderPipeline||fallback;
    const graphics={...q?.graphics};
    const graphicsAsset={$type:'Rendering.GraphicsSettings',name:graphics.objectName||''};
    let configured=q?.configuredPipelines?.map(i=>pipelines[i]||null);
    function configuredPipelines(){
        if(!configured){
            const set=new Set();
            if(fallback)set.add(fallback);
            for(const level of levels)if(level.renderPipeline)set.add(level.renderPipeline);
            configured=Array.from(set);
        }
        // Unity returns a new array. The assets it contains retain identity.
        return configured.slice();
    }
    function pipelineLights(){
        // URP establishes these globals inside the rendering context,
        // after beginContextRendering and before submitting the cameras.
        if(!q?.graphics||active()?.mainLightRenderingMode===undefined)return;
        graphics.lightsUseLinearIntensity=q.activeColorSpace===1;
        graphics.lightsUseColorTemperature=true;
    }
    // A newly active URP asset owns the SRP batcher setting. Keep the
    // explicit graphics switch for renderers without such an option.
    function activate(){
        batch=active()?.useSRPBatcher??q?.batch??false;
    }
    // A standalone SRP initializes the batcher on its first context.
    // Projects without SRP callbacks carry a snapshot of the active settings.
    let pendingPipeline=!!S.doc.pipelineHooks&&active()?.useSRPBatcher!==undefined;
    if(pendingPipeline)batch=false;
    else activate();
    function beginPipeline(){
        if(pendingPipeline){pendingPipeline=false;activate()}
    }
    const flagOrValue=value=>typeof value==='boolean'?+value:value??0;
    function quality(type,name,x,args){
        const [a]=args;
        let key=name.slice(4);
        const write=name.startsWith('set_');
        if(type==='TextureMipmapLimitGroups'){
            if(name==='GetGroups')return groups.slice();
            if(name==='HasGroup')return +(groups.indexOf(a)>=0);
            throw S.exception('Unsupported texture mipmap limit operation '+name);
        }
        if(type==='Rendering.GraphicsSettings'){
            if(key==='transparencySortAxis'||key==='transparencySortMode'){
                const sort=S.cameras.sorting;
                if(key==='transparencySortMode'){
                    if(!write)return sort.mode??0;
                    sort.mode=a;
                }else{
                    if(!write)return M.vec(sort.axis||[0,0,1]);
                    sort.axis=M.ar(a);
                }
                return;
            }
            if(name==='get_currentRenderPipeline')return active();
            if(name==='get_isScriptableRenderPipelineEnabled')return +!!active();
            if(name==='get_currentRenderPipelineAssetType')return active()?.$type??null;
            if(name==='get_allConfiguredRenderPipelines')return configuredPipelines();
            if(name==='GetGraphicsSettings')return graphicsAsset;
            if(key==='useScriptableRenderPipelineBatching'){
                if(!write)return +batch;
                batch=!!a;return;
            }
            if(key==='defaultRenderPipeline'||key==='renderPipelineAsset'){
                if(!write)return fallback;
                if(fallback!==a){
                    fallback=a;configured=null;
                    if(!levels[index]?.renderPipeline)activate();
                }
                return;
            }
            if(!Object.prototype.hasOwnProperty.call(graphics,key))
                throw S.exception('Missing exported graphics setting '+name);
            if(!write)return flagOrValue(graphics[key]);
            graphics[key]=typeof graphics[key]==='boolean'?!!a:key==='defaultRenderingLayerMask'?a>>>0:a;
            return;
        }
        if(type==='Rendering.Universal.UniversalRenderPipeline')return active();
        if(type==='Rendering.Universal.UniversalRenderPipelineAsset'){
            if(!x)throw S.exception('No URP asset is active','System.NullReferenceException');
            if(key==='cascade3Split'||key==='cascade4Split'){
                if(write){x[key]=key==='cascade3Split'?[a.x,a.y]:M.ar(a);return}
                const row=x[key];
                return key==='cascade3Split'?M.v2(...row):M.vec(row);
            }
            if(!write)return flagOrValue(x[key]);
            if(key==='renderScale')x[key]=M.clamp(a,.1,2);
            else if(key==='shadowDistance')x[key]=Math.max(0,a);
            else if(key==='maxAdditionalLightsCount')x[key]=M.clamp(a,0,8);
            else if(key==='shadowDepthBias'||key==='shadowNormalBias')x[key]=M.clamp(a,0,10);
            else if(key==='colorGradingLutSize')x[key]=M.clamp(a,16,65);
            else if(key==='shadowCascadeCount'){
                if(a<1||a>4)throw S.exception('Use one to four shadow cascades','System.ArgumentException');
                x[key]=a;
            }else x[key]=typeof x[key]==='boolean'?!!a:a;
            if(key==='useSRPBatcher'&&x===active())activate();
            return;
        }
        if(name.startsWith('add_')||name.startsWith('remove_'))return event(name,a);
        if(key==='masterTextureLimit')key='globalTextureMipmapLimit';
        if(key==='blendWeights')key='skinWeights';
        const level=levels[index];
        switch(name){
            case 'get_count':return levels.length;
            case 'GetQualitySettings':return settings;
            case 'get_disableSwapChainPreTransform':return +disableSwap;
            case 'set_disableSwapChainPreTransform':disableSwap=!!a;return;
            case 'SetLODSettings':
                level.lodBias=Math.max(.01,a);
                level.maximumLODLevel=Math.max(0,args[1]);
                return;
            case 'GetTextureMipmapLimitSettings':return mipGroup(level,a);
            case 'SetTextureMipmapLimitSettings':return mipGroup(level,a,args[1]);
            case 'get_shadowCascade4Split':return M.vec(level.shadowCascade4Split||[1/15,.2,7/15]);
            case 'set_shadowCascade4Split':level.shadowCascade4Split=M.ar(a);return;
            case 'get_names':return q.names.slice();
            case 'GetQualityLevel':return index;
            case 'get_activeColorSpace':case 'get_desiredColorSpace':return q[key];
            case 'get_maxQueuedFrames':return queued;
            case 'set_maxQueuedFrames':queued=a;return;
            case 'GetRenderPipelineAssetAt':
                if(!levels[a])throw S.exception('index is out of range [0..'+levels.length+'[','System.IndexOutOfRangeException');
                return levels[a].renderPipeline;
            case 'SetQualityLevel':case 'IncreaseLevel':case 'DecreaseLevel':{
                const previous=index;
                index=M.clamp(name==='SetQualityLevel'?a:index+(name==='IncreaseLevel'?1:-1),0,levels.length-1);
                // Reapplying even the active profile restores the Texture
                // overrides. Only a real change raises a profile event.
                if(previous!==index)activate();
                const prior=globalMip;
                globalMip=levels[index]?.globalTextureMipmapLimit??0;
                globalAniso=levels[index]?.anisotropicFiltering??0;
                if(previous!==index&&groups.length||prior!==globalMip)refreshMips();
                if(previous!==index){
                    if(level?.skinWeights!==levels[index]?.skinWeights)S.meshes?.skins?.budget();
                    S.broadcast(events.activeQualityLevelChanged,[previous,index]);
                }
                return;
            }
        }
        if(key==='renderPipeline'){
            if(write){if(level.renderPipeline!==a)configured=null;level.renderPipeline=a;activate();return}
            return level.renderPipeline;
        }
        if(key==='anisotropicFiltering'){
            if(!write)return type==='Texture'?globalAniso:level.anisotropicFiltering??0;
            if(type!=='Texture')level.anisotropicFiltering=a;
            globalAniso=a;
            return;
        }
        if(key==='globalTextureMipmapLimit'||key==='globalMipmapLimit'){
            if(!write)return type==='Texture'?globalMip:level.globalTextureMipmapLimit??0;
            const limit=Math.max(0,a);
            if(type!=='Texture')level.globalTextureMipmapLimit=limit;
            if(globalMip!==limit){globalMip=limit;refreshMips()}
            return;
        }
        if(!write)return flagOrValue(level[key]);
        if(key==='skinWeights'&&level.skinWeights!==a){
            level.skinWeights=a;
            S.meshes?.skins?.budget();
            return;
        }
        if(key==='lodBias')level[key]=Math.max(.01,a);
        else if(key==='maximumLODLevel'||key==='shadowDistance')level[key]=Math.max(0,a);
        else level[key]=typeof level[key]==='boolean'?!!a:a;
    }
    const scale=()=>M.clamp(active()?.renderScale??1,.1,1);

    // Nanoseconds relative to this mount. Subtract the start before
    // storing any counters so timestamps stay within JS integer precision.
    const timing=!!(p.measure||p.sampling||p.intervals||S.adapter.frameWindow);
    const now=S.adapter.nanos||(()=>Date.now()*1e6);
    const origin=timing?now():0;
    const stamp=()=>Math.max(0,Math.round(now()-origin));
    const stages=p.measure?new Map():null;
    function observe(phase,ns){
        let item=stages.get(phase);
        if(!item){item={name:phase,calls:0,ns:0,peak:0};stages.set(phase,item)}
        item.calls++;item.ns+=ns;item.peak=Math.max(item.peak,ns);
    }
    const meters=p.recorders?polyRecorders(M,S,stamp,p.measure?observe:null):null;
    const records=[],samples=new Map(),open=[];
    // Balance overflowed Begin/End pairs without allocating beyond the cap.
    // A stale AutoScope must not end the next sample at the same depth.
    let spill=0,token=0;
    let enabled=!!p.measure,capture=false,start=0,elapsed=0;
    let windowTime=0,windowCount=0,windowBusy=0,windowPeak=0,windowWork=0;
    // Interval n runs from the end of update n-1 to the end of update n.
    // The first completed update is the origin, never a partial interval.
    // Include pauses and loads. Replays can supply any dt to the game.
    let previous=-1,serial=0,chunk=0,chunkTime=0;
    const values=p.measure?[]:null,stream=p.intervals?[]:null;
    const clock=S.adapter.nanos?'ns':'ms';
    // Run observers call this at a known frame boundary. Flushing never
    // resets the clock, serial number or work counted by the application.
    function flushIntervals(){
        if(stream?.length){
            if(S.adapter.log)S.adapter.log('Frame intervals | '+chunk+' '+stream.length+' '+stream.join(' '));
            chunkTime=stream.length=0;
        }
        return serial;
    }
    function delivery(end,spent){
        const bad=!Number.isSafeInteger(end)||!Number.isSafeInteger(start)||end<previous||start>end||start<previous;
        if(bad){
            if(stream&&S.adapter.log)S.adapter.log('Frame intervals | clock fault');
            previous=-1;
            windowTime=windowCount=windowBusy=windowPeak=windowWork=chunkTime=0;
            if(values)values.length=0;
            if(stream)stream.length=0;
            samples.clear();stages?.clear();
            return;
        }
        if(previous<0){
            previous=end;samples.clear();stages?.clear();
            if(stream&&S.adapter.log)S.adapter.log('Frame intervals | begin '+clock);
            return;
        }
        const interval=end-previous;
        previous=end;
        serial++;
        if(stream){
            if(!stream.length)chunk=serial;
            stream.push(interval+':'+(end-start));
            chunkTime+=interval;
            // Keep records below the console line cap on both platforms.
            if(stream.length>=24||chunkTime>=1e9)flushIntervals();
        }
        if(!p.measure)return;
        values.push(interval);
        windowCount++;windowTime+=interval;windowBusy+=spent;
        windowPeak=Math.max(windowPeak,spent);windowWork=Math.max(windowWork,S.lastWork||0);
        if(windowTime>=1e9||windowCount>=240){
            values.sort((a,b)=>a-b);
            const p95=values[Math.ceil(windowCount*.95)-1]/1e6;
            const fps=windowTime?windowCount*1e9/windowTime:0;
            const report={fps,p95,count:windowCount,elapsedNs:windowTime,ms:windowBusy/windowCount,
                peak:windowPeak,work:windowWork,samples:Array.from(samples.values()),stages:Array.from(stages.values())};
            samples.clear();stages.clear();values.length=0;
            windowCount=windowTime=windowBusy=windowPeak=windowWork=0;
            if(report.elapsedNs&&S.adapter.report)S.adapter.report(report);
        }
    }
    function frames(name,count,dst){
        switch(name){
            case 'IsFeatureEnabled':return +timing;
            case 'GetCpuTimerFrequency':return timing?1e9:0;
            case 'GetGpuTimerFrequency':return 0;
            case 'CaptureFrameTimings':capture=timing;return;
            case 'GetLatestTimings':{
                if(!dst)throw S.exception('Provide a FrameTiming array');
                const n=Math.max(0,Math.min(count,dst.length,records.length));
                for(let i=0;i<n;i++)dst[i]={$type:'FrameTiming',$struct:true,...records[i]};
                return n;
            }
        }
    }
    function push(name,auto=false){
        if(!enabled&&!meters)return 0;
        if(open.length>=64){if(!auto)spill++;return 0}
        const marker=meters?.register(name);
        const label=String(name??'').slice(0,96);
        open.push({label,marker,at:stamp(),id:++token});
        return token;
    }
    function pop(){
        if(spill){spill--;return}
        if(!open.length)return;
        completeSample(open.pop());
    }
    function completeSample(sample){
        const ns=Math.max(0,stamp()-sample.at);
        if(meters){
            meters.record(sample.marker,ns);
            if(!meters.sampling(sample.marker))return;
        }
        if(!enabled)return;
        const key=samples.has(sample.label)||samples.size<63?sample.label:'Other';
        const item=samples.get(key)||{name:key,calls:0,ns:0,peak:0};
        item.calls++;item.ns+=ns;item.peak=Math.max(item.peak,ns);
        samples.set(key,item);
    }
    // Command samples begin during submission. A command buffer may be
    // executed more than once, or cleared between two submissions. Keep
    // this stack independent of the C# scope that builds the commands.
    const commandScopes=[];
    let skippedCommands=0;
    function commandSample(begin,argument){
        if(!meters&&!enabled)return;
        if(!begin&&skippedCommands){skippedCommands--;return}
        if(begin&&commandScopes.length===64){skippedCommands++;return}
        const marker=meters?.command(argument);
        const label=marker?.name??(typeof argument==='string'?argument:argument?.label);
        if(!label)return;
        if(begin){
            commandScopes.push({label,marker,at:stamp()});
            return;
        }
        const item=commandScopes[commandScopes.length-1];
        if(!item||item.label!==label||item.marker!==marker)
            throw S.exception('CommandBuffer.EndSample must match its BeginSample','System.InvalidOperationException');
        completeSample(commandScopes.pop());
    }
    function profile(type,name,target,args){
        const x=S.get(target);
        if(type==='Profiling.CustomSampler'&&(name==='Begin'||name==='End')){
            if(name==='End')return pop();
            push(meters.call('Profiling.Sampler','get_name',x,[]));return;
        }
        if(type!=='Profiling.Profiler'&&type!=='Unity.Profiling.ProfilerMarker'&&type!=='Unity.Profiling.ProfilerMarker+AutoScope')
            return meters.call(type,name,target,args);
        switch(name){
            case 'GetAllCategories':case 'GetCategoriesCount':
            case 'IsCategoryEnabled':case 'SetCategoryEnabled':return meters.controls(name,args);
            // There is no Unity player allocator in a standalone Lens.
            // Preserve the unavailable-counter result. Never report a package
            // size or a partial JS heap estimate as the process memory usage.
            case 'GetTotalAllocatedMemoryLong':case 'GetTotalAllocatedMemory':
            case 'GetTotalReservedMemoryLong':case 'GetTotalReservedMemory':
            case 'GetTotalUnusedReservedMemoryLong':case 'GetTotalUnusedReservedMemory':
            case 'GetAllocatedMemoryForGraphicsDriver':case 'GetMonoHeapSize':
            case 'GetMonoHeapSizeLong':case 'GetMonoUsedSize':
            case 'GetMonoUsedSizeLong':case 'GetRuntimeMemorySize':
            case 'GetRuntimeMemorySizeLong':case 'GetTempAllocatorSize':
            case 'get_usedHeapSize':case 'get_usedHeapSizeLong':
                return 0;
            case 'get_supported':return +!!p.measure;
            case 'get_enabled':return +enabled;
            case 'set_enabled':enabled=!!(p.measure&&args[0]);if(!meters)open.length=spill=0;return;
            case '.ctor':{
                const category=args[0]?.$type==='Unity.Profiling.ProfilerCategory'?args[0]:undefined;
                const start=category?1:0,key=args[start];
                const pointer=key?.$ptr||key?.$ref;
                const label=pointer?S.pointers.readString(key,0,args[start+1]):key;
                const value={$type:type,$struct:true,label:label||''};
                if(meters)value.key=meters.register(value.label,category,args[start+(pointer?2:1)]??0).id;
                if(target?.$ref)S.write(target,value);
                else if(x)Object.assign(x,value);
                return value;
            }
            case 'get_Handle':return x?.key??0;
            case 'BeginSample':push(args[0]);return;
            case 'Begin':push(x?.label);return;
            case 'Auto':return {$type:'Unity.Profiling.ProfilerMarker+AutoScope',id:push(x?.label,true)};
            case 'End':case 'EndSample':return pop();
            case 'Dispose':if(!spill&&x?.id&&open[open.length-1]?.id===x.id)pop();return;
        }
    }
    function begin(dt){
        if(timing){start=stamp();elapsed=dt}
        if(S.adapter.links)for(const uri of S.adapter.links.take()){
            current.absoluteURL=uri;
            if(events.deepLinkActivated)S.broadcast(events.deepLinkActivated,[uri]);
        }
        return time.captureDeltaTime||dt;
    }
    function finish(){
        // Lens exposes no GPU or present timestamps. Report only elapsed
        // frame time and the measured bridge interval, including scene sync.
        const end=stamp(),spent=Math.max(0,end-start)/1e6;
        if(capture){
            capture=false;
            if(records.length===32)records.pop();
            const ratio=S.doc.display?scale():1;
            records.unshift({cpuFrameTime:elapsed*1000,cpuMainThreadFrameTime:spent,
                cpuMainThreadPresentWaitTime:0,cpuRenderThreadFrameTime:0,gpuFrameTime:0,
                frameStartTimestamp:start,firstSubmitTimestamp:0,cpuTimePresentCalled:0,cpuTimeFrameComplete:end,
                heightScale:ratio,widthScale:ratio,syncInterval:0});
        }
        open.length=spill=commandScopes.length=skippedCommands=0;
        if(meters)meters.finish(Math.max(0,end-start));
        if(p.measure||p.intervals)delivery(end,spent);
        // The optional overlay and raw stream use the same end-of-update boundary.
        if(S.adapter.frameWindow?.update(origin+end))flushIntervals();
    }
    return {register,application,device,quality,mipLimit,scale,beginPipeline,pipelineLights,graphics,profile,commandSample,meters,frames,begin,log,close,flushIntervals,finish:timing?finish:null,
        shadowRange(directional){
            const pipeline=active(),level=levels[index];
            if(!level)return;
            if(!pipeline)return level.shadows===0?0:level.shadowDistance;
            if((directional?pipeline.supportsMainLightShadows:pipeline.supportsAdditionalLightShadows)===false)return 0;
            return pipeline.shadowDistance;
        },
        get pipeline(){return q?active():undefined},
        get rendererSorting(){return q?active()?.rendererSorting||null:undefined},
        get level(){return levels[index]},get quit(){return quitting},debug:!!p.measure,
        focus(value){if(events.focusChanged)S.broadcast(events.focusChanged,[+value])},
        before(){for(let i=0;i<beforeRender.length;i++)S.broadcast(beforeRender[i].fn,[])}};
}

function polyFrameMeter(child,log,remember){
    const view=child(script.getSceneObject(),'PolySpecs frame timings');
    remember(view);
    view.getTransform().setLocalPosition(new vec3(0,11,-53));
    const value=view.createComponent('Component.Text');
    value.size=22;value.twoSided=true;value.depthTest=false;value.setRenderOrder(1000002);
    value.horizontalAlignment=HorizontalAlignment.Center;value.verticalAlignment=VerticalAlignment.Center;
    value.text='Measuring frame time…';
    let last=0;
    return function(report){
        value.text=report.fps.toFixed(1)+' fps   /   '+report.p95.toFixed(1)+' ms p95   /   '+report.ms.toFixed(1)+' ms tick';
        const top=report.samples.sort((a,b)=>b.ns-a.ns).slice(0,4);
        if(last++%5!==0)return;
        // These are inclusive per-phase spans. A UI handler can run inside
        // Update, so adding the columns would double count nested calls.
        if(report.stages?.length)log('CPU phases | '+report.count+' frames | ms per frame / peak call | '+
            report.stages.map(a=>a.name+' '+(a.ns/(1e6*report.count)).toFixed(2)+'/'+(a.peak/1e6).toFixed(2)).join(' | '));
        log('Frame meter | '+value.text+' | '+report.peak.toFixed(1)+' ms peak | '+report.work+' steps peak'+
            top.map(a=>' | '+a.name+' x'+a.calls+' '+(a.ns/1e6).toFixed(2)+' ms total').join(''));
    };
}
