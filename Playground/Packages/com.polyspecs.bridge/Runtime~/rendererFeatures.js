// URP scripts execute on the Unity-shaped camera and explicit game targets.
// Resource plans are per camera. The physical viewer is never a source.
function polyRendererFeatures(M,S){
    const {copy,ar,color,v,q}=M;
    const visibility=S.doc.cullingResults?polyCullingResults(M,S):null;
    let cullSequence=0;
    const U='Rendering.Universal.',R='Rendering.',G='Rendering.RenderGraphModule.';
    const idType=R+'RenderTargetIdentifier',handleType=R+'RTHandle';
    const known=new Set(['ScriptableRenderer','ScriptableRenderPass','ScriptableRendererFeature','ScriptableRenderPass2D','ScriptableRendererFeature2D','CameraData',
        'RenderingData','RenderingUtils','TextureXR','ShaderTagId','RTHandle','RTHandles','RTHandleSystem','RTHandleAllocInfo','RTHandleProperties','CoreUtils','Blitter',
        'RenderQueueRange','SortingLayerRange','FilteringSettings','DrawingSettings','SortingSettings','RendererList',
        'RenderStateBlock','StencilState','DepthState','RenderTargetBlendState','BlendState','RasterState','StencilStateData',
        'RendererListParams','CommandBufferHelpers','IBaseCommandBuffer','IRasterCommandBuffer','IComputeCommandBuffer','IUnsafeCommandBuffer','ComputeCommandBuffer','UnsafeCommandBuffer','RasterCommandBuffer','ContextContainer','UniversalCameraData','UniversalRenderingData',
        'UniversalResourceData','UniversalRenderer','CullContextData','ScriptableCullingParameters','CameraProperties','CullingResults','ShadowSplitData']);
    const handles=type=>type.startsWith(G)||type.startsWith(R)&&known.has(type.slice(type.lastIndexOf('.')+1));
    // Render-state structs have distinct zero, optional-argument constructor
    // and defaultValue semantics. Nested fields are copied by value.
    const stateFields={
        DepthState:{writeEnabled:1,compareFunction:2},
        StencilState:{enabled:1,readMask:255,writeMask:255,
            compareFunctionFront:8,passOperationFront:0,failOperationFront:0,zFailOperationFront:0,
            compareFunctionBack:8,passOperationBack:0,failOperationBack:0,zFailOperationBack:0},
        RasterState:{cullingMode:2,offsetUnits:0,offsetFactor:0,depthClip:1,conservative:0},
        RenderTargetBlendState:{writeMask:15,sourceColorBlendMode:1,destinationColorBlendMode:0,
            sourceAlphaBlendMode:1,destinationAlphaBlendMode:0,colorBlendOperation:0,alphaBlendOperation:0},
        BlendState:{separateMRTBlendStates:0,alphaToMask:0},
        RenderStateBlock:{mask:0,blendState:'BlendState',rasterState:'RasterState',
            depthState:'DepthState',stencilState:'StencilState',stencilReference:0}
    };
    for(let i=0;i<8;i++)stateFields.BlendState['blendState'+i]='RenderTargetBlendState';
    function newState(k,init,args=[]){
        const result={$type:R+k,$struct:true},fields=stateFields[k];
        let i=0;
        for(const key of Object.keys(fields)){
            const value=fields[key];
            if(typeof value==='string')result[key]=newState(value,init);
            else{
                const j=k==='StencilState'&&args.length===7&&i>=7?i-4:i;
                result[key]=init?args[j]??value:0;
            }
            ++i;
        }
        return result;
    }
    function stateEqual(x,y){
        if(x===y)return true;
        if(!x||!y||x.$type!==y.$type)return false;
        for(const k of Object.keys(stateFields[x.$type.slice(R.length)])){
            if(typeof x[k]==='number'?x[k]!==y[k]:!stateEqual(x[k],y[k]))return false;
        }
        return true;
    }
    function stateHash(x){
        let h=0;
        const type=x.$type.slice(R.length);
        const keys=type==='RenderStateBlock'?['blendState','rasterState','depthState','stencilState','stencilReference','mask']:
            type==='BlendState'?['blendState0','blendState1','blendState2','blendState3','blendState4','blendState5','blendState6','blendState7',
                'separateMRTBlendStates','alphaToMask']:Object.keys(stateFields[type]);
        for(const k of keys)h=Math.imul(h,397)^(k==='offsetFactor'?M.floatHash(x[k]):typeof x[k]==='number'?x[k]:stateHash(x[k]));
        return h;
    }
    function stateCall(k,name,x,target,args){
        if(name==='.ctor')return set(target,newState(k,true,args));
        if(name==='get_defaultValue')return newState(k,true);
        if(name==='Equals')return +stateEqual(x,args[0]);
        if(name==='GetHashCode')return stateHash(x);
        if(name==='op_Equality'||name==='op_Inequality')return +(stateEqual(args[0],args[1])===(name==='op_Equality'));
        if(k==='StencilState'&&name.startsWith('Set')){
            const prop=name[3].toLowerCase()+name.slice(4);
            x[prop+'Front']=x[prop+'Back']=args[0];return;
        }
        return attribute(name,x,args);
    }
    const zero=type=>{
        const k=type.slice(R.length);
        if(k==='RenderQueueRange')return range(0,0);
        if(k==='SortingLayerRange')return layerRange(0,0);
        if(k==='FilteringSettings')return renderingValue(k,{renderQueueRange:range(0,0),layerMask:0,
            renderingLayerMask:0,batchLayerMask:0,excludeMotionVectorObjects:0,
            forceAllMotionVectorObjects:0,sortingLayerRange:layerRange(0,0)});
        if(k==='SortingSettings')return sortDefaults();
        if(k==='DrawingSettings')return drawing(null,sortDefaults(),false);
        if(type===G+'BufferDesc')return {$type:type,$struct:true,count:0,stride:0,target:0,usageFlags:0,name:null};
        if(type===R+'RTHandleProperties')return handleProperties();
        if(type===R+'RTHandleAllocInfo')return allocationInfo(null,false);
        if(Object.prototype.hasOwnProperty.call(stateFields,k))return newState(k,false);
        return {$type:type,$struct:true};
    };
    const fail=msg=>{throw S.exception('URP: '+msg)};
    const renderers=new Map(),frames=[],plans=new Map(),copies=new Map();
    const options=S.doc.featureSets||[];
    // A script can edit a shared material in Awake, before the first
    // camera or even the first renderer is created. Index every use now.
    const screenMaterials=new Map();
    for(const features of options)for(const config of features){
        if(config?.screenPass===undefined||config.material?.materialId==null)continue;
        const id=config.material.materialId;
        let uses=screenMaterials.get(id);
        if(!uses)screenMaterials.set(id,uses=[]);
        uses.push(config);
    }
    const hook=(o,key)=>S.doc.types?.[o.$type]?.['$'+key];
    function invoke(o,key,...args){
        const id=hook(o,key);
        if(id!==undefined)return S.run(id,[o,...args]);
    }
    function pipelineFeature(config){
        if(config.screenPass!==undefined){
            const material=S.visual.asset(config.material);
            const range=config.range;
            if(range)material.values['@'+range.name]??=range.initial;
            // The material is shared. The measured response and its cache
            // belong to this pass, as a shader can have several entry points.
            return {$type:U+'FullScreenPassRendererFeature',config,renderPassEvent:config.event,material,
                response:config.uniformPass?material:{$grade:config.grade,$range:range,values:material.values}};
        }
        return {$type:U+'RenderObjects',config,renderPassEvent:config.event,
            overrideMaterial:config.material?S.visual.asset(config.material):null,
            overrideShader:config.shader?S.visual.referenceShader(config.shader):null};
    }
    function objectPass(p,f,color){
        const c=p.config,n=f.camera;
        const settings=filter(c.transparent?range(2501,5000):range(0,2500),c.layers);
        const draw={tags:c.tags.map(name=>({name})),overrideMaterial:p.overrideMaterial,overrideShader:p.overrideShader,
            sortingSettings:{criteria:c.transparent?23:27}};
        // Cull using the original camera. In URP this happens before a
        // pass can replace the view/projection for drawing its renderer list.
        const list=rendererList({cullingResults:f.data.cullResults,drawSettings:draw,
            filteringSettings:settings,stateBlock:c.state});
        // Render Objects is always an additional pass, even without a
        // material override. A repeated draw must not filter the scene.
        list.commands=true;
        const state={camera:n,graph:true};
        if(c.view){
            const v=c.view,projection=n.projection;
            const matrix=copy(S.cameras.call('get_worldToCameraMatrix',n,[]));
            for(let i=0;i<4;i++)matrix['m'+i+'3']+=v.offset[i];
            state.matrix=matrix;
            state.project=S.cameras.matrixCall('Perspective',null,[v.fov,f.panel.width/f.panel.height,projection.near,projection.far]);
            f.passView=v.restore?null:{matrix,project:state.project};
        }else if(f.passView)Object.assign(state,f.passView);
        const dst=f.target;
        f.target=color;
        try{
            drawList(list,color,{$graphCommand:true,frame:f,state});
        }finally{f.target=dst}
    }
    function initialize(){
        const seen=new Set();
        for(const indices of options)for(const id of indices){
            if(typeof id!=='number')continue;
            const f=S.assets[id];
            if(!f||seen.has(f))continue;
            seen.add(f);f.$feature=true;
            invoke(f,'Create');
        }
    }
    // Preserve renderer identity for cameras sharing an asset, including
    // empty feature lists. Missing indices select the asset's default.
    function settings(index){
        const data=S.doc.renderers;
        return data?.[index]||data?.[S.doc.defaultRenderer];
    }
    function byIndex(index,camera){
        const row=settings(index);
        const list=row?row.featureSet:camera?.raw.featureSet;
        const key=row?'renderer'+row.id:list??-1;
        let obj=renderers.get(key);
        if(!obj){
            const features=(options[list]||[]).map(id=>typeof id==='number'?S.assets[id]:pipelineFeature(id));
            obj={$type:U+'ScriptableRenderer',features,waiting:[],contextPools:[],twoD:!!(row||camera?.raw)?.renderer2D};
            renderers.set(key,obj);
        }
        return obj;
    }
    function renderer(n){
        return byIndex(n.universal?.rendererIndex??n.raw.universal?.rendererIndex,n);
    }
    function current(){
        if(!frames.length)fail('This operation needs an active camera');
        return frames[frames.length-1];
    }
    function enqueue(owner,pass){
        if(!pass)return;
        const active=frames[frames.length-1],queue=active?.renderer===owner?active.passes:owner.waiting;
        if(queue.length>=64)fail('At most 64 passes per camera');
        if(active?.renderer===owner&&active.sorted)fail('Enqueue passes before camera setup');
        queue.push(pass);
    }
    function beginPipeline(){
        if(!shared.initialized){
            shared.maximum=M.v2(S.screen.width,Math.max(1,Math.round(S.screen.width/(S.doc.aspect||1.5))));
            shared.initialized=true;
        }
    }
    function begin(){
        for(const [id,t] of published){
            if(S.visual.shaderValue('GetGlobalTexture',id)===t)S.visual.shaderValue('SetGlobalTexture',id,null);
        }
        trim();
        used=0;published.clear();plans.clear();copies.clear();
        if(stale.size)expirePool();
        if(trackMotion)rememberPoses();
    }
    function output(n,info){
        const plan=plans.get(n);
        return plan?{...info,...plan}:info;
    }
    function append(list){
        trim();
        for(const [dest,entry] of copies){
            if(dest.$dead||!dest.created)continue;
            const {camera,data}=entry;
            const info={...camera.projection,...data,aspect:dest.width/dest.height,target:dest.id};
            const pose=data.customView?S.cameras.motion({projection:info}):S.cameras.motion(camera);
            list.push({n:camera,info,pose,featureCopy:true,detail:camera.detail});
        }
    }
    const descriptorType=G+'TextureDesc';
    const depths=S.doc.targets?.depth||[[0,0,0],[16,16,90],[24,24,92],[32,32,94]];
    const depthBits=d=>depths.find(row=>row[2]===d.format)?.[1]||0;
    function graphDescriptor(args){
        let [a,b,c,d]=args;
        a=S.get(a);
        if(a?.$type===descriptorType)return copy(a);
        const image=a?.target?a:null;
        if(image)a=S.targets.describe(image);
        // These are public Unity fields. Keep scale, dimensions and format
        // independent on value copies even when a custom pass edits them.
        const desc={...zero(descriptorType),sizeMode:0,width:0,height:0,scale:M.v2(),slices:1,dimension:2,
            format:0,filterMode:0,wrapMode:0,msaaSamples:1,clearBuffer:false,clearColor:color(0,0,0,0),
            enableRandomWrite:false,bindTextureMS:false,useMipMap:false,useDynamicScale:false};
        if(a?.$type==='RenderTextureDescriptor'){
            return Object.assign(desc,{width:a.width,height:a.height,dimension:a.dimension,slices:a.volumeDepth,
                format:a.depthStencilFormat||a.graphicsFormat,scale:M.v2(1,1),
                filterMode:image?.filter??1,wrapMode:image?.wrap??1,anisoLevel:image?.anisoLevel??1,
                mipMapBias:image?.mipMapBias??0,memoryless:a.memoryless??0,vrUsage:a.vrUsage??0,
                enableShadingRate:!!a.enableShadingRate,isShadowMap:(a.shadowSamplingMode??2)!==2,
                name:'UnNamedFromRenderTextureDescriptor',
                useMipMap:a.useMipMap,autoGenerateMips:a.autoGenerateMips,bindTextureMS:a.bindMS,
                msaaSamples:a.msaaSamples,enableRandomWrite:a.enableRandomWrite,useDynamicScale:a.useDynamicScale,
                clearBuffer:true,clearColor:color(0,0,0,1),disableFallBackToImportedTexture:true});
        }
        if(typeof a==='number'?d:c){desc.dimension=5;desc.slices=S.xrSlices??1}
        if(Number.isInteger(a)&&Number.isInteger(b))return Object.assign(desc,{width:a,height:b,useDynamicScale:!!c});
        if(a?.x!==undefined&&a?.y!==undefined)return Object.assign(desc,{sizeMode:1,scale:copy(a),useDynamicScale:!!b});
        if(a&&(a.id!==undefined||a.$delegate||typeof a==='function'))
            return Object.assign(desc,{sizeMode:2,func:a,useDynamicScale:!!b});
        fail('Use pixel dimensions, scale or a texture descriptor');
    }
    function dimensions(desc){
        if(!desc.sizeMode)return M.v2(desc.width,desc.height);
        if(desc.sizeMode!==1&&desc.sizeMode!==2)fail('Unknown render graph size mode');
        const view=frames.length&&current().view.cameraTargetDescriptor;
        const size=view?M.v2(view.width,view.height):shared.maximum;
        return handleDimensions({useScaling:true,scaleFactor:desc.scale,scaleFunc:desc.sizeMode===2?desc.func:null},size);
    }
    function graphAttributes(name,x,target,args){
        switch(name){
            case '.ctor':return set(target,graphDescriptor(args));
            case 'get_depthBufferBits':return depthBits(x);
            case 'set_depthBufferBits':
                if(!args[0]&&!depthBits(x))return;
                x.format=depths.find(row=>row[0]>=args[0])?.[2]??fail('Unsupported depth format');return;
            case 'set_colorFormat':x.format=args[0];return;
            case 'get_colorFormat':return depthBits(x)?0:x.format;
            case 'CalculateFinalDimensions':return dimensions(x);
        }
        fail(name);
    }
    // Each RTHandleSystem tracks the largest allocation separately from the
    // viewport. Effects can retain references to the same RT across a resize.
    const poolType=R+'RTHandleSystem',allocType=R+'RTHandleAllocInfo',propsType=R+'RTHandleProperties';
    function handleProperties(){
        return {$type:propsType,$struct:true,previousViewportSize:M.v2(),previousRenderTargetSize:M.v2(),
            currentViewportSize:M.v2(),currentRenderTargetSize:M.v2(),rtHandleScale:q(0,0,0,0)};
    }
    function allocationInfo(name,init){
        return {$type:allocType,$struct:true,slices:+init,format:init?8:0,filterMode:0,
            wrapModeU:0,wrapModeV:0,wrapModeW:0,dimension:init?2:0,enableRandomWrite:0,
            useMipMap:0,autoGenerateMips:+init,isShadowMap:0,anisoLevel:+init,mipMapBias:0,
            msaaSamples:+init,bindTextureMS:0,useDynamicScale:0,useDynamicScaleExplicit:0,
            memoryless:0,vrUsage:0,enableShadingRate:0,name:init?name:null};
    }
    function newPool(){
        return {$type:poolType,maximum:M.v2(1,1),properties:handleProperties(),automatic:new Set()};
    }
    const shared=newPool();
    function scaled(h,size){
        if(h.scaleFunc)return copy(S.broadcast(h.scaleFunc,[copy(size)]));
        if(!h.useScaling)return copy(size);
        return M.v2(M.round(Math.fround(h.scaleFactor.x*size.x)),M.round(Math.fround(h.scaleFactor.y*size.y)));
    }
    function handleDimensions(h,size){
        const p=scaled(h,size);
        return M.v2(Math.max(1,p.x),Math.max(1,p.y));
    }
    function setReference(pool,width,height,reset=false,shrink=false){
        width=Math.max(1,width);height=Math.max(1,height);
        const before=pool.maximum,p=pool.properties,prior=p.currentViewportSize;
        const base=shrink?M.v2(width,height):before;
        const maximum=M.v2(Math.max(width,base.x),Math.max(height,base.y));
        if(reset||width>base.x||height>base.y){
            const changes=[];
            for(const h of pool.automatic){
                const size=handleDimensions(h,maximum);
                changes.push({t:h.rt,width:size.x,height:size.y});
            }
            // Validate every requested target and the combined pool budget
            // before dropping a single attachment from the previous frame.
            // An unused scaled cache entry must not make an otherwise
            // valid resolution change exceed the Lens allocation budget.
            if(stale.size&&changes.length){
                let extra=0;
                for(const c of changes)extra+=c.width*c.height-(c.t.sizeInPixels||0);
                if(extra>S.targets.available){
                    trimPool();
                    for(let i=changes.length-1;i>=0;i--)if(changes[i].t.$dead)changes.splice(i,1);
                }
            }
            if(changes.length)S.targets.resizeAll(changes);
            for(const h of pool.automatic)h.referenceSize=copy(maximum);
        }
        pool.maximum=maximum;
        p.previousViewportSize=prior.x?prior:M.v2(width,height);
        p.previousRenderTargetSize=prior.x?p.currentRenderTargetSize:copy(maximum);
        p.currentViewportSize=M.v2(width,height);p.currentRenderTargetSize=copy(maximum);
        const last=prior.x?base:maximum;
        p.rtHandleScale=q(width/maximum.x,height/maximum.y,p.previousViewportSize.x/last.x,p.previousViewportSize.y/last.y);
    }
    function handle(t,owner=false,name='',camera=null,pool=shared){
        const id=zero(idType);
        if(t)id.texture=t;
        else id.builtin=2;
        return {$type:handleType,serial:++serial,rt:t,name:name||t?.name||'',nameID:id,owner,camera,pool,
            externalTexture:null,useScaling:false,referenceSize:M.v2(),scaleFactor:M.v2()};
    }
    function release(h){
        if(!h||h.released||h.camera)return;
        stale.delete(h);
        h.pool?.automatic.delete(h);
        if(h.owner)S.targets.release(h.rt,true);
        copies.delete(h.rt);h.rt=null;h.externalTexture=null;h.released=true;
    }
    function allocate(d,settings={},pool=shared){
        if(d.msaaSamples>1||d.dimension!==2&&d.dimension!==5||d.volumeDepth!==1||
           d.memoryless||d.enableShadingRate||settings.isShadowMap||d.bindMS)
            fail('RTHandles need a single-sample 2D color target');
        const t=S.targets.call('RenderTexture','.ctor',null,[d]);
        t.name=settings.name??'Pass target';
        t.filter=settings.filterMode??0;t.wrap=settings.wrapMode??1;
        for(const k of ['wrapModeU','wrapModeV','wrapModeW'])if(settings[k]!==undefined)t['wrap'+k.slice(-1)]=settings[k];
        t.anisoLevel=settings.anisoLevel??1;t.mipMapBias=settings.mipMapBias??0;
        try{S.targets.create(t)}catch(e){S.targets.release(t,true);throw e}
        const h=handle(t,true,t.name,null,pool);
        h.referenceSize=M.v2(t.width,t.height);
        if(settings.scaleFactor||settings.scaleFunc){
            h.useScaling=true;
            h.scaleFactor=copy(settings.scaleFactor)||M.v2();
            h.scaleFunc=settings.scaleFunc;
            pool.automatic.add(h);
        }
        return h;
    }
    const unpack=(names,args)=>Object.fromEntries((names||'').split(' ').map((n,i)=>[n,S.get(args[i])]));
    function allocation(pool,o,args){
        const provided=args.map(S.get).find(p=>p?.$type==='RenderTextureDescriptor');
        const d=provided?copy(provided):S.targets.descriptor([o.width,o.height,0,o.depthBufferBits??0]);
        if(o.info)Object.assign(o,o.info);
        if(o.scaleFactor||o.scaleFunc){
            const size=handleDimensions({...o,useScaling:true},pool.maximum);
            d.width=size.x;d.height=size.y;
        }
        if(!provided){
            const format=o.colorFormat??o.format;
            if(format)S.targets.call('RenderTextureDescriptor','set_graphicsFormat',d,[format]);
            for(const k of ['enableRandomWrite','msaaSamples','dimension','useMipMap','autoGenerateMips','useDynamicScale',
                'useDynamicScaleExplicit','memoryless','enableShadingRate','vrUsage'])if(o[k]!==undefined)d[k]=o[k];
            if(o.slices!==undefined)d.volumeDepth=o.slices;
            if(o.bindTextureMS!==undefined)d.bindMS=o.bindTextureMS;
        }
        return d;
    }
    // URP keeps recently replaced handles available across passes. Match on
    // descriptor values rather than a hash alone. The key is based on the
    // requested sizing policy, including when a handle changes policies.
    const stale=new Map();
    let capacity=32,serial=0;
    // Never evict the caller's live target to fund an allocation that
    // cannot fit even after the entire cache has been reclaimed.
    let replacing=null;
    function trimPool(pixels=Infinity){
        if(pixels!==Infinity){
            let available=0;
            for(const h of stale.keys())available+=h.rt?.sizeInPixels||0;
            if(replacing&&!stale.has(replacing))available+=replacing.rt?.sizeInPixels||0;
            if(available<pixels)return;
        }
        for(const h of stale.keys()){
            if(pixels<=0)break;
            const size=h.owner?h.rt?.sizeInPixels||0:0;
            release(h);
            pixels-=size;
        }
        if(pixels>0&&pixels!==Infinity&&replacing&&!replacing.released)release(replacing);
    }
    function expirePool(){
        const frame=S.time.frameCount;
        for(const [h,entry]of stale)if(entry.frame+3<frame||h.rt?.$dead||!h.rt?.created)release(h);
    }
    function poolKey(mode,d,o,bias,name){
        return [mode,mode?0:d.width,mode?0:d.height,d.depthStencilFormat||d.graphicsFormat,d.dimension,d.volumeDepth,
            +!!d.enableRandomWrite,+!!d.enableShadingRate,+!!d.useMipMap,+!!d.autoGenerateMips,
            +(d.shadowSamplingMode!==undefined&&d.shadowSamplingMode!==2),d.msaaSamples,+!!d.bindMS,
            +!!d.useDynamicScale,+!!d.useDynamicScaleExplicit,d.memoryless||0,
            o.filterMode??0,o.wrapMode??1,o.anisoLevel??1,bias||0,name??''].join('|');
    }
    function liveKey(h,mode,compare=false){
        const t=h.rt;
        return poolKey(mode,S.targets.describe(t),{filterMode:t.filter,wrapMode:t.wrap,anisoLevel:t.anisoLevel},
            t.mipMapBias,mode&&!compare?'':h.name);
    }
    function reclaim(key){
        let choice=null;
        for(const [h,entry]of stale){
            if(entry.key!==key||choice&&choice.serial>h.serial)continue;
            if(!h.released&&h.rt?.created&&!h.rt.$dead)choice=h;
        }
        if(choice)stale.delete(choice);
        return choice;
    }
    function reallocate(args,names){
        const old=S.get(args[0]),o=unpack(names,args),t=old?.rt;
        const desc=o.descriptor,graph=desc?.$type===descriptorType;
        const mode=o.scaleFunc?2:o.scaleFactor?1:0;
        if(graph){
            const name=o.name;
            Object.assign(o,desc,{name});
        }
        // A scale callback can have side effects. Evaluating it is part of
        // allocating or resizing a texture, never just checking its policy.
        const d=mode?copy(desc):allocation(shared,o,args);
        // RenderingUtils 17.7 compares a zero bias for RT descriptors,
        // and an empty name for scaled allocations. The original options
        // still apply to the texture when allocating a new handle.
        const key=poolKey(mode,d,o,graph?o.mipMapBias:0,mode?'':o.name);
        const sameScaling=old&&!!mode===!!old.useScaling&&
            (!o.scaleFunc||!!old.scaleFunc)&&(!o.scaleFactor||
                (old.scaleFactor.x-o.scaleFactor.x)**2+(old.scaleFactor.y-o.scaleFactor.y)**2<1e-10);
        if(t&&t.created&&sameScaling&&liveKey(old,mode,true)===key)return 0;
        const retain=t?.created&&!t.$dead&&old.owner&&!old.camera&&old.pool===shared;
        if(retain&&stale.size<capacity)
            stale.set(old,{frame:S.time.frameCount,key:liveKey(old,mode)});
        try{
            let next=reclaim(key);
            if(!next){
                if(mode){
                    const size=handleDimensions({...o,useScaling:true},shared.maximum);
                    d.width=size.x;d.height=size.y;
                }
                replacing=retain?old:null;
                try{next=allocate(d,o)}finally{replacing=null}
            }
            if(old!==next&&!stale.has(old))release(old);
            S.write(args[0],next);
        }catch(e){stale.delete(old);throw e}
        return 1;
    }
    function texture(h,frame){
        if(!h)fail('Missing texture handle');
        if(h.graph&&h.graph!==frame.graph?.graph)fail('Expired graph texture');
        if(frame.graph)frame.graph.checkImage(h.rt||h.texture||h);
        if(h.$type===handleType){
            if(h.released||h.rt?.$dead)fail('Released RTHandle');
            if(h.depth)fail('Depth is an attachment only');
            if(h.camera&&h.camera!==frame.camera)fail('Stale camera color');
            if(h.rt?.graph&&h.rt.graph!==frame.graph?.graph)fail('Expired graph RTHandle');
            if(h.rt)return h.rt;
            if(h.externalTexture)return h.externalTexture;
            if(h.camera)return frame.panel;
            if(h.external)return texture(h.nameID,frame);
        }
        if(h.$type===idType&&h.builtin===2)return frame.color.rt||frame.panel;
        if(h.$type===idType){
            if(h.texture?.graph&&h.texture.graph!==frame.graph?.graph)fail('Expired graph identifier');
            return S.commands.texture(h,frame.camera);
        }
        if(h.$type===G+'TextureHandle')return frame.graph.resolve(h);
        return h;
    }
    function open(camera,base,last){
        const owner=renderer(camera),cam=camera.components.Camera;
        const target=S.visual.texture(base.projection.target);
        const descriptor=target?S.targets.describe(target):S.targets.descriptor([S.screen.width,
            Math.round(S.screen.width/(base.projection.aspect||S.doc.aspect||1.5)),7,24]);
        const panel=target||{$type:'RenderTexture',virtual:true,width:descriptor.width,height:descriptor.height,sRGB:!!S.doc.targets?.linear};
        const rect=camera.projection.rect,mode=camera.projection.cameraType??1;
        const view={$type:U+'CameraData',camera:cam,cameraType:camera.projection.cameraType??1,
            renderer:owner,targetTexture:target||null,cameraTargetDescriptor:descriptor,
            worldSpaceCameraPos:copy(S.cameras.motion(camera).p),isGameCamera:mode===1,
            isDefaultViewport:!rect||rect[0]===0&&rect[1]===0&&rect[2]===1&&rect[3]===1,
            volumeLayerMask:camera.universal?.volumeLayerMask??1,
            volumeTrigger:camera.universal?.volumeTrigger||camera.components.Transform,
            antialiasing:camera.universal?.antialiasing??0,
            antialiasingQuality:camera.universal?.antialiasingQuality??2,
            clearDepth:camera.universal?.clearDepth!==false,renderType:camera.universal?.renderType||0,
            isSceneViewCamera:mode===2,isPreviewCamera:mode===4,renderScale:S.host?.scale()??1,
            defaultOpaqueSortFlags:59,isHdrEnabled:!!(base.projection.allowHDR??true)&&!!S.doc.urp?.supportsHDR,
            postProcessEnabled:!!camera.universal?.renderPostProcessing,
            requiresDepthTexture:camera.universal?!!S.cameras.extension('get_requiresDepthTexture',camera,[]):!!S.doc.urp?.supportsCameraDepthTexture,
            requiresOpaqueTexture:camera.universal?!!S.cameras.extension('get_requiresColorTexture',camera,[]):!!S.doc.urp?.supportsCameraOpaqueTexture,
            resolveFinalTarget:last};
        const frame={camera,base,last,culls:0,renderer:owner,view,screen:panel,panel,
            color:handle(target||null,false,'Camera color',camera),
            depth:{...handle(null,false,'Camera depth',camera),depth:true},
            data:{$type:U+'RenderingData',cameraData:view,cullResults:{$type:R+'CullingResults',camera},
                supportsDynamicBatching:false,postProcessingEnabled:view.postProcessEnabled,perObjectData:0},
            passes:owner.waiting.splice(0),sorted:false,plans:new Map(),target:panel};
        frames.push(frame);
        plans.delete(camera);
        frame.plans.set(panel,{camera,data:{}});
        frame.data.cullResults.frame=frame;
        frame.data.cullResults.identity=++cullSequence;
        if(visibility){
            const out={};
            parameters(camera,S.ref(out,'result'));
            const found=collect(out.result,frame);
            frame.data.cullResults.records=found.records;
        }
        frame.ref=S.ref(frame,'data');
        if(S.doc.graphPasses){
            const depth=frames.length-1;
            if(!owner.contextPools[depth])owner.contextPools[depth]=new Map();
            frame.graph=polyRenderGraph(M,S,frame,api,owner.contextPools[depth]);
        }
    }
    function runBuffer(fn){
        const f=current(),b=S.commands.bufferPool('Get','PolySpecs render pass');
        try{
            fn(b);
            if(b.records.length)S.commands.execute(b,f.camera);
        }finally{S.commands.bufferPool('Release',b)}
    }
    function active(f){return !f.$dead&&!f.$disposed&&f.m_Active!==false&&f.m_Active!==0}
    function prepare(){
        const f=current(),r=f.renderer;
        const size=f.view.cameraTargetDescriptor;
        setReference(shared,size.width,size.height);
        for(const feature of r.features)if(active(feature))invoke(feature,'OnCameraPreCull',r,S.ref(f.data,'cameraData'));
        for(const feature of r.features)if(active(feature)){
            if(feature.config&&(feature.$type===U+'RenderObjects'||feature.$type===U+'FullScreenPassRendererFeature'))enqueue(r,feature);
            else invoke(feature,'AddRenderPasses',r,f.ref);
        }
        f.sorted=true;
        if(S.doc.renderCompatibility)
            for(const feature of r.features)if(active(feature))invoke(feature,'SetupRenderPasses',r,f.ref);
        // Compatibility setup follows enqueue order. Configure runs after
        // the stable sort, for every pass, before the first Execute.
        if(S.doc.renderCompatibility&&f.passes.length)runBuffer(cmd=>{
            for(const p of f.passes)invoke(p,'OnCameraSetup',cmd,f.ref);
        });
        f.passes.sort((a,b)=>a.renderPassEvent-b.renderPassEvent);
        if(r.twoD){
            // Renderer2D enumerates injection ranges (including custom
            // offsets) in order, retaining queue order inside a range.
            const stages=new Map();
            for(const p of f.passes){
                const e=p.renderPassEvent;
                const point=p.renderPassEvent2D??(e<=450?0:e<=550?900:e<=600?1000:1100);
                if(point<0||point>=1150)continue;
                if(point>=100&&point<=800&&S.sorting&&!S.sorting.lookup('IsValid',null,p.renderPassSortingLayerID))continue;
                stages.set(p,Math.floor(point/100));
            }
            f.stages=stages;
            f.passes=f.passes.filter(p=>stages.has(p)).sort((a,b)=>stages.get(a)-stages.get(b));
        }
        if(S.doc.renderCompatibility&&f.passes.length)runBuffer(cmd=>{
            for(const p of f.passes)invoke(p,'Configure',cmd,copy(f.view.cameraTargetDescriptor));
        });
    }
    function runPass(p){
        const f=current();
        f.event=f.stages?(f.stages.get(p)<8?0:500):p.renderPassEvent;
        if(p.config&&(p.$type===U+'RenderObjects'||p.$type===U+'FullScreenPassRendererFeature')){
            const objects=p.$type===U+'RenderObjects';
            const run=color=>{
                if(objects)return objectPass(p,f,color);
                p.response.values=p.material.values;
                return blit(color,color,p.response);
            };
            if(f.graph&&!S.doc.renderCompatibility)return f.graph.cameraPass(run,objects);
            return run(f.panel);
        }
        if(!S.doc.renderCompatibility){
            if(hook(p,'RecordRenderGraph')!==undefined)invoke(p,'RecordRenderGraph',f.graph.graph,f.graph.container);
            return;
        }
        f.graph?.flush();
        const before=S.targets.active;
        try{
            f.target=texture(p.attachment||f.color,f);
            if(!f.target.virtual)S.targets.select(f.target);
            if(p.clearFlag&1)clear(f.target,p.clearColor);
            invoke(p,'Execute',S.commands.context,f.ref);
            // Compatibility passes finish before URP returns the attachment
            // to its pool or prepares the next pass.
            S.commands.submitContext();
        }finally{
            f.target=f.panel;
            S.targets.select(before?.$dead?null:before);
        }
    }
    function early(f,p){return f.stages?f.stages.get(p)<8:p.renderPassEvent<250}
    function before(){
        const f=current();
        for(const pass of f.passes)if(early(f,pass))runPass(pass);
    }
    function after(){
        const f=current();
        for(const pass of f.passes)if(!early(f,pass))runPass(pass);
        f.graph?.flush();
        f.graph?.resolveColor();
        if(f.passes.length)runBuffer(cmd=>{
            for(const p of f.passes)invoke(p,hook(p,'FrameCleanup')!==undefined?'FrameCleanup':'OnCameraCleanup',cmd);
            if(f.last)for(const p of f.passes)invoke(p,'OnFinishCameraStackRendering',cmd);
        });
        const source=f.plans.get(f.panel);
        if(source&&Object.keys(source.data).length)plans.set(f.camera,source.data);
    }
    function close(n){
        if(!frames.length||current().camera!==n)return;
        try{current().graph?.close()}
        finally{const frame=frames.pop();visibility?.close(frame)}
    }

    // Carry camera colors and their sampling windows on the GPU. A destination
    // texture is another draw of the same view, with its own clear and mask.
    // This never needs pixels from the viewer or a synchronous GPU readback.
    function assign(dest,source){
        const f=current();
        const data={...source.data};
        if(data.featureList)data.featureList=new Set(data.featureList);
        if(data.graphDraws)data.graphDraws=new Set(data.graphDraws);
        if(data.graphViews)data.graphViews=data.graphViews.map(row=>({...row,graphDraws:new Set(row.graphDraws)}));
        const entry={camera:source.camera,data};
        f.plans.set(dest,entry);
        if(dest!==f.panel&&!dest.virtual){
            S.targets.create(dest);copies.set(dest,entry);
        }
    }
    function clear(dest,c,graph=false){
        if(!c)fail('Missing clear color');
        const f=current();
        if(graph||dest===f.panel||dest.virtual||f.plans.has(dest)){
            assign(dest,{camera:f.camera,data:{clear:ar(S.targets.encodeClear(dest,c)),clearFlags:2,color:true,
                featureList:f.event<250?null:new Set()}});
        }else{
            const old=S.targets.active;
            try{S.targets.select(dest);S.targets.clear(true,true,c)}
            finally{S.targets.select(old)}
        }
    }
    function clearCommand(args,param){
        if(!frames.length)return false;
        const f=current(),dst=S.targets.active||f.target;
        if(!f.plans.has(dst))return false;
        if(args[1]&&!(param||'').endsWith('RTClearFlags'))clear(dst,args[2]);
        else if((param||'').endsWith('RTClearFlags')&&(args[0]&1))clear(dst,args[1]);
        return true;
    }
    // Fuse color-only transfers into one GPU resolve. Independent RGBA
    // channels, including the constant term, remain in Unity's working space.
    // Fold an affine grade into a quadratic pass. A neighborhood must
    // act on the original pixels because per-channel taps need not commute
    // with the channel mixing of an earlier grade.
    function compose(first,next){
        if(!first)return next;
        if(next.length>60)fail('A neighborhood filter must be the first color transform');
        if(first.length>20&&next.length>20)fail('Use one quadratic color transform per camera chain');
        const result=new Array(Math.max(first.length,next.length)).fill(0);
        for(let r=0;r<20;r+=5){
            for(let c=0;c<5;c++){
                let sum=c===4?next[r+4]:0;
                for(let i=0;i<4;i++)sum+=next[r+i]*first[i*5+c];
                result[r+c]=sum;
            }
        }
        if(first.length>20){
            // The second (affine) matrix mixes every output coefficient.
            for(let i=20;i<60;i+=4)for(let r=0;r<4;r++)for(let c=0;c<4;c++)
                result[i+r]+=next[5*r+c]*first[i+c];
            for(let i=60;i<first.length;i++)result[i]=first[i];
        }else if(next.length>20){
            // Expand each product of two affine rows including their biases.
            let pair=20;
            for(let a=0;a<4;a++)for(let b=a;b<4;b++){
                const x=5*a,y=5*b;
                for(let r=0;r<4;r++){
                    const w=next[pair++];
                    if(!w)continue;
                    result[r*5+4]+=w*first[x+4]*first[y+4];
                    let term=20+r;
                    for(let i=0;i<4;i++){
                        result[r*5+i]+=w*(first[x+i]*first[y+4]+first[x+4]*first[y+i]);
                        for(let j=i;j<4;j++){
                            result[term]+=w*(first[x+i]*first[y+j]+(i===j?0:first[x+j]*first[y+i]));
                            term+=4;
                        }
                    }
                }
            }
        }
        return result;
    }
    function initColor(m,x,id){
        const builtin=x.$unlitBlit||S.doc.unlitBlits?.[id];
        if(builtin)m.$unlitBlit=builtin;
        if(S.doc.attachmentPasses)initParameters(m,x,id);
        const defaults=S.doc.filterMaterials?.[id];
        if(defaults)for(const name in defaults){
            const value=defaults[name],field=['_Color','_BaseColor','_MainColor'].includes(name)?'color':'@'+name;
            if(field==='color')m.color=color(...value);
            else m.values[field]??=value;
        }
        const uses=screenMaterials.get(id);
        if(uses){
            m.$screenPasses=uses;
            for(const {range} of uses)if(range)m.values['@'+range.name]??=range.initial;
        }
        const grade=x.$grade||S.doc.colorPasses?.[id];
        if(!grade)return;
        m.$grade=grade;
        const range=x.$range||S.doc.colorRanges?.[id];
        if(!range)return;
        m.$range=range;
        m.values['@'+range.name]??=range.initial;
    }
    function unlit(m){
        return m?.shader?.name??m?.$unlitBlit;
    }
    function solid(m,options){
        const block=(options?.mpb||options?.propertyBlock)?.values;
        const c=block?.['@_Color']||m.color||color(1,1,1,1);
        if(c.x!==undefined)return color(c.x,c.y,c.z,c.w);
        return (S.doc.linearPasses??S.doc.targets?.linear)?M.tint('get_linear',[],c):c;
    }
    // Each opcode produces a scalar independent of the sampled texel.
    // Evaluate the uniform part once per changed material or property
    // block. Command recording receives an immutable color matrix.
    function uniformProgram(mat){
        if(!mat)return null;
        const key=mat.shader?.name||mat.$uniformPass;
        const first=key&&S.doc.attachmentPasses?.[key]?.[0];
        return first?.blit?first:null;
    }
    function initParameters(m,x,id){
        const cfg=S.doc.passMaterials?.[id];
        const name=cfg?.shader||x.$uniformPass||m.shader?.name;
        const entries=name&&S.doc.attachmentPasses?.[name];
        if(!entries)return;
        if(!m.shader?.name)m.$uniformPass=name;
        const slots=m.shader?.slots;
        for(const entry of entries)for(const p of entry?.parameters||[]){
            const val=cfg?.inputs?.[p.name]??p.initial;
            if(val===undefined)continue;
            const key='@'+p.name;
            if(p.width===1){
                if(p.name==='_Metallic'){if(cfg)m.metallic=val}
                else if(!slots&&['_GlossMapScale','_Glossiness','_Smoothness'].includes(p.name)){if(cfg)m.roughness=1-val}
                else m.values[key]??=val;
            }else{
                const vector=p.color?color(...val):q(...val);
                const primary=slots?p.name===slots.color:['_BaseColor','_MainColor','_Color'].includes(p.name);
                if(primary){if(cfg||!m.color)m.color=vector}
                else m.values[key]??=vector;
            }
        }
    }
    const lastProgram=new WeakMap();
    function colorOutputs(entry,mat,block){
        if(!entry.ops)return entry.outputs;
        if(!mat||!Array.isArray(entry.parameters)||entry.parameters.length>64||entry.ops.length>1024)
            fail('Invalid color parameter program');
        const prior=lastProgram.get(mat),inputs=[];
        const linear=S.doc.linearPasses??S.doc.targets?.linear;
        const checked=n=>{
            if(!Number.isFinite(n)||Math.abs(n)>65504)fail('Full-screen pass needs finite values within the half-float range');
            return Math.fround(n);
        };
        for(const p of entry.parameters){
            const name=p.name,vector=p.width===4;
            if(!vector&&p.width!==1)fail('Use a material Float, Range, Color or Vector');
            const channel=vector?'Vector':'Float',kind='MaterialPropertyBlock';
            const override=block&&S.visual.call(kind,'Has'+channel,block,[name]);
            const value=override?S.visual.call(kind,'Get'+channel,block,[name]):
                S.visual.call('Material','Get'+channel,mat,[name]);
            let lanes=vector?ar(value):[value];
            if(linear&&!override&&p.gamma){
                const c=M.tint('get_linear',[],color(lanes[0],lanes[1]??0,lanes[2]??0,lanes[3]??1));
                lanes=vector?ar(c):[c.r];
            }
            if(lanes.length!==p.width)fail('Unexpected shape of material parameter '+name);
            for(const x of lanes)inputs.push(checked(x));
        }
        if(prior?.entry===entry&&prior.inputs.length===inputs.length&&inputs.every((v,i)=>Object.is(prior.inputs[i],v)))
            return prior.outputs;
        const registers=[],bases=[];
        let at=0;
        for(const p of entry.parameters){bases.push(at);at+=p.width}
        function load(ref){
            if(typeof ref==='number')return checked(ref);
            if(!Array.isArray(ref)||ref.length!==1||!Number.isInteger(ref[0])||ref[0]<0||ref[0]>=registers.length)
                fail('Invalid color expression reference');
            return registers[ref[0]];
        }
        for(const [op,a,b] of entry.ops){
            if(op==='u'){
                if(!Number.isInteger(a)||!Number.isInteger(b)||!entry.parameters[a]||b<0||b>=entry.parameters[a].width)
                    fail('Invalid material parameter lane');
                registers.push(inputs[bases[a]+b]);continue;
            }
            const x=load(a),y=load(b);
            let z;
            switch(op){
                case '+':z=x+y;break;
                case '-':z=x-y;break;
                case '*':z=x*y;break;
                case '/':if(y===0)fail('Zero divisor in a full-screen material');z=x/y;break;
                case 'min':z=Math.min(x,y);break;
                case 'max':z=Math.max(x,y);break;
                default:fail('Unknown color expression '+op);
            }
            registers.push(checked(z));
        }
        const outputs=entry.outputs.map(row=>{
            if(row==null)return null;
            if(row.length!==20)fail('A color expression must resolve to a 4 by 5 transform');
            return row.map(load);
        });
        lastProgram.set(mat,{entry,inputs,outputs});
        return outputs;
    }
    function materialColor(m,options){
        const entry=uniformProgram(m);
        if(entry)return colorOutputs(entry,m,options?.mpb||options?.propertyBlock)[0];
        if(unlit(m)==='Unlit/Color'){
            const values=ar(solid(m,options)),row=new Array(20).fill(0);
            for(let c=0;c<4;c++)row[5*c+4]=values[c];
            return row;
        }
        if(!m?.$range)return m?.$grade;
        const {name,initial,min,max,low,high,curve}=m.$range;
        const value=m.values['@'+name];
        if(value===initial)return m.$grade;
        if(!Number.isFinite(value)||value<min||value>max)fail(name+' must be inside its exported range');
        if(m.$fitted?.value!==value){
            const t=(value-min)/(max-min);
            const matrix=low.map((a,i)=>a+(high[i]-a)*t+(curve?4*t*(1-t)*curve[i]:0));
            m.$fitted={value,matrix};
        }
        return m.$fitted.matrix;
    }
    function colorEdit(x,name,key){
        if(name.startsWith('Set')||name.startsWith('set_')||name==='EnableKeyword'||name==='DisableKeyword'||
            name==='CopyPropertiesFromMaterial'||name==='Lerp'){
            const property=name==='SetFloat'||name==='SetInt'?S.visual.propertyName(key):null;
            const guard=range=>{
                if(range&&property===range.name)return;
                fail('Rebuild for this change to the captured color pass. '+(range?'Animate '+range.name+' only.':'Its inputs are fixed.'));
            };
            if(x.$grade)guard(x.$range);
            if(x.$screenPasses)for(const p of x.$screenPasses){
                if(!p.uniformPass)guard(p.range);
                else if(name==='set_shader'&&uniformProgram({shader:key})?.input!=='_BlitTexture')
                    fail('A Full Screen Pass requires a compiled shader reading _BlitTexture');
            }
        }
    }
    // RT handles and materials are mutable. Each graph pass captures its
    // own immutable sampling parameters when the command executes.
    function kernelPasses(mat,pass,options){
        const shader=mat?.shader?.name,filter=S.doc.blitKernels?.[shader];
        if(!filter?.passes)return null;
        if(!Number.isInteger(pass)||pass< -1||pass>=filter.passes.length)
            fail('Invalid shader pass '+pass+' for '+shader);
        if(options?.sourceTexturePropertyID!=null&&options.sourceTexturePropertyID!==-1&&filter.input&&
            S.visual.propertyName(options.sourceTexturePropertyID)!==filter.input)
            fail('The source texture does not match '+filter.input+' on '+shader);
        const block=(options?.mpb||options?.propertyBlock)?.values;
        const value=name=>S.visual.property({material:mat,overrides:block},name);
        const step=filter.property?(value(filter.property)??filter.initial):1;
        if(!Number.isFinite(step))fail('A finite sample distance is required');
        const tint=filter.tint&&value(filter.tint);
        const multiplier=tint?ar(tint):filter.multiplier?.slice()||[1,1,1,1];
        if(!multiplier.every(Number.isFinite))fail('A finite filter color is required');
        if(filter.color&&S.doc.linearPasses&&tint?.x===undefined)
            for(let i=0;i<3;i++){
                const v=multiplier[i];
                multiplier[i]=v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
            }
        const passes=pass===-1?filter.passes:[filter.passes[pass]];
        return passes.map((taps,i)=>{
            const mode=filter.alpha?.[pass===-1?i:pass]||'sample';
            if(!filter.tint&&mode==='sample')return {taps,step};
            const a=multiplier[3];
            return {taps,step,multiplier,alpha:mode==='sample'?[1,0]:mode==='scaled'?[a,0]:
                mode==='opaque'?[0,1]:mode==='tint'?[0,a]:[0,0]};
        });
    }
    // Resolve a compiled, side-effect-free full-screen pass into one
    // immutable view per color target. All channels read the same source
    // version, so the order of the MRT writes cannot change a later read.
    function drawAttachments(f,entry,source,context,dst,mat,block){
        if(!entry)fail('The requested attachment shader pass was not exported');
        const pass=context.graph?f?.raster:null;
        const colors=pass?.colors.length?pass.colors:[dst];
        const src=entry.fetch!=null?pass?.inputs[entry.fetch]:source;
        if(!src)fail(entry.fetch!=null?'Bind input attachment '+entry.fetch:'Bind '+entry.input+' before drawing');
        const options={viewport:context.viewport,scissor:context.scissor};
        if(entry.fetch!=null){
            const r=options.viewport;
            if(r&&(r.x!==0||r.y!==0||r.width!==src.width||r.height!==src.height))
                fail('Framebuffer reads need the full attachment viewport');
            options.viewport=null;
        }else if(entry.bilinear!==undefined)options.bilinear=entry.bilinear;
        const image=f?texture(src,f):src;
        if(colors.includes(image))fail('An input attachment cannot also be a draw target');
        const outputs=colorOutputs(entry,mat,block);
        let writes=0;
        for(let i=0;i<colors.length;i++){
            const t=colors[i],grade=outputs[i];
            if(!grade||!t)continue;
            blit(image,t,{$grade:grade},0,false,options);
            writes++;
        }
        if(!writes)fail('No bound color slot matches this attachment program');
    }
    function drawTriangle(args,context){
        const [matrix,mat,pass,topology,count,instances=1,block]=args;
        if(!instances||!count)return;
        if(matrix?.$type!=='Matrix4x4'||!mat||topology!==0||count!==3||instances!==1)
            fail('Procedural drawing needs a full-screen triangle or an explicit mesh');
        const f=frames.length?current():null;
        const dst=context.graph?f?.target:S.targets.active||f?.target;
        const program=S.doc.attachmentPasses?.[mat.shader?.name||mat.$uniformPass];
        const entry=program?.[pass];
        if(entry?.fetch!=null)return drawAttachments(f,entry,null,context,dst,mat,block);
        const slot=entry?.input||S.doc.blitKernels?.[mat.shader?.name]?.input||'_BlitTexture';
        const source=block&&S.visual.call('MaterialPropertyBlock','GetTexture',block,[slot])||
            S.visual.call('Material','GetTexture',mat,[slot])||S.visual.shaderValue('GetGlobalTexture',slot);
        if(program&&!entry?.blit)return drawAttachments(f,entry,source,context,dst,mat,block);
        if(!source)fail('Bind '+slot+' before drawing the full-screen triangle');
        const rect=block&&S.visual.property({overrides:block.values},'_BlitScaleBias')||
            S.visual.property({material:mat},'_BlitScaleBias');
        return blit(source,dst,mat,pass,false,{mpb:block,viewport:context.viewport,scissor:context.scissor,scaleBias:rect});
    }
    function directFilter(a,b,mat,pass,options){
        if(!S.doc.fullScreenPasses)fail('Rebuild with a direct full-screen pass');
        const seq=kernelPasses(mat,pass,options);
        const shader=unlit(mat);
        if(shader==='Unlit/Color'){
            if(pass>0)fail('Use the first material pass');
            const r=options?.viewport,s=options?.scissor;
            const area=S.targets.intersection(r,s);
            const prior=S.targets.active;
            try{S.targets.select(b);S.targets.clear(false,true,solid(mat,options),area)}
            finally{S.targets.select(prior)}
            return;
        }
        const grade=materialColor(mat,options);
        if(mat&&shader!=='Unlit/Texture'&&!mat.$copyMaterial&&!grade&&!seq)fail('Use an exported full-screen material');
        if(!seq&&pass>0)fail('Use a measured shader pass');
        if(grade&&options?.mpb?.values&&!uniformProgram(mat)){
            for(const n in options.mpb.values)
                if(n!=='@_BlitTexture'&&n!=='@_BlitScaleBias'&&n!=='@_BlitTexture_TexelSize')
                    fail('This color transform uses fixed material parameters');
        }
        const transform=options?.scaleBias||(shader==='Unlit/Texture'&&mat.uv?q(...mat.uv):null);
        polyFilterSurface(M,S,a,b,grade,seq,options?.viewport,transform,options?.scissor,options?.bilinear,options?.mipLevel);
    }
    // A recorded view is the mapping from a destination window to a
    // rectangle in the original camera image. Rebase that mapping for each
    // blit, including a previous partial window and a negative UV scale.
    function cameraMap(data,dst,options){
        const clip=options?.viewport,scissor=options?.scissor,rect=options?.scaleBias;
        const {width:w,height:h}=dst;
        if(!w||!h)fail('A camera copy needs a non-empty target');
        if(clip&&(!Number.isFinite(clip.x+clip.y+clip.width+clip.height)||clip.width<=0||clip.height<=0||
            clip.x<0||clip.y<0||clip.x+clip.width>w||clip.y+clip.height>h))fail('Viewport must fit the destination');
        const sx=rect?.x??1,sy=rect?.y??1,ox=rect?.z??0,oy=rect?.w??0;
        if(![sx,sy,ox,oy].every(Number.isFinite))fail('Invalid sampling rectangle');
        if(options?.mipLevel)fail('A recorded camera has only its base mip');
        const view=clip&&(clip.x||clip.y||clip.width!==w||clip.height!==h)?clip:null;
        if(!view&&!scissor&&!ox&&!oy&&sx===1&&sy===1)return data;
        // A projected camera can include padding. Sampling beyond the
        // resolved image would read that padding instead of its edge.
        if(Math.min(ox,oy,ox+sx,oy+sy)<-1e-6||Math.max(ox,oy,ox+sx,oy+sy)>1.000001)
            fail('Keep camera samples inside the recorded image');
        const region=S.commands.region(dst,view,scissor);
        const unit=[0,0,1,1];
        const vp=region.drawViewport||unit,uv=region.drawCrop||unit;
        function map(layer){
            const window=layer.drawViewport||unit,base=layer.drawCrop||unit;
            const crop=[],bounds=[];
            for(let i=0;i<2;i++){
                const size=window[i+2];
                const k=i===0?sx:sy;
                const origin=(i===0?ox:oy)+k*uv[i],span=k*uv[i+2];
                let lo=0,hi=1;
                if(!size||!span&&(origin<window[i]||origin>window[i]+size))hi=0;
                else if(span){
                    const a=(window[i]-origin)/span,b=(window[i]+size-origin)/span;
                    lo=Math.min(1,Math.max(0,Math.min(a,b)));
                    hi=Math.max(lo,Math.min(1,Math.max(a,b)));
                }
                bounds[i]=vp[i]+lo*vp[i+2];bounds[i+2]=(hi-lo)*vp[i+2];
                crop[i]=base[i]+(origin+lo*span-window[i])*base[i+2]/(size||1);
                crop[i+2]=(hi-lo)*span*base[i+2]/(size||1);
            }
            const result={...layer,drawViewport:bounds.every((x,i)=>x===unit[i])?null:bounds,
                drawCrop:crop.every((x,i)=>x===unit[i])?null:crop};
            if(options?.bilinear!==undefined)result.drawPoint=!options.bilinear;
            if(layer.graphViews)result.graphViews=layer.graphViews.map(map);
            return result;
        }
        return map(data);
    }
    // Resolve temporary identifiers and the current color attachment only
    // when the command executes. Vector/rect arguments were copied on record.
    function commandBlit(args,context){
        const [source,destination,mat,pass,opts]=args;
        const f=frames.length?current():null;
        const resolve=h=>{
            if(f)return texture(h,f);
            if(h?.$type===handleType){
                if(h.released||h.rt?.$dead)fail('Released RTHandle');
                if(h.camera||h.depth||h.rt?.graph)fail('Expected a live game color texture');
                h=h.rt||h.externalTexture||h.nameID;
            }
            return S.commands.texture(h,context.camera);
        };
        const a=resolve(source);
        const currentTarget=context.graph?f.target:S.targets.active||f?.target;
        const b=opts?.currentTarget?currentTarget:resolve(destination);
        if(!a||!b)fail('A color copy requires live source and destination targets');
        const same=b===currentTarget;
        const options={...opts,viewport:opts?.currentTarget?context.viewport:opts?.viewport,
            scissor:same?context.scissor:null};
        // Blitter passes a float LOD to a sampler. Unlike CopyTexture
        // and graph subresources it can be fractional or outside the
        // available chain. The Unity Metal player uses base-level point
        // sampling and nearest-level linear sampling for these passes.
        if(options.mipLevel&&options.bilinear!==undefined){
            const count=S.transfers?.levels(a)??a.mipmapCount??1;
            const lod=Math.round(options.mipLevel*256)/256;
            options.mipLevel=options.bilinear?Math.max(0,Math.min(count-1,Math.ceil(lod-.5))):0;
        }
        blit(a,b,mat,pass,false,options);
        if(!opts?.currentTarget){
            if(context.graph)f.target=b;
            else if(!b.virtual)S.targets.select(b);
            context.viewport=options.viewport;context.scissor=options.scissor;
            context.pass=null;context.clear=false;
        }
    }
    function blit(input,output,mat=null,pass=0,exact=false,options=null){
        const program=uniformProgram(mat);
        if(program){
            if(pass!==0&&pass!==-1)fail('Use the compiled material pass');
            const source=options?.sourceTexturePropertyID;
            if(source!=null&&source!==-1&&S.visual.propertyName(source)!==program.input)
                fail('Bind '+program.input+' as the source of the color pass');
            if(program.bilinear!==undefined)options={...options,bilinear:program.bilinear};
        }
        if(mat?.$copyMaterial){
            if(pass!==0&&pass!==1)fail('Use the nearest or bilinear blit material pass');
            options={...options,bilinear:pass===1};
            mat=null;pass=0;
        }
        if(!frames.length){
            const a=input?.$type===handleType?input.rt||input.externalTexture:input;
            const b=output?.$type===handleType?output.rt:output;
            if(!mat&&!options?.viewport&&!options?.scaleBias&&!options?.scissor&&!options?.mipLevel&&options?.bilinear===undefined)return S.targets.blit(a,b,undefined,undefined,exact);
            return directFilter(a,b,mat,pass,options);
        }
        const f=current(),a=texture(input,f),b=texture(output,f);
        const seq=kernelPasses(mat,pass,options);
        if(!seq&&pass>0)fail('Use a measured shader pass');
        if(!a||!b)fail('A color copy requires live source and destination targets');
        const grade=materialColor(mat,options);
        if(mat&&unlit(mat)!=='Unlit/Texture'&&!mat.$copyMaterial&&!grade&&!seq)fail('A custom blit material needs a supported color transform or filter');
        if(a===b&&!grade&&!seq){
            if(options?.scaleBias||options?.viewport||options?.mipLevel)fail('Use a different destination for a sampled copy');
            return;
        }
        if(exact&&(a.width!==b.width||a.height!==b.height))fail('CopyPass requires equal dimensions');
        const plan=f.plans.get(a)||copies.get(a);
        if(plan){
            const data=cameraMap(plan.data,b,options);
            if(data!==plan.data&&(seq||data.kernels||data.priorKernels||
                grade?.length===92||data.grade?.length===92||data.priorGrade?.length===92))
                fail('A neighborhood filter needs the unscaled camera image');
            // A URP overlay starts with the preceding camera's color.
            // BeforeRenderingOpaques (250) reads it before the overlay
            // scene is drawn. Preserve that boundary through graph copies.
            const early=f.camera.universal?.renderType===1&&f.event<=250;
            const stages=early?'priorKernels':'kernels',tone=early?'priorGrade':'grade';
            if((seq||data.kernels||data.priorKernels||grade?.length===92||data.grade?.length===92||
                data.priorGrade?.length===92)&&(a.width!==b.width||a.height!==b.height))
                fail('A neighborhood filter requires matching texture dimensions');
            if(seq){
                if(data[tone])fail('Run texture filters before the color transform');
                const kernels=(data[stages]||[]).concat(seq);
                if(kernels.length+(data[early?'kernels':'priorKernels']?.length||0)>8)
                    fail('Use up to eight consecutive texture filters');
                assign(b,{camera:plan.camera,data:{...data,[stages]:kernels}});
            }else if(grade)assign(b,{camera:plan.camera,data:{...data,[tone]:compose(data[tone],grade)}});
            else assign(b,data!==plan.data?{camera:plan.camera,data}:plan);
            return;
        }
        if((grade||seq||options?.scissor||options?.viewport||options?.scaleBias||options?.mipLevel||options?.bilinear!==undefined)&&b?.target&&!a?.virtual){
            f.plans.delete(b);copies.delete(b);return directFilter(a,b,mat,pass,options);
        }
        if(grade||seq)fail('A color transform requires a rendered camera source');
        // A compute pass can replace cameraColor with storage pixels.
        // Do not schedule a camera draw on top of that completed image.
        if(a.target&&b===f.panel){
            if(b.virtual)S.targets.present(f.camera,a);
            else{
                S.targets.blit(a,b,undefined,undefined,exact);
                S.targets.resolved(f.camera,b);
            }
            f.plans.delete(b);copies.delete(b);
            return;
        }
        if(a.virtual||b.virtual)fail('A camera color needs a recorded view or an explicit target');
        f.plans.delete(b);copies.delete(b);
        S.targets.blit(a,b,undefined,undefined,exact);
    }
    function copyCommand(op,args,camera,context){
        if(!frames.length)return false;
        const f=current(),[a,b,c,d]=args;
        if(!a||!b)return false;
        const src=texture(a,f),dst=texture(b,f);
        if(!f.plans.has(src)&&!copies.has(src)&&!dst?.virtual)return false;
        if(context&&dst!==(S.targets.active||f.target))context.scissor=null;
        if(c?.x!==undefined)blit(src,dst,null,0,false,{scaleBias:q(c.x,c.y,d?.x??0,d?.y??0),scissor:context?.scissor});
        else blit(src,dst,c,d,op==='CopyTexture',context?.scissor?{scissor:context.scissor}:null);
        return true;
    }
    // Unity uses independent bounds (an inverted queue simply matches
    // nothing). Validate before mutating, including through a managed ref.
    function queueBound(value,field){
        if(!Number.isInteger(value)||value<0||value>5000)
            throw S.exception(field+' must be between 0 and 5000','System.ArgumentOutOfRangeException');
        return value;
    }
    const renderingValue=(key,obj)=>({$type:R+key,$struct:true,...obj});
    const range=(lo=0,hi=5000)=>renderingValue('RenderQueueRange',{
        lowerBound:queueBound(lo,'lowerBound'),upperBound:queueBound(hi,'upperBound')});
    const layerRange=(lo=-32768,hi=32767)=>renderingValue('SortingLayerRange',{lowerBound:lo,upperBound:hi});
    function filter(queue,mask=-1,bits=4294967295,exclude=0){
        const q=queue?.$type===R+'RenderQueueRange'||queue?.lowerBound!==undefined?queue:queue?.value;
        return renderingValue('FilteringSettings',{renderQueueRange:copy(q??range()),
            layerMask:mask|0,renderingLayerMask:bits>>>0,batchLayerMask:4294967295,
            excludeMotionVectorObjects:exclude|0,forceAllMotionVectorObjects:0,sortingLayerRange:layerRange()});
    }
    function sortDefaults(){
        return renderingValue('SortingSettings',{criteria:0,distanceMetric:0,cameraPosition:v(),customAxis:v(),
            worldToCameraMatrix:S.zero('Matrix4x4')});
    }
    function sortCamera(camera){
        const n=camera?.$node;
        if(!n)throw S.exception('Camera is required for sorting','System.ArgumentNullException');
        const read=name=>S.cameras.call('get_'+name,n,[]);
        const mode=read('transparencySortMode');
        return renderingValue('SortingSettings',{criteria:0,cameraPosition:copy(S.world(n).p),
            customAxis:read('transparencySortAxis'),worldToCameraMatrix:read('worldToCameraMatrix'),
            distanceMetric:mode?mode-1:+!!read('orthographic')});
    }
    function drawing(ids,sort,init=true){
        const tags=Array.isArray(ids)?ids.slice():ids?[copy(ids)]:[];
        return renderingValue('DrawingSettings',{tags,unused:init,sortingSettings:typeof sort==='number'?{criteria:sort}:copy(sort),
            overrideShader:null,overrideShaderPassIndex:0,overrideMaterial:null,overrideMaterialPassIndex:0,
            fallbackMaterial:null,perObjectData:0,enableInstancing:+init,enableDynamicBatching:0,mainLightIndex:init?-1:0,
            lodCrossFadeStencilMask:0,splitMask:init?3:0});
    }
    function passTag(draw,index){
        return draw.tags[index]||renderingValue('ShaderTagId',{name:'',unused:draw.unused});
    }
    // -1 terminates DrawingSettings' pass list. It is distinct from both
    // the default tag (0) and a shader whose literal name is "<unknown tag>".
    const tagIds=new Map([['',{id:0,name:''}]]);
    function internTag(name){
        const key=(name||'').toLowerCase();
        if(!tagIds.has(key))tagIds.set(key,{id:tagIds.size,name});
        return tagIds.get(key);
    }
    const tagName=t=>t?.unused?'<unknown tag>':internTag(t?.name).name;
    function tagCode(t){
        const id=t.unused?-1:internTag(t.name).id;
        // Unity interns names within a process. Positive IDs depend on load order.
        return (Math.imul(2079669542,-1521134295)+id)|0;
    }
    function tagEqual(a,b){return !!b&&a.$type===b.$type&&!!a.unused===!!b.unused&&tagName(a)===tagName(b)}
    const mixCode=(h,n)=>Math.imul(h,397)^n;
    function sortCode(x,key){
        const vec=t=>M.floatHash(t.x)^(M.floatHash(t.y)<<2)^(M.floatHash(t.z)>>2);
        if(key==='worldToCameraMatrix'){
            const m=x[key];
            const col=j=>M.floatHash(m['m0'+j])^(M.floatHash(m['m1'+j])<<2)^
                (M.floatHash(m['m2'+j])>>2)^(M.floatHash(m['m3'+j])>>1);
            return col(0)^(col(1)<<2)^(col(2)>>2)^(col(3)>>1);
        }
        if(key==='cameraPosition'||key==='customAxis')return vec(x[key]);
        return x[key];
    }
    // Fields participating in Unity 6.7's value equality. The layer
    // interval is used for filtering, but excluded from Equals and hashing.
    const compareKeys={
        RenderQueueRange:['lowerBound','upperBound'],SortingLayerRange:['lowerBound','upperBound'],
        FilteringSettings:['renderQueueRange','layerMask','renderingLayerMask','batchLayerMask',
            'excludeMotionVectorObjects','forceAllMotionVectorObjects'],
        SortingSettings:['worldToCameraMatrix','cameraPosition','customAxis','criteria','distanceMetric'],
        DrawingSettings:['sortingSettings','perObjectData','enableDynamicBatching','enableInstancing',
            'overrideMaterial','overrideMaterialPassIndex','fallbackMaterial','lodCrossFadeStencilMask','splitMask']
    };
    function setupEqual(a,b){
        if(!a||!b||a.$type!==b.$type)return false;
        const k=a.$type.slice(R.length);
        if(k==='DrawingSettings'){
            for(let i=0;i<16;i++)if(!tagEqual(passTag(a,i),passTag(b,i)))return false;
        }
        for(const field of compareKeys[k]){
            const u=a[field],w=b[field];
            if(u===w)continue;
            if(field==='renderQueueRange'||field==='sortingSettings'){
                if(!setupEqual(u,w))return false;
            }else if(field==='worldToCameraMatrix'){
                for(let i=0;i<4;i++)for(let j=0;j<4;j++)if(u['m'+i+j]!==w['m'+i+j])return false;
            }else if(field==='cameraPosition'||field==='customAxis'){
                if(u.x!==w.x||u.y!==w.y||u.z!==w.z)return false;
            }else return false;
        }
        return true;
    }
    function setupCode(o){
        const k=o.$type.slice(R.length);
        if(k==='SortingLayerRange')return (o.upperBound<<16)|(o.lowerBound&65535);
        if(k==='DrawingSettings'){
            // Shader pass tags participate in equality but not the hash.
            const flags=+!!o.enableDynamicBatching|(+!!o.enableInstancing<<1);
            const id=v=>v?S.call('Object','GetInstanceID',v,[]):0;
            let h=mixCode(setupCode(o.sortingSettings),o.perObjectData);
            for(const n of [flags,id(o.overrideMaterial),o.overrideMaterialPassIndex,id(o.fallbackMaterial),
                0,o.lodCrossFadeStencilMask,o.splitMask])h=mixCode(h,n);
            return h;
        }
        let h=0;
        for(const key of compareKeys[k]){
            const n=k==='SortingSettings'?sortCode(o,key):key==='renderQueueRange'?setupCode(o[key]):o[key];
            h=mixCode(h,n);
        }
        return h;
    }
    // Unity stores planar layer distances relative to the world origin.
    // Spherical distances remain relative to the camera (zero uses the far plane).
    // The CLR stores planes and layer distances in inline fixed buffers.
    // Share immutable snapshots until a setter writes to one struct copy.
    function planeCall(x,key,limit,set,index,value){
        if(!Number.isInteger(index)||index<0||index>=limit)
            throw S.exception('Culling plane index is out of range','System.ArgumentOutOfRangeException');
        if(!set)return copy(x[key]?.[index]||{$type:'Plane',normal:v(),distance:0});
        x[key]=x[key]?.slice()||[];
        x[key][index]=copy(value);
    }
    function cameraValue(p){
        const values=p.basis?p.basis.slice():[];
        for(const key of ['shadowPlanes','cameraPlanes']){
            for(let i=0;i<6;i++){
                const a=p[key]?.[i];
                if(a)values.push(a.normal.x,a.normal.y,a.normal.z,a.distance);
                else values.push(0,0,0,0);
            }
        }
        return values;
    }
    function cameraProperty(name,p,args){
        const [a,b]=args;
        if(name==='Equals'){
            const other=a?.$box?a.value:a;
            if(other?.$type!==p.$type)return 0;
            const x=cameraValue(p),y=cameraValue(other);
            return +(x.length===y.length&&x.every((t,i)=>t===y[i]||Number.isNaN(t)&&Number.isNaN(y[i])));
        }
        if(name==='GetHashCode'){
            let h=0;
            for(const x of cameraValue(p))h=Math.imul(h,397)^M.floatHash(x);
            return h;
        }
        return planeCall(p,name.includes('Shadow')?'shadowPlanes':'cameraPlanes',6,name.startsWith('Set'),a,b);
    }
    function cameraSnapshot(camera,planes,layers){
        const view=key=>S.cameras.call('get_'+key,camera,[]);
        const screen=view('pixelRect'),lens=camera.projection;
        const basis=[screen.x,screen.y,screen.width,screen.height,lens.near,lens.far,view('aspect'),
            +(!!lens.layerCullSpherical),lens.cameraType??1,...layers,...ar(view('velocity'))];
        for(const key of ['worldToCameraMatrix','projectionMatrix','cullingMatrix']){
            const m=view(key);
            for(let i=0;i<4;i++)for(let j=0;j<4;j++)basis.push(m['m'+i+j]);
        }
        return renderingValue('CameraProperties',{cameraPlanes:planes,shadowPlanes:planes,basis});
    }
    function parameters(camera,out){
        const lens=camera?.projection;
        if(!lens||camera.dead){
            S.write(out,zero(R+'ScriptableCullingParameters'));return 0;
        }
        const m=S.cameras.call('get_cullingMatrix',camera,[]);
        const pose=S.cameras.motion(camera),axis=M.rotate(pose.q,v(0,0,1));
        const spherical=!!lens.layerCullSpherical,offset=M.dot(pose.p,axis);
        const layers=Array.from({length:32},(_,i)=>{
            const distance=lens.layerCullDistances?.[i]||0;
            return spherical?distance:Math.fround(offset+(distance||lens.far));
        });
        const planes=S.cameras.geometry('CalculateFrustumPlanes',[m]);
        const lodParameters=renderingValue('LODParameters',{m_CameraPosition:copy(pose.p),
            m_IsOrthographic:+!!lens.ortho,m_FieldOfView:lens.fov,m_OrthoSize:lens.size,
            m_CameraPixelHeight:S.cameras.call('get_pixelHeight',camera,[])});
        S.write(out,{...zero(R+'ScriptableCullingParameters'),camera,
            cullingOptions:lens.cullingOptions??(lens.useOcclusionCulling===false?76:78),cullingMask:lens.mask>>>0,
            cullingMatrix:m,origin:copy(pose.p),shadowDistance:lens.far,maximumVisibleLights:-1,
            planes,cullingPlaneCount:6,lodParameters,viewID:S.identity(camera.components.Camera),
            cameraProperties:cameraSnapshot(camera,planes,layers),layerCull:+spherical,
            maximumPortalCullingJobs:6,numIterationsEnclosingSphere:64,accurateOcclusionThreshold:-1,
            layerDistances:layers,spherical,forward:axis});
        return 1;
    }
    function parameterCall(name,p,args){
        const [a,b]=args;
        if(name==='set_cullingMask'){p.cullingMask=a>>>0;return}
        if(name==='get_isOrthographic')return +(!!p.lodParameters?.m_IsOrthographic);
        if(name==='set_isOrthographic'){
            p.lodParameters={...p.lodParameters,$type:R+'LODParameters',$struct:true,m_IsOrthographic:+!!a};return;
        }
        if(name==='set_cullingPlaneCount'||name==='set_splitPlaneCount'){
            if(!Number.isInteger(a)||a<0||a>10)
                throw S.exception('Use zero to ten culling planes','System.ArgumentOutOfRangeException');
            p[name.slice(4)]=a;return;
        }
        if(name==='GetCullingPlane'||name==='SetCullingPlane')
            return planeCall(p,'planes',p.cullingPlaneCount||0,name[0]==='S',a,b);
        if(name==='GetSplitCullingPlane'||name==='SetSplitCullingPlane')
            return planeCall(p,'splitPlanes',p.splitPlaneCount||0,name[0]==='S',a,b);
        if(name==='GetLayerCullingDistance'||name==='SetLayerCullingDistance'){
            if(!Number.isInteger(a)||a<0||a>=32)
                throw S.exception('Culling layer is out of range','System.ArgumentOutOfRangeException');
            if(name==='GetLayerCullingDistance')return p.layerDistances?.[a]??0;
            p.layerDistances=p.layerDistances?.slice()||Array(32).fill(0);p.layerDistances[a]=b;return;
        }
        return attribute(name,p,args);
    }
    function cull(p){
        const f=current();
        if(!p||p.camera!==f.camera)fail('Use culling parameters from the current camera');
        if(++f.culls>32)fail('Use at most 32 custom culls per camera');
        if(!p.cullingPlaneCount)return zero(R+'CullingResults');
        return collect(p,f);
    }
    function collect(p,f){
        const planes=p.planes.slice(0,p.cullingPlaneCount).filter(Boolean),visible=new Set();
        // Freeze visibility at Cull(), even if the parameters are reused by
        // another pass before its renderer list executes.
        S.readSpace(()=>{
            const inside=S.targets.selection(f.camera,planes,p);
            for(const node of S.visible)if(inside(node))visible.add(node);
        });
        const records=visibility?.snapshot(p,planes,visible,f);
        return {...zero(R+'CullingResults'),camera:f.camera,frame:f,visible,records,identity:++cullSequence};
    }
    function listOverrides(param){
        if(param.stateBlock)return ()=>copy(param.stateBlock);
        if(param.stateBlocks==null&&param.tagValues==null)return null;
        if(param.stateBlocks==null||param.tagValues==null)throw S.exception('Supply both tag values and state blocks','System.ArgumentException');
        // A Temp allocation may be disposed immediately after CreateRendererList.
        // Take a deep value snapshot now, before recording more graph passes.
        const tags=S.buffers.toArray(param.tagValues),states=S.buffers.toArray(param.stateBlocks);
        if(tags.length!==states.length)throw S.exception('Each renderer list tag needs one state block','System.ArgumentException');
        if(!tags.length)return null;
        const key=(param.tagName?.name||'').toLowerCase(),pass=!!param.isPassTagName;
        const choices=tags.map(v=>v?.unused?null:(v?.name||'').toLowerCase());
        return (material,info)=>{
            // Pass tags belong to the selected shader pass, independent of
            // material overrides and tags on the enclosing subshader.
            const value=pass?(key==='lightmode'?info?.main:info?.activePasses?.[0]?.[key]):
                material.tags?.[key]??info?.tags?.[key];
            const i=choices.findIndex(v=>!v||v===(value||'').toLowerCase());
            return i<0?null:states[i];
        };
    }
    // Sample the previous pose once per rendered frame. Independent cameras
    // and repeated culls in this frame all compare against the same snapshot.
    const previousPoses=new WeakMap();
    let trackMotion=!!S.doc.filterMotion;
    function rememberPoses(){
        S.readSpace(()=>{
            for(const n of S.visible)if(n.parts?.length)previousPoses.set(n,S.world(n));
        });
    }
    function changedPose(n){
        const prev=previousPoses.get(n),now=S.world(n);
        if(!prev||prev===now)return false;
        const changed=(a,b)=>a.x!==b.x||a.y!==b.y||a.z!==b.z;
        if(changed(prev.p,now.p)||changed(prev.s,now.s))return true;
        const a=prev.q,b=now.q;
        // q and -q represent the same rotation.
        return (a.w!==b.w||changed(a,b))&&
            (a.w!==-b.w||a.x!==-b.x||a.y!==-b.y||a.z!==-b.z);
    }
    function orderItems(items,sort,camera){
        const flags=sort?.criteria||0;
        if(!flags||items.length<2)return;
        if(flags&12){
            const cam=sort.worldToCameraMatrix?sort:sortCamera(camera.components.Camera);
            const view=cam.worldToCameraMatrix,eye=cam.cameraPosition;
            const axis=cam.distanceMetric===2?cam.customAxis:
                cam.distanceMetric===1?v(-view.m20,-view.m21,-view.m22):null;
            const lens=camera.projection,near=lens?.near??.1,far=lens?.far??1000;
            const bins=65535/Math.max(.00001,far-near);
            let prev,depth;
            for(const item of items){
                const n=item.node;
                if(n!==prev){
                    const p=n.sortPivot?S.world(n).p:S.rendererBounds(n).center;
                    const d=(axis?M.dot(p,axis):Math.sqrt((p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2))+
                        (n.fx?.cfg.sortingFudge||0);
                    // Preserve exact back-to-front order. Opaque depth is
                    // quantized in camera space before comparing ties.
                    depth=flags&4?-d:Math.floor((d-near)*bins);
                    prev=n;
                }
                item.depth=depth;
            }
        }
        items.sort((a,b)=>{
            const x=a.node,y=b.node;
            return ((flags&1)&&((x.sortLayer||0)-(y.sortLayer||0)||(x.order||0)-(y.order||0)))||
                ((flags&2)&&(a.order-b.order))||
                ((flags&64)&&((x.rendererPriority||0)-(y.rendererPriority||0)))||
                ((flags&12)&&(a.depth-b.depth))||
                ((flags&32)&&((x.ui?.depth||0)-(y.ui?.depth||0)))||0;
        });
    }
    function rendererList(param){return S.readSpace(()=>readRenderers(param))}
    function readRenderers(param){
        const f=current(),config=param.filteringSettings||filter(),draw=copy(param.drawSettings||param.drawingSettings||{});
        const results=param.cullingResults;
        if(!results||results.camera!==f.camera||results.frame!==f)fail('Culling results from a different frame or camera');
        const queue=config.renderQueueRange,planes=results.visible?null:S.targets.planesFor(f.camera),nodes=[],items=[];
        const tags=[];
        for(let i=0;i<(draw.tags?.length||0);i++){
            const t=passTag(draw,i);
            if(t.unused)break;
            tags.push((t.name||'').toLowerCase());
        }
        const overrides=listOverrides(param);
        const inside=planes&&S.targets.selection(f.camera,planes);
        const motionPass=tags.length>0&&tags.every(t=>t==='motionvectors');
        const considerMotion=!!config.excludeMotionVectorObjects||motionPass;
        if(considerMotion)trackMotion=true;
        let commands=!!(draw.overrideMaterial||draw.overrideShader);
        for(const node of results.visible||S.visible){
            if(node.forceRenderingOff)continue;
            if(!(config.layerMask&(1<<node.layer)))continue;
            const layer=config.sortingLayerRange,value=node.sortLayer||0;
            if(layer&&(value<layer.lowerBound||value>layer.upperBound))continue;
            if(!(config.renderingLayerMask&(node.renderingLayerMask??1))||!node.parts?.length)continue;
            if(inside&&!inside(node))continue;
            const first=items.length;
            for(let i=0;i<node.parts.length;i++){
                const part=node.parts[i],material=part.material||S.visual.getMaterial(part,false);
                const order=material.queue??part.queue??(part.transparent?3000:2000);
                if(order<queue.lowerBound||order>queue.upperBound)continue;
                const info=S.doc.shaderInfo?.[material.shader?.name];
                const primary=info?.main;
                if(considerMotion){
                    const vectorPass=!!info?.motion&&!material.disabled?.has('motionvectors');
                    const objectMotion=(node.motionVectorGenerationMode??1)===1;
                    const moved=(vectorPass||objectMotion)&&changedPose(node);
                    if(config.excludeMotionVectorObjects&&moved)continue;
                    if(motionPass&&!moved&&!(config.forceAllMotionVectorObjects&&vectorPass))continue;
                }
                const accepted=(!draw.unused&&!tags.length)||tags.some(t=>!t||t===primary||!primary&&
                    ['universalforward','universalforwardonly','lightweightforward','srpdefaultunlit'].includes(t));
                if(primary&&material.disabled?.has(primary))continue;
                if(!accepted&&!draw.fallbackMaterial)continue;
                if(!accepted)commands=true;
                const state=overrides?.(material,info);
                if(state?.mask&4&&state.depthState.compareFunction===1)continue;
                if(state?.mask)commands=true;
                items.push({node,material:accepted?material:draw.fallbackMaterial,i,state,order});
            }
            if(first===items.length)continue;
            if(items.length-first!==node.parts.length)commands=true;
            nodes.push(node);
        }
        const sort=draw.sortingSettings;
        if((sort?.criteria&64)||sort?.worldToCameraMatrix&&sort.criteria)commands=true;
        orderItems(items,sort,f.camera);
        return {$type:R+'RendererList',frame:f,nodes,draw,items,commands};
    }
    // Exports are allocated lazily. Retain storage across frames while
    // a global is in use, release unused attachments after the camera list.
    // A graph image can outlive close() for display and GPU readback.
    // Recycle the storage on the next frame, never between two cameras
    // in the same frame. Unused declarations consume no target pixels.
    function writable(desc,width,height,graph){
        const {format,dimension}=desc;
        if(!format||depthBits(desc)||desc.bindTextureMS||desc.useMipMap||desc.memoryless)
            fail('Use a base-level storage image without depth or memoryless flags');
        const i=used++,slot=slots[i],old=slot?.rt;
        let t=old;
        if(!old||old.$dead||!old.enableRandomWrite||old.width!==width||old.height!==height||
           old.dimension!==dimension||old.graphicsFormat!==format){
            release(slot);
            const d=S.targets.descriptor([width,height,0,0]);
            S.targets.call('RenderTextureDescriptor','set_graphicsFormat',d,[format]);
            d.dimension=dimension;
            d.enableRandomWrite=true;
            t=S.targets.call('RenderTexture','.ctor',null,[d]);
            slots[i]=handle(t,true,desc.name);
        }else S.targets.call('RenderTexture','DiscardContents',t,[]);
        t.name=desc.name??'';t.graph=graph;t.desc=copy(desc);
        t.filter=desc.filterMode??0;t.wrap=desc.wrapMode??1;
        t.anisoLevel=desc.anisoLevel??1;t.mipMapBias=desc.mipMapBias??0;
        t.clearPending=!!desc.clearBuffer;
        return t;
    }
    function initializeImage(t){
        if(!t?.clearPending)return;
        t.clearPending=false;
        const prior=S.targets.active;
        try{
            S.targets.select(t);
            S.targets.clear(false,true,t.desc.clearColor);
        }finally{S.targets.select(prior)}
    }
    const slots=[],published=new Map();
    let used=0;
    function trim(){
        while(slots.length>used)release(slots.pop());
    }
    function publish(src,id){
        if(src===null){
            published.delete(id);S.visual.shaderValue('SetGlobalTexture',id,null);return;
        }
        if(!src||src.depth===true)fail('Publish a color texture');
        if(frames.length&&current().graph?.isTransient(src))fail('Cannot publish a transient texture');
        let value=src;
        if(src.virtual){
            const f=current(),plan=f.plans.get(src);
            if(!plan)fail('A global texture needs recorded color contents');
            if(!src.exported){
                const i=used++,w=src.width,h=src.height;
                const slot=slots[i];
                if(!slot?.rt||slot.rt.$dead||slot.rt.enableRandomWrite||slot.rt.width!==w||slot.rt.height!==h||slot.rt.sRGB!==!!src.sRGB){
                    release(slot);
                    const d=S.targets.descriptor([w,h,0,7,src.sRGB?2:1],true);
                    slots[i]=allocate(d,src.desc);
                }
                const t=slots[i].rt;
                t.name=src.name||'Graph color';
                t.filter=src.desc?.filterMode??1;t.wrap=src.desc?.wrapMode??1;
                src.exported=t;
            }
            value=src.exported;
            assign(value,plan);
        }
        S.visual.shaderValue('SetGlobalTexture',id,value);
        if(src.virtual||src.graph)published.set(id,value);
        else published.delete(id);
    }
    // A graph buffer only lives for its render function. Run commands in
    // order, preserving local viewport state. The selected graph attachment
    // can be virtual until copied, sampled as a global or resolved to screen.
    // RenderGraph resources may have no RTHandle until a later blit
    // publishes them. Hold the commands with their color attachment, so
    // copies and global textures retain the view used by each draw.
    function graphView(data,dst,state){
        if(!state.inlineView)return data;
        const rows=data.graphViews||(data.graphViews=[]);
        if(state.layer&&state.layer===rows[rows.length-1]&&state.layer.view===state.matrix&&
            state.layer.project===state.project&&state.layer.viewport===state.viewport&&state.layer.scissor===state.scissor)return state.layer;
        const p=state.project;
        // With clip.z = clip.w a triangle only contributes on the far
        // plane. Render it beneath the opaque pass without retaining depth.
        const background=!!(p&&(p.m32||p.m33)&&p.m20===p.m30&&p.m21===p.m31&&p.m22===p.m32&&p.m23===p.m33);
        const v=state.viewport;
        const row={background,view:state.matrix,project:p,viewport:v,scissor:state.scissor,
            ...S.commands.region(dst,v,state.scissor),graphDraws:new Set()};
        if(rows.length>=7)fail('Too many camera views on a graph attachment');
        rows.push(row);
        state.layer=row;
        return row;
    }
    function graphCommand(buffer,name,args,param='',mode){
        const f=current();
        if(!buffer?.$graphCommand||buffer.frame!==f)fail('Expired graph command buffer');
        if(name.startsWith('RequestAsyncReadback')||name==='WaitAllAsyncReadbackRequests'){
            if(buffer.$type!==R+'UnsafeCommandBuffer')fail('Use an unsafe pass for asynchronous readback');
            const src=mode?.into?1:0;
            if(args[src]?.$type===G+'TextureHandle')args[src]=f.graph.resolve(args[src]);
            S.readbacks.call(name,null,args,mode);
            return;
        }
        if(S.compute?.command(name)){
            const captured=S.compute.capture(name,args,mode);
            const [op,values]=captured||[name,args];
            return S.compute.execute(op,values,h=>texture(h,f));
        }
        const [a,b,c,d]=args;
        if(name==='SetRenderTarget'){
            if(buffer.$type!==R+'UnsafeCommandBuffer')fail('Raster passes declare their attachment on the builder');
            const dst=texture(a,f);
            if(!dst||dst.depth===true||!dst.virtual&&!dst.target)fail('Use a 2D color attachment');
            if(args.length>1&&typeof b!=='number'&&!(b?.depth||b?.texture?.depth))
                fail('Use a single color attachment');
            if(typeof b==='number'&&(b||c>0||d>0))fail('Use the base mip and slice');
            f.target=dst;
            buffer.state=null;
            return;
        }
        const dst=f.target;
        const state=buffer.state||(buffer.state={camera:f.camera,graph:true});
        if(name==='SetGlobalTexture')return publish(texture(b,f),a);
        if(name==='IncrementUpdateCount')args=[texture(a,f)];
        if(name.startsWith('Draw')&&(f.raster?.colors.length>1||f.raster?.inputs.length)&&
            (name!=='DrawProcedural'||S.primitives?.listed(args[1])))
            fail('Use a full-screen attachment shader for multiple color outputs or framebuffer reads');
        if(name==='DrawRendererList')return drawList(a,dst,buffer);
        if(name==='ClearRenderTarget'){
            const flags=param.endsWith('RTClearFlags')||typeof b==='object';
            if(flags&&!(a&1)||!flags&&!b)return;
            const value=flags?b:c;
            const targets=f.raster?.colors.length?f.raster.colors:[dst];
            if(Array.isArray(value)&&value.length!==targets.length)fail('Expected a clear color for each target');
            for(let i=0;i<targets.length;i++)if(targets[i])clear(targets[i],Array.isArray(value)?value[i]:value,true);
            state.clear=true;state.pass=null;
            return;
        }
        const draw=name==='DrawRenderer'||name==='DrawMesh'||name==='DrawMeshInstanced'||name==='DrawMultipleMeshes'||
            S.primitives?.usesMesh(name)||name.startsWith('DrawProcedural')&&S.primitives?.listed(args[a?.$type==='GraphicsBuffer'?2:1]);
        if(draw&&!f.plans.has(dst))assign(dst,{camera:f.camera,data:{featureList:new Set()}});
        const previous=S.targets.active;
        const start=S.commands.draws.length;
        try{
            if(draw){
                const r=state.viewport;
                if(r&&!r.x&&!r.y&&r.width===dst.width&&r.height===dst.height)state.viewport=null;
                state.inlineView=dst.virtual&&!!(state.scissor||state.viewport||state.project||state.matrix);
                if(!dst.virtual)S.targets.select(dst);
            }
            S.commands.immediate(state,name,args,param);
            if(!draw||state.pass)return;
            const data=graphView(f.plans.get(dst).data,dst,state);
            const visible=data.graphDraws||(data.graphDraws=new Set());
            for(let i=start;i<S.commands.draws.length;i++){
                const item=S.commands.draws[i];
                item.graphDraw=true;
                visible.add(item);
            }
        }finally{
            if(draw)S.targets.select(previous?.$dead?null:previous);
        }
    }
    function drawList(list,dest,source,explicitFaces=false,context=null){
        const f=current();
        if(!list||list.frame!==f)fail('Expired renderer list');
        const dst=dest||S.targets.active||f.target;
        const entry=f.plans.get(dst);
        const custom=source?.state||context;
        if(custom?.depthBias||custom?.invertFaces!==undefined||(custom?.multiplier??1)!==1)explicitFaces=true;
        const transformed=!!(custom?.scissor||custom?.viewport||custom?.matrix||custom?.project);
        if(transformed&&!explicitFaces&&!list.commands&&dst!==f.panel&&(!entry||entry.data.featureList?.size===0&&!entry.data.graphDraws)){
            const viewport=custom.viewport;
            const data={...entry?.data,featureList:new Set(list.nodes),mask:-1};
            if(custom.matrix)data.customView=custom.matrix;
            if(custom.project)data.customProjection=custom.project;
            Object.assign(data,S.commands.region(dst,viewport,custom.scissor));
            assign(dst,{camera:f.camera,data});
        }else if(explicitFaces||list.commands||transformed){
            const {overrideMaterial,overrideShader,overrideShaderPassIndex,overrideMaterialPassIndex}=list.draw;
            if(overrideMaterial&&overrideMaterialPassIndex>0||!overrideMaterial&&overrideShader&&overrideShaderPassIndex>0)
                fail('Use shader pass zero');
            const graph=dest&&dst===f.target,buffer=source||{$graphCommand:true,frame:f};
            const ctx=context||{camera:f.camera},before=S.targets.active;
            const shaders=new Map();
            try{
                if(!graph&&!dst.virtual)S.targets.select(dst);
                for(const {node,i,material,state} of list.items){
                    if(node.dead)continue;
                    let chosen=overrideMaterial||material;
                    if(!overrideMaterial&&overrideShader){
                        if(!shaders.has(material)){
                            const m=S.visual.asset(material,true);
                            S.visual.call('Material','set_shader',m,[overrideShader]);
                            shaders.set(material,m);
                        }
                        chosen=shaders.get(material);
                    }
                    const args=[S.component(node,'Renderer'),chosen,i,0],start=S.commands.draws.length;
                    if(graph)graphCommand(buffer,'DrawRenderer',args);
                    else S.commands.immediate(ctx,'DrawRenderer',args);
                    for(let j=start;j<S.commands.draws.length;j++){
                        const n=S.commands.draws[j];
                        n.stateBlock=state?.mask?state:null;
                        n.drawOrder=(f.event<250?-500000:500000)+j;
                        const values=node.parts[i].overrides;
                        if(values)S.visual.call('Renderer','SetPropertyBlock',n.components.MeshRenderer,[{values}]);
                    }
                }
            }finally{if(!graph)S.targets.select(before)}
        }else if(entry?.data.featureList){
            for(const n of list.nodes){
                entry.data.featureList.add(n);
                entry.data.mask=(entry.data.mask??f.camera.projection.mask)|(1<<n.layer);
            }
        }else if(dst!==f.panel){
            assign(dst,{camera:f.camera,data:{featureList:new Set(list.nodes)}});
        }
    }
    function contextCall(name,args,defer){
        if(name==='Cull')return cull(S.get(args[0]));
        if(name==='PrepareRendererListsAsync'){
            // Lens has no worker job for these lists. Visibility, passes and
            // state are already frozen, so preparation completes synchronously.
            const frame=current(),ready=frame.prepared??=new Set();
            for(const list of S.get(args[0])||[])if(list?.frame===frame)ready.add(list.items);
            return;
        }
        if(name==='QueryRendererListStatus'){
            const frame=current(),list=S.get(args[0]);
            if(list?.frame!==frame||!frame.prepared?.has(list.items))return -2;
            return list.items.length?1:0;
        }
        if(name==='CreateRendererList')return rendererList(S.get(args[0]));
        // All DrawRenderers overloads share the same state snapshot and
        // pass matching as CreateRendererList, including temporary arrays.
        const param={cullingResults:S.get(args[0]),drawSettings:S.get(args[1]),filteringSettings:S.get(args[2])};
        if(args.length===4)param.stateBlock=S.get(args[3]);
        if(args.length===5)Object.assign(param,{tagName:{name:'RenderType'},tagValues:args[3],stateBlocks:args[4]});
        if(args.length===7)Object.assign(param,{tagName:args[3],isPassTagName:args[4],tagValues:args[5],stateBlocks:args[6]});
        const list=rendererList(param);
        return defer?defer(list):drawList(list);
    }
    function set(target,value){
        if(target?.$ref)S.write(target,value);
        else if(target)Object.assign(target,value);
        return value;
    }
    function viewCall(name,view,args,byRef){
        const n=view.camera.$node;
        if(name==='GetViewMatrix')return S.cameras.call('get_worldToCameraMatrix',n,[]);
        if(name==='GetProjectionMatrix'||name==='GetGPUProjectionMatrix'||name==='GetGPUProjectionMatrixNoJitter'){
            const p=S.cameras.call('get_projectionMatrix',n,[]);
            return name==='GetProjectionMatrix'?p:S.targets.call('GL','GetGPUProjectionMatrix',null,[p,!!view.targetTexture]);
        }
        if(name==='get_scaledWidth'||name==='get_scaledHeight'){
            const pixels=S.cameras.call(name==='get_scaledWidth'?'get_pixelWidth':'get_pixelHeight',n,[]);
            return Math.max(1,Math.trunc(pixels*view.renderScale));
        }
        if(name==='IsRenderTargetProjectionMatrixFlipped'||name==='IsHandleYFlipped'){
            const h=args[0]||args[1];
            if(name==='IsRenderTargetProjectionMatrixFlipped'&&view.targetTexture)return 1;
            if(!(S.doc.targets?.textureY<0)||view.isSceneViewCamera||view.isPreviewCamera)return 1;
            return +!!(h?.rt||h?.target);
        }
        if(name==='IsCameraProjectionMatrixFlipped')return +(!!view.targetTexture&&S.doc.targets?.textureY<0);
        const key=name.slice(4);
        if(byRef)return S.ref(view,key);
        const value=view[key];
        return typeof value==='boolean'?+value:value;
    }
    function configure(name,p,args){
        const [a,b,c,d,e]=args;
        switch(name){
            case '.ctor':
                if(Number.isInteger(S.doc.types?.$passSampler))
                    p.profilingSampler=S.make(R+'ProfilingSampler',S.doc.types.$passSampler,[p.$type?.split(/[.+]/).pop()||'ScriptableRenderPass']);
                p.renderPassEvent=300;p.clearFlag=0;p.clearColor=color(0,0,0,1);p.input=0;p.requiresIntermediateTexture=false;return;
            case 'get_passName':return p.profilingSampler?.['<name>k__BackingField']??p.profilingSampler?.name??p.$type?.split(/[.+]/).pop()??'ScriptableRenderPass';
            case 'ConfigureInput':p.input=a;return;
            case 'ResetTarget':p.attachment=p.depth=null;return;
            case 'ConfigureTarget':
                if(Array.isArray(a)&&a.length!==1)fail('Use one color target');
                p.attachment=Array.isArray(a)?a[0]:a;p.depth=b;return;
            case 'ConfigureClear':p.clearFlag=a;p.clearColor=copy(b);return;
            case 'get_colorAttachmentHandle':return p.attachment||current().color;
            case 'get_depthAttachmentHandle':return p.depth||current().depth;
            case 'get_colorAttachmentHandles':return [p.attachment||current().color,null,null,null,null,null,null,null];
            case 'Blit':return S.commands.call(R+'CommandBuffer','FeatureBlit',a,[b,c,d,e]);
            case 'CreateDrawingSettings':return drawing(a,c);
            case 'FrameCleanup':return invoke(p,'OnCameraCleanup',a);
            case 'OnCameraSetup':case 'Configure':case 'Execute':case 'OnCameraCleanup':
            case 'OnFinishCameraStackRendering':case 'RecordRenderGraph':return;
        }
        return attribute(name,p,args);
    }
    function attribute(name,x,args){
        const k=name.slice(4);
        if(name.startsWith('set_')){x[k]=copy(args[0]);return}
        if(name.startsWith('get_'))return typeof x[k]==='boolean'?+x[k]:copy(x[k]);
        fail(name);
    }
    function dispose(x){
        if(x.$type===poolType){for(const h of x.automatic)release(h);return}
        if(x.$graphBuilder)return x.close();
        if(x.$feature&&!x.$disposed){x.$disposed=true;invoke(x,'Dispose',1)}
    }

    function queue(buffer,name,args,sig=''){
        return S.commands.call(R+'CommandBuffer',name,buffer.buffer||buffer,args,'',sig);
    }
    function projection(buffer,view,project,includeInverse){
        const product=(a,b)=>S.values.call('Matrix4x4','op_Multiply',null,[a,b]);
        const inverse=x=>S.values.call('Matrix4x4','get_inverse',x,[]);
        const put=(n,m)=>queue(buffer,'SetGlobalMatrix',[n,m]);
        put('unity_MatrixV',view);put('glstate_matrix_projection',project);
        put('unity_MatrixVP',product(project,view));
        if(includeInverse){
            const v=inverse(view),p=inverse(project);
            put('unity_MatrixInvV',v);put('unity_MatrixInvP',p);
            put('unity_MatrixInvVP',product(v,p));
        }
    }
    function keyword(x,k,on,enabled){
        if(x.$type==='Material'||x.$type==='ComputeShader')
            return S.call(x.$type,on?'EnableKeyword':'DisableKeyword',x,[k]);
        if(k?.$type==='ComputeShader'){
            const local=S.shaderKeys.call(R+'LocalKeyword','.ctor',null,[k,on]);
            return queue(x,'SetKeyword',[k,local,enabled]);
        }
        return queue(x,on?'EnableShaderKeyword':'DisableShaderKeyword',[k]);
    }
    function targetCommand(buffer,colorTarget,p){
        const resolve=t=>t?.$type===handleType?t.nameID:t;
        let color=resolve(colorTarget),depth=resolve(p.depthBuffer??p.depthStencilBuffer);
        if(Array.isArray(color)){
            if(color.length!==1)fail('Use one color attachment for a Lens pass');
            color=resolve(color[0]);
        }
        const mip=p.miplevel??p.mipLevel??0,face=p.cubemapFace??p.cubemapFaceID??-1,slice=p.depthSlice??-1;
        if(p.colorLoadAction!==undefined||p.loadAction!==undefined){
            const args=[color,p.colorLoadAction??p.loadAction,p.colorStoreAction??p.storeAction];
            if(depth)args.push(depth);
            if(p.depthLoadAction!==undefined)args.push(p.depthLoadAction,p.depthStoreAction);
            queue(buffer,'SetRenderTarget',args,'RenderTargetIdentifier/RenderBufferLoadAction/RenderBufferStoreAction/'+
                (depth?'RenderTargetIdentifier/':'')+'RenderBufferLoadAction/RenderBufferStoreAction');
        }else queue(buffer,'SetRenderTarget',depth?[color,depth,mip,face,slice]:[color,mip,face,slice]);
        if(colorTarget?.useScaling){
            const viewport=colorTarget.pool.properties.currentViewportSize;
            const size=handleDimensions(colorTarget,viewport);
            queue(buffer,'SetViewport',[{x:0,y:0,width:size.x,height:size.y}]);
        }
    }
    function fullScreen(buffer,material,o){
        if(o.colorBuffer||o.colorBuffers)targetCommand(buffer,o.colorBuffer||o.colorBuffers,o);
        const identity=S.values.call('Matrix4x4','get_identity',null,[]);
        return queue(buffer,'DrawProcedural',[identity,material,o.shaderPassId??0,0,3,1,o.properties]);
    }

    function call(type,name,target,args,generic,param,extra){
        const x=S.get(target),[a,b,c,d,e]=args,key=name.slice(4);
        if(type===R+'TextureXR'){
            // Both Metal and Vulkan expand URP's XR sampler macros to
            // array textures even for a single game camera.
            if(name==='set_maxViews'){S.xrSlices=a;return}
            if(name==='get_slices')return S.xrSlices??1;
            if(name==='get_useTexArray')return 1;
            if(name==='get_dimension')return 5;
            fail(name);
        }
        if(type===U+'StencilStateData')return set(target,{$type:type,overrideStencilState:0,stencilReference:0,
            stencilCompareFunction:8,passOperation:0,failOperation:0,zFailOperation:0});
        if(Object.prototype.hasOwnProperty.call(stateFields,type.slice(R.length)))
            return stateCall(type.slice(R.length),name,x,target,args);
        if(type===U+'UniversalRenderer'&&name==='IsOffscreenDepthTexture')
            return +(S.get(a)?.targetTexture?.format===1);
        if(type===descriptorType)return graphAttributes(name,x,target,args);
        if(type===G+'BufferDesc'){
            if(name==='.ctor')return set(target,{...zero(type),count:a,stride:b,target:c??16});
            if(name==='GetHashCode'){
                let hash=2166136261;
                for(const n of [x.count,x.stride,x.target,x.usageFlags])hash=Math.imul(hash^n,16777619);
                return hash;
            }
        }
        if(type===G+'BufferHandle'){
            if(name==='get_nullHandle')return zero(type);
            const table=frames.length?current().graph?.buffers:null;
            if(name==='IsValid')return +!!table?.valid(x);
            if(name==='op_Implicit')return table?.valid(a)?table.resolve(a):null;
        }
        if(type===G+'TextureHandle'){
            if(name==='get_nullHandle')return zero(type);
            if(name==='IsValid')return +(!!frames.length&&!!current().graph?.valid(x));
            if(name==='op_Implicit'&&(!frames.length||!current().graph?.valid(a)))
                return generic===idType?zero(idType):null;
        }
        if(type===G+'RendererListHandle'&&name==='IsValid')return +(!!frames.length&&x?.list?.frame===current());
        if(type===U+'ScriptableRendererFeature2D'&&name==='.ctor'){
            x.injectionPoint2D=0;x.sortingLayerID=0;return;
        }
        if(type===U+'ScriptableRenderPass2D'&&name==='.ctor'){
            x.renderPassEvent2D=0;x.renderPassSortingLayerID=0;
        }
        if(type===U+'ScriptableRenderPass'||type===U+'ScriptableRenderPass2D')return configure(name,x,args);
        if(type===U+'ScriptableRendererFeature'){
            if(name==='get_isActive')return +active(x);
            if(name==='SetActive'){x.m_Active=!!a;return}
            if(name==='Dispose'&&!args.length)return dispose(x);
            return;
        }
        if(type===U+'ScriptableRenderer'){
            if(name==='EnqueuePass')return enqueue(x,a);
            if(x!==current().renderer)fail('Inactive renderer');
            return name==='get_cameraDepthTargetHandle'?current().depth:current().color;
        }
        if(type===U+'RenderingData'){
            const owner=frames.length&&x.cameraData?.renderer===current().renderer?current().data:x;
            return extra?S.ref(owner,key):attribute(name,owner,args);
        }
        if(type===U+'CameraData'||type===U+'UniversalCameraData')return viewCall(name,x,args,extra);
        if(type===U+'RenderingUtils'){
            if(name==='SetMaxRTHandlePoolCapacity'){
                if(capacity!==a){trimPool();capacity=a}
                return 1;
            }
            if(name==='SetViewAndProjectionMatrices')return projection(a,b,c,d);
            if(name==='SupportsRenderTextureFormat')
                return S.formats?S.formats.system(name,[a],'RenderTextureFormat'):S.host.device(name,a);
            if(name==='CreateDrawingSettings')return drawing(a,args.at(-1));
            return reallocate(args,extra);
        }
        if(type===allocType){
            if(name==='.ctor')return set(target,allocationInfo(a??'',true));
            return attribute(name,x,args);
        }
        if(type===handleType){
            if(name==='Release')return release(x);
            if(name==='op_Implicit'){
                if(!a||a.released)return generic===idType?zero(idType):null;
                if(generic===idType)return copy(a.nameID);
                return a.rt||(generic==='Texture'?a.externalTexture:null);
            }
            if(name==='GetScaledSize')return scaled(x,S.get(a)||x.referenceSize);
            if(name==='get_isMSAAEnabled')return +(x.owner&&x.rt?.antiAliasing>1);
            if(name==='get_rtHandleProperties')return copy(x.custom||x.pool?.properties||shared.properties);
            if(name==='SetCustomHandleProperties'){x.custom=copy(S.get(a));return}
            if(name==='ClearCustomHandleProperties'){x.custom=null;return}
            return attribute(name,x,args);
        }
        if(type===R+'RTHandles'||type===poolType){
            if(name==='.ctor')return newPool();
            const pool=type===poolType?x:shared;
            if(name==='Dispose')return dispose(pool);
            if(name==='Release')return release(a);
            if(name==='GetMaxWidth'||name==='get_maxWidth')return pool.maximum.x;
            if(name==='GetMaxHeight'||name==='get_maxHeight')return pool.maximum.y;
            if(name==='get_rtHandleProperties')return copy(pool.properties);
            if(name==='Initialize'){
                if(pool.automatic.size)fail('Release automatic handles before reinitializing');
                pool.maximum=M.v2(a,b);pool.initialized=true;return;
            }
            if(name==='ResetReferenceSize')return setReference(pool,a,b,true,true);
            if(name==='SetReferenceSize')return setReference(pool,a,b,c);
            if(name==='CalculateRatioAgainstMaxSize')return M.v2(a/pool.maximum.x,b/pool.maximum.y);
            const o=unpack(extra,args);
            if(name==='CalculateDimensions')return handleDimensions({...o,useScaling:true},pool.maximum);
            if(name!=='Alloc')fail(name);
            if(param==='Texture'||!a?.target&&['Texture2D','Texture3D','Cubemap'].includes(a?.$type)){
                if(!a)fail('Missing external texture');
                return {...handle(a,false,a.name,null,pool),rt:null,externalTexture:a};
            }
            if(a?.target)return handle(a,!!o.transferOwnership,o.name,null,pool);
            // A RenderTargetIdentifier is a late-bound reference. Renderer
            // features often allocate it in Create before any camera exists.
            // Unity leaves rt null even for identifiers wrapping a native RT.
            if(a?.$type===idType)return {...handle(null,false,o.name,null,pool),nameID:copy(a),external:true};
            return allocate(allocation(pool,o,args),o,pool);
        }
        if(type===R+'CoreUtils'){
            if(name==='CreateEngineMaterial'){
                const shader=typeof a==='string'?S.call('Shader','Find',null,[a]):a;
                return shader?S.call('Material','.ctor',null,[shader]):null;
            }
            if(name==='Destroy'){if(a)S.call('Object','Destroy',null,[a]);return}
            if(name==='SetKeyword')return keyword(a,b,c,d);
            const opts=unpack(extra,args);
            if(name==='DrawFullScreen')return fullScreen(a,b,opts);
            if(name==='SetRenderTarget')targetCommand(a,b,opts);
            const flags=opts.clearFlag??0;
            if(!flags)return;
            return S.commands.call(R+'CommandBuffer','ClearRenderTarget',a,[!!(flags&2),!!(flags&1),opts.clearColor||color(0,0,0,0)]);
        }
        if(type===R+'Blitter'){
            if(name==='GetBlitMaterial')return {$type:'Material',$copyMaterial:true};
            const o=unpack(extra,args);
            if('material' in o&&!o.material)fail('A blit material was not assigned');
            if(!Number.isFinite(o.mipLevel??0))fail('Use a finite blit mip level');
            const source='source' in o?o.source:o.material&&
                (S.visual.call('Material','GetTexture',o.material,['_BlitTexture'])||
                S.visual.shaderValue('GetGlobalTexture','_BlitTexture'));
            if(!source)fail('Bind a color source for the blit');
            const currentTarget=name==='BlitTexture'&&!('destination' in o);
            const options={currentTarget,mipLevel:o.mipLevel,scaleBias:copy(o.scaleBias),
                viewport:o.destViewport&&{...o.destViewport},bilinear:o.bilinear};
            const input=[source,o.destination,o.material,o.pass,options];
            if(a?.$graphCommand){
                if(a.frame!==current())fail('Expired graph command buffer');
                return commandBlit(input,a.state||(a.state={camera:a.frame.camera,graph:true}));
            }
            return S.commands.call(R+'CommandBuffer','FeatureBlit',a.buffer||a,input);
        }
        if(type===R+'ShaderTagId'){
            if(name==='op_Explicit')return a==null||typeof a==='string'?{...zero(type),name:internTag(a).name}:tagName(a);
            if(name==='.ctor')return set(target,{...zero(type),name:internTag(a).name});
            if(name==='get_name')return tagName(x);
            if(name==='GetHashCode')return tagCode(x);
            const same=tagEqual(x||a,x?a:b);
            return +(name==='op_Inequality'?!same:same);
        }
        const renderKey=type.slice(R.length);
        if(Object.prototype.hasOwnProperty.call(compareKeys,renderKey)){
            if(name==='Equals')return +setupEqual(x,a);
            if(name==='GetHashCode')return setupCode(x);
            if(name==='op_Equality'||name==='op_Inequality')return +(setupEqual(a,b)===(name==='op_Equality'));
        }
        if(type===R+'RenderQueueRange'){
            if(name==='.ctor')return set(target,range(a,b));
            if(name==='get_all')return range();
            if(name==='get_opaque')return range(0,2500);
            if(name==='get_transparent')return range(2501,5000);
            if(name==='set_lowerBound'||name==='set_upperBound')queueBound(a,key);
            return attribute(name,x,args);
        }
        if(type===R+'SortingLayerRange'){
            if(name==='.ctor')return set(target,layerRange(a,b));
            if(name==='get_all')return layerRange();
            return attribute(name,x,args);
        }
        if(type===R+'FilteringSettings'){
            if(name==='get_defaultValue')return filter();
            if(name==='.ctor')return set(target,filter(a,b,c,d));
            if(key==='excludeMotionVectorObjects'||key==='forceAllMotionVectorObjects'){
                if(name.startsWith('get_'))return +!!x[key];
                x[key]=+!!a;return;
            }
            if(key==='batchLayerMask'||key==='renderingLayerMask'){
                if(name.startsWith('get_'))return x[key]>>>0;
                x[key]=a>>>0;return;
            }
            return attribute(name,x,args);
        }
        if(type===R+'CullingResults'){
            if(name==='Equals'){
                const other=a?.$box?a.value:a;
                return +(other?.$type===type&&x.identity===other.identity);
            }
            if(name==='GetHashCode')return x.identity|0;
            return visibility.call(name,x.records,args);
        }
        if(type===R+'ShadowSplitData'){
            if(!Number.isInteger(a)||a<0||a>=(x.m_CullingPlaneCount||0))
                throw S.exception('Shadow plane index is out of range','System.ArgumentException');
            return planeCall(x,'planes',x.m_CullingPlaneCount,name==='SetCullingPlane',a,b);
        }
        if(type===R+'CameraProperties')return cameraProperty(name,x,args);
        if(type===R+'ScriptableCullingParameters')return parameterCall(name,x,args);
        if(type===R+'DrawingSettings'){
            if(name==='.ctor')return set(target,drawing(a,b));
            if(name==='SetShaderPassName'||name==='GetShaderPassName'){
                if(!Number.isInteger(a)||a<0||a>=16)
                    throw S.exception('Shader pass index must be between 0 and 15','System.ArgumentOutOfRangeException');
                if(name==='SetShaderPassName'){x.tags=x.tags.slice();x.tags[a]=copy(b);return}
                return copy(passTag(x,a));
            }
            return attribute(name,x,args);
        }
        if(type===R+'SortingSettings')return name==='.ctor'?set(target,sortCamera(a)):attribute(name,x,args);
        if(type===R+'RendererListParams')return set(target,{...zero(type),cullingResults:a,drawSettings:copy(b),filteringSettings:copy(c),
            tagName:zero(R+'ShaderTagId'),isPassTagName:0,tagValues:null,stateBlocks:null});
        if(type===R+'RendererList')return +(!!frames.length&&x?.frame===current());
        if(type===R+'CommandBufferHelpers'){
            if(name==='GetNativeCommandBuffer')return a.buffer||a;
            const kind=name==='GetComputeCommandBuffer'?'ComputeCommandBuffer':name==='GetUnsafeCommandBuffer'?'UnsafeCommandBuffer':'RasterCommandBuffer';
            return {$type:R+kind,buffer:a,m_WrappedCommandBuffer:a};
        }
        if(type===R+'ComputeCommandBuffer'||type===R+'IComputeCommandBuffer'||type===R+'IUnsafeCommandBuffer'||
            type===R+'UnsafeCommandBuffer'||type===R+'RasterCommandBuffer'||
            type===R+'IBaseCommandBuffer'||type===R+'IRasterCommandBuffer'){
            if(x.buffer)return S.commands.call(R+'CommandBuffer',name,x.buffer,args,param,generic,extra);
            return graphCommand(x,name,args,param,extra);
        }
        if(current().graph)return current().graph.call(type,name,target,args,generic,param,extra);
        fail(type+'.'+name);
    }
    const api={trimPool,writable,initializeImage,initialize,byIndex,settings,publish,graphCommand,initColor,initParameters,colorEdit,handles,zero,call,renderer,begin,beginPipeline,open,close,prepare,before,after,
        output,append,parameters,contextCall,rendererList,drawList,clear,dimensions,graphDescriptor,depthBits,clearCommand,copyCommand,commandBlit,blit,drawTriangle,texture,dispose,assign};
    return api;
}
