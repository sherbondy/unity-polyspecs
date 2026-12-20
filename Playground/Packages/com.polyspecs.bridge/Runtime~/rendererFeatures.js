// URP scripts execute on the Unity-shaped camera and explicit game targets.
// Resource plans are per camera. The physical viewer is never a source.
function polyRendererFeatures(M,S){
    const {copy,ar,color,v,q}=M;
    const U='Rendering.Universal.',R='Rendering.',G='Rendering.RenderGraphModule.';
    const idType=R+'RenderTargetIdentifier',handleType=R+'RTHandle';
    const known=new Set(['ScriptableRenderer','ScriptableRenderPass','ScriptableRendererFeature','CameraData',
        'RenderingData','RenderingUtils','ShaderTagId','RTHandle','RTHandles','CoreUtils','Blitter','ProfilingSampler',
        'ProfilingScope','RenderQueueRange','FilteringSettings','DrawingSettings','SortingSettings','RendererList',
        'RenderStateBlock','StencilState','DepthState','RenderTargetBlendState','BlendState','RasterState','StencilStateData',
        'RendererListParams','CommandBufferHelpers','IBaseCommandBuffer','IRasterCommandBuffer','UnsafeCommandBuffer','RasterCommandBuffer','ContextContainer','UniversalCameraData','UniversalRenderingData',
        'UniversalResourceData','UniversalRenderer','CullContextData','ScriptableCullingParameters']);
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
        for(const k of Object.keys(stateFields[x.$type.slice(R.length)]))
            h=Math.imul(h,397)^(typeof x[k]==='number'?x[k]:stateHash(x[k]));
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
        if(Object.prototype.hasOwnProperty.call(stateFields,k))return newState(k,false);
        return {$type:type,$struct:true};
    };
    const fail=msg=>{throw S.exception('URP: '+msg)};
    const renderers=new Map(),frames=[],plans=new Map(),copies=new Map();
    const options=S.doc.featureSets||[];
    const hook=(o,key)=>S.doc.types?.[o.$type]?.['$'+key];
    function invoke(o,key,...args){
        const id=hook(o,key);
        if(id!==undefined)return S.run(id,[o,...args]);
    }
    function initialize(){
        const seen=new Set();
        for(const indices of options)for(const id of indices){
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
            const features=(options[list]||[]).map(id=>S.assets[id]);
            obj={$type:U+'ScriptableRenderer',features,waiting:[],contextPools:[]};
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
    function begin(){
        for(const [id,t] of published){
            if(S.visual.shaderValue('GetGlobalTexture',id)===t)S.visual.shaderValue('SetGlobalTexture',id,null);
        }
        used=0;published.clear();plans.clear();copies.clear();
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
        if(a?.target)a=S.targets.describe(a);
        // These are public Unity fields. Keep scale, dimensions and format
        // independent on value copies even when a custom pass edits them.
        const desc={...zero(descriptorType),sizeMode:0,width:0,height:0,scale:M.v2(),slices:1,dimension:2,
            format:0,filterMode:0,wrapMode:0,msaaSamples:1,clearBuffer:false,clearColor:color(0,0,0,0),
            enableRandomWrite:false,bindTextureMS:false,useMipMap:false,useDynamicScale:false};
        if(a?.$type==='RenderTextureDescriptor'){
            return Object.assign(desc,{width:a.width,height:a.height,dimension:a.dimension,slices:a.volumeDepth,
                format:a.depthStencilFormat||a.graphicsFormat,scale:M.v2(1,1),filterMode:1,wrapMode:1,anisoLevel:1,
                useMipMap:a.useMipMap,autoGenerateMips:a.autoGenerateMips,bindTextureMS:a.bindMS,
                msaaSamples:a.msaaSamples,enableRandomWrite:a.enableRandomWrite,useDynamicScale:a.useDynamicScale,
                clearBuffer:true,clearColor:color(0,0,0,1),disableFallBackToImportedTexture:true});
        }
        if(Number.isInteger(a)&&Number.isInteger(b))return Object.assign(desc,{width:a,height:b,useDynamicScale:!!c});
        if(a?.x!==undefined&&a?.y!==undefined)return Object.assign(desc,{sizeMode:1,scale:copy(a),useDynamicScale:!!b});
        fail('Use pixel dimensions, scale or a texture descriptor');
    }
    function dimensions(desc){
        if(!desc.sizeMode)return M.v2(desc.width,desc.height);
        if(desc.sizeMode!==1)fail('Use a fixed size or camera scale');
        const view=current().view.cameraTargetDescriptor;
        return M.v2(M.round(view.width*desc.scale.x),M.round(view.height*desc.scale.y));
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
    function handleSize(h){
        return M.v2(h.rt?.width??h.width??0,h.rt?.height??h.height??0);
    }
    function handle(t,owner=false,name='',camera=null){
        const id=zero(idType);
        if(t)id.texture=t;
        else id.builtin=2;
        return {$type:handleType,rt:t,name:name||t?.name||'',nameID:id,owner,camera};
    }
    function release(h){
        if(!h||h.released||h.camera)return;
        if(h.owner)S.targets.release(h.rt,true);
        copies.delete(h.rt);h.rt=null;h.released=true;
    }
    function allocate(d,settings={}){
        if(d.msaaSamples>1||d.dimension!==2||d.enableRandomWrite||d.volumeDepth!==1)
            fail('RTHandles need a single-sample 2D color target');
        const t=S.targets.call('RenderTexture','.ctor',null,[d]);
        t.name=settings.name||'Pass target';
        t.filter=settings.filterMode??0;t.wrap=settings.wrapMode??1;
        try{S.targets.create(t)}catch(e){S.targets.release(t,true);throw e}
        return handle(t,true,t.name);
    }
    const unpack=(names,args)=>Object.fromEntries((names||'').split(' ').map((n,i)=>[n,S.get(args[i])]));
    function reallocate(args,names){
        const old=S.get(args[0]),o=unpack(names,args);
        const d=args.map(S.get).find(a=>a?.$type==='RenderTextureDescriptor');
        if(!d||o.scaleFactor||o.scaleFunc)fail('Use a fixed-size RTHandle descriptor');
        const t=old?.rt;
        if(t&&t.created&&t.filter===(o.filterMode??0)&&t.wrap===(o.wrapMode??1)&&
            t.width===d.width&&t.height===d.height&&t.graphicsFormat===d.graphicsFormat&&
            t.depth===d.depthBufferBits&&t.antiAliasing===d.msaaSamples&&!!t.useMipMap===!!d.useMipMap&&
            (!o.name||t.name===o.name))return 0;
        release(old);
        S.write(args[0],allocate(d,o));return 1;
    }
    function texture(h,frame){
        if(!h)fail('Missing texture handle');
        if(h.graph&&h.graph!==frame.graph?.graph)fail('Expired graph texture');
        if(h.$type===handleType){
            if(h.released||h.rt?.$dead)fail('Released RTHandle');
            if(h.depth)fail('Depth is an attachment only');
            if(h.camera&&h.camera!==frame.camera)fail('Stale camera color');
            if(h.rt?.graph&&h.rt.graph!==frame.graph?.graph)fail('Expired graph RTHandle');
            if(h.rt)return h.rt;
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
        for(const feature of r.features)if(active(feature))invoke(feature,'OnCameraPreCull',r,S.ref(f.data,'cameraData'));
        for(const feature of r.features)if(active(feature))invoke(feature,'AddRenderPasses',r,f.ref);
        f.sorted=true;
        if(S.doc.renderCompatibility)
            for(const feature of r.features)if(active(feature))invoke(feature,'SetupRenderPasses',r,f.ref);
        // Compatibility setup follows enqueue order. Configure runs after
        // the stable sort, for every pass, before the first Execute.
        if(S.doc.renderCompatibility&&f.passes.length)runBuffer(cmd=>{
            for(const p of f.passes)invoke(p,'OnCameraSetup',cmd,f.ref);
        });
        f.passes.sort((a,b)=>a.renderPassEvent-b.renderPassEvent);
        if(S.doc.renderCompatibility&&f.passes.length)runBuffer(cmd=>{
            for(const p of f.passes)invoke(p,'Configure',cmd,copy(f.view.cameraTargetDescriptor));
        });
    }
    function runPass(p){
        const f=current();
        f.event=p.renderPassEvent;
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
        }finally{
            f.target=f.panel;
            S.targets.select(before?.$dead?null:before);
        }
    }
    function before(){
        for(const pass of current().passes)if(pass.renderPassEvent<250)runPass(pass);
    }
    function after(){
        const f=current();
        for(const pass of f.passes)if(pass.renderPassEvent>=250)runPass(pass);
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
        finally{frames.pop()}
    }

    // Carry camera colors through identity copies on the GPU. A destination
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
        const defaults=S.doc.filterMaterials?.[id];
        if(defaults)for(const name in defaults){
            const value=defaults[name],field=['_Color','_BaseColor','_MainColor'].includes(name)?'color':'@'+name;
            if(field==='color')m.color=color(...value);
            else m.values[field]??=value;
        }
        const grade=x.$grade||S.doc.colorPasses?.[id];
        if(!grade)return;
        m.$grade=grade;
        const range=x.$range||S.doc.colorRanges?.[id];
        if(!range)return;
        m.$range=range;
        m.values['@'+range.name]??=range.initial;
    }
    function materialColor(m){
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
        if(!x.$grade)return;
        if(name.startsWith('Set')||name.startsWith('set_')||name==='EnableKeyword'||name==='DisableKeyword'||
            name==='CopyPropertiesFromMaterial'||name==='Lerp'){
            if((name==='SetFloat'||name==='SetInt')&&x.$range&&S.visual.propertyName(key)===x.$range.name)return;
            fail('Rebuild for this change to the captured color pass. '+(x.$range?'Animate '+x.$range.name+' only.':'Its inputs are fixed.'));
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
    function blit(input,output,mat=null,pass=0,exact=false,options=null){
        const f=current(),a=texture(input,f),b=texture(output,f);
        const seq=kernelPasses(mat,pass,options);
        if(!seq&&pass>0)fail('Use a measured shader pass');
        if(!a||!b)fail('A color copy requires live source and destination targets');
        const grade=materialColor(mat);
        if(mat&&!mat.$copyMaterial&&!grade&&!seq)fail('A custom blit material needs a supported color transform or filter');
        if(a===b&&!grade&&!seq)return;
        if(exact&&(a.width!==b.width||a.height!==b.height))fail('CopyPass requires equal dimensions');
        const plan=f.plans.get(a)||copies.get(a);
        if(plan){
            const data=plan.data;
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
            else assign(b,plan);
            return;
        }
        if(grade||seq)fail('A color transform requires a rendered camera source');
        if(a.virtual||b.virtual||b===f.panel)fail('A camera color needs a recorded view or an explicit target');
        f.plans.delete(b);copies.delete(b);
        S.targets.blit(a,b,undefined,undefined,exact);
    }
    function copyCommand(op,args){
        if(!frames.length)return false;
        const f=current(),[a,b,c,d]=args;
        if(!a||!b)return false;
        const src=texture(a,f),dst=texture(b,f);
        if(!f.plans.has(src)&&!copies.has(src)&&!dst?.virtual)return false;
        if(c?.x!==undefined)fail('Camera copies require a full rectangle');
        blit(src,dst,c,d,op==='CopyTexture');return true;
    }
    const range=(lo=0,hi=5000)=>({...zero(R+'RenderQueueRange'),lowerBound:lo,upperBound:hi});
    const filter=(queue,mask=-1,bits=4294967295)=>({...zero(R+'FilteringSettings'),renderQueueRange:queue?.value??queue??range(),
        layerMask:mask,renderingLayerMask:bits});
    function drawing(ids,sort){
        const tags=Array.isArray(ids)?ids.slice():[ids];
        return {...zero(R+'DrawingSettings'),tags,sortingSettings:typeof sort==='number'?{criteria:sort}:sort,
            overrideShader:null,overrideShaderPassIndex:0,overrideMaterial:null,overrideMaterialPassIndex:0,perObjectData:0,enableInstancing:true,enableDynamicBatching:false};
    }
    // Unity stores planar layer distances relative to the world origin.
    // Spherical distances remain relative to the camera (zero uses the far plane).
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
        S.write(out,{...zero(R+'ScriptableCullingParameters'),camera,
            cullingMask:lens.mask>>>0,isOrthographic:!!lens.ortho,cullingMatrix:m,
            origin:copy(pose.p),shadowDistance:lens.far,maximumVisibleLights:-1,
            planes:S.cameras.geometry('CalculateFrustumPlanes',[m]),cullingPlaneCount:6,
            layerDistances:layers,spherical,forward:axis});
        return 1;
    }
    function parameterCall(name,p,args){
        const [a,b]=args;
        if(name==='set_cullingMask'){p.cullingMask=a>>>0;return}
        if(name==='set_cullingPlaneCount'){
            if(!Number.isInteger(a)||a<0||a>10)fail('Use zero to ten culling planes');
            p.cullingPlaneCount=a;return;
        }
        if(name==='GetCullingPlane'||name==='SetCullingPlane'){
            if(!Number.isInteger(a)||a<0||a>=p.cullingPlaneCount)fail('Culling plane index is out of range');
            if(name==='GetCullingPlane')return copy(p.planes?.[a]||{$type:'Plane',normal:v(),distance:0});
            p.planes=(p.planes||[]).slice();p.planes[a]=copy(b);return;
        }
        if(name==='GetLayerCullingDistance'||name==='SetLayerCullingDistance'){
            if(!Number.isInteger(a)||a<0||a>=32)fail('Culling layer is out of range');
            if(name==='GetLayerCullingDistance')return p.layerDistances?.[a]??0;
            p.layerDistances=p.layerDistances?.slice()||Array(32).fill(0);p.layerDistances[a]=b;return;
        }
        return attribute(name,p,args);
    }
    function cull(p){
        const f=current();
        if(!p||p.camera!==f.camera)fail('Use culling parameters from the current camera');
        if(++f.culls>32)fail('Use at most 32 custom culls per camera');
        const planes=p.planes.slice(0,p.cullingPlaneCount).filter(Boolean),visible=new Set();
        // Freeze visibility at Cull(), even if the parameters are reused by
        // another pass before its renderer list executes.
        S.readSpace(()=>{
            const inside=S.targets.selection(f.camera,planes,p);
            for(const node of S.visible)if(inside(node))visible.add(node);
        });
        return {...zero(R+'CullingResults'),camera:f.camera,frame:f,visible};
    }
    function listOverrides(param){
        if(param.stateBlock)return ()=>copy(param.stateBlock);
        if(param.stateBlocks==null&&param.tagValues==null)return null;
        if(param.stateBlocks==null||param.tagValues==null)fail('Supply both tag values and state blocks');
        // A Temp allocation may be disposed immediately after CreateRendererList.
        // Take a deep value snapshot now, before recording more graph passes.
        const tags=S.buffers.toArray(param.tagValues),states=S.buffers.toArray(param.stateBlocks);
        if(tags.length!==states.length)fail('Each renderer list tag needs one state block');
        if(!tags.length)return null;
        const key=(param.tagName?.name||'').toLowerCase(),pass=!!param.isPassTagName;
        const choices=tags.map(v=>(v?.name||'').toLowerCase());
        if(pass&&key&&key!=='lightmode')fail('Use the LightMode pass tag or a subshader tag');
        return (material,info)=>{
            const value=pass?info?.main:material.tags?.[key]||info?.tags?.[key];
            const i=choices.findIndex(v=>!v||v===(value||'').toLowerCase());
            return i<0?null:states[i];
        };
    }
    function rendererList(param){return S.readSpace(()=>readRenderers(param))}
    function readRenderers(param){
        const f=current(),config=param.filteringSettings||filter(),draw=copy(param.drawSettings||param.drawingSettings||{});
        const results=param.cullingResults;
        if(!results||results.camera!==f.camera||results.frame!==f)fail('Culling results from a different frame or camera');
        const queue=config.renderQueueRange,planes=results.visible?null:S.targets.planesFor(f.camera),nodes=[],items=[];
        const tags=(draw.tags||[]).map(t=>t?.name?.toLowerCase()||'');
        const overrides=listOverrides(param);
        const inside=planes&&S.targets.selection(f.camera,planes);
        let commands=!!(draw.overrideMaterial||draw.overrideShader);
        for(const node of results.visible||S.visible){
            if(!(config.layerMask&(1<<node.layer)))continue;
            if(!(config.renderingLayerMask&(node.renderingLayerMask??1))||!node.parts?.length)continue;
            if(inside&&!inside(node))continue;
            const first=items.length;
            for(let i=0;i<node.parts.length;i++){
                const part=node.parts[i],material=part.material||S.visual.getMaterial(part,false);
                const order=material.queue??part.queue??(part.transparent?3000:2000);
                if(order<queue.lowerBound||order>queue.upperBound)continue;
                const info=S.doc.shaderInfo?.[material.shader?.name];
                const primary=info?.main;
                if(tags.length&&!tags.some(t=>!t||t===primary||!primary&&
                    ['universalforward','universalforwardonly','lightweightforward','srpdefaultunlit'].includes(t)))continue;
                if(primary&&material.disabled?.has(primary))continue;
                const state=overrides?.(material,info);
                if(state?.mask)commands=true;
                items.push({node,material,i,state,order});
            }
            if(first===items.length)continue;
            if(items.length-first!==node.parts.length)commands=true;
            nodes.push(node);
        }
        if(draw.sortingSettings?.criteria&2)items.sort((a,b)=>a.order-b.order);
        return {$type:R+'RendererList',frame:f,nodes,draw,items,commands};
    }
    // Exports are allocated lazily. Retain storage across frames while
    // a global is in use, release unused attachments after the camera list.
    const slots=[],published=new Map();
    let used=0;
    function trim(){
        while(slots.length>used)release(slots.pop());
    }
    function publish(src,id){
        if(!src||src.depth===true)fail('Publish a color texture');
        let value=src;
        if(src.virtual){
            const f=current(),plan=f.plans.get(src);
            if(!plan)fail('A global texture needs recorded color contents');
            if(!src.exported){
                const i=used++,w=src.width,h=src.height;
                const slot=slots[i];
                if(!slot?.rt||slot.rt.$dead||slot.rt.width!==w||slot.rt.height!==h||slot.rt.sRGB!==!!src.sRGB){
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
        if(src.virtual)published.set(id,value);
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
            state.layer.project===state.project&&state.layer.viewport===state.viewport)return state.layer;
        const p=state.project;
        // With clip.z = clip.w a triangle only contributes on the far
        // plane. Render it beneath the opaque pass without retaining depth.
        const background=!!(p&&(p.m32||p.m33)&&p.m20===p.m30&&p.m21===p.m31&&p.m22===p.m32&&p.m23===p.m33);
        const v=state.viewport;
        const drawViewport=v?[v.x/dst.width,v.y/dst.height,v.width/dst.width,v.height/dst.height]:null;
        const row={background,view:state.matrix,project:p,viewport:v,drawViewport,graphDraws:new Set()};
        if(rows.length>=7)fail('Too many camera views on a graph attachment');
        rows.push(row);
        state.layer=row;
        return row;
    }
    function graphCommand(buffer,name,args,param=''){
        const f=current();
        if(!buffer?.$graphCommand||buffer.frame!==f)fail('Expired graph command buffer');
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
        if(name==='DrawRendererList')return drawList(a,dst,buffer);
        if(name==='ClearRenderTarget'){
            const flags=param.endsWith('RTClearFlags')||typeof b==='object';
            if(flags&&!(a&1)||!flags&&!b)return;
            const value=flags?b:c;
            if(Array.isArray(value)&&value.length!==1)fail('Expected one clear color');
            clear(dst,Array.isArray(value)?value[0]:value,true);
            state.clear=true;state.pass=null;
            return;
        }
        const draw=name==='DrawRenderer'||name==='DrawMesh'||name==='DrawMeshInstanced';
        if(draw&&!f.plans.has(dst))assign(dst,{camera:f.camera,data:{featureList:new Set()}});
        const previous=S.targets.active;
        const start=S.commands.draws.length;
        try{
            if(draw){
                const r=state.viewport;
                if(r&&!r.x&&!r.y&&r.width===dst.width&&r.height===dst.height)state.viewport=null;
                state.inlineView=dst.virtual&&!!(state.viewport||state.project||state.matrix);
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
    function drawList(list,dest,source){
        const f=current();
        if(!list||list.frame!==f)fail('Expired renderer list');
        const dst=dest||S.targets.active||f.target;
        const entry=f.plans.get(dst);
        const custom=source?.state;
        const transformed=!!(custom?.viewport||custom?.matrix||custom?.project);
        if(transformed&&!list.commands&&dst!==f.panel&&(!entry||entry.data.featureList?.size===0&&!entry.data.graphDraws)){
            const viewport=custom.viewport;
            const data={...entry?.data,featureList:new Set(list.nodes),mask:-1};
            if(custom.matrix)data.customView=custom.matrix;
            if(custom.project)data.customProjection=custom.project;
            if(viewport)data.drawViewport=[viewport.x/dst.width,viewport.y/dst.height,viewport.width/dst.width,viewport.height/dst.height];
            assign(dst,{camera:f.camera,data});
        }else if(list.commands||transformed){
            const {overrideMaterial,overrideShader,overrideShaderPassIndex,overrideMaterialPassIndex}=list.draw;
            if(overrideMaterial&&overrideMaterialPassIndex>0||!overrideMaterial&&overrideShader&&overrideShaderPassIndex>0)
                fail('Use shader pass zero');
            const graph=dest&&dst===f.target,buffer=source||{$graphCommand:true,frame:f};
            const ctx={camera:f.camera},before=S.targets.active;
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
    function contextCall(name,args){
        if(name==='Cull')return cull(S.get(args[0]));
        if(name==='CreateRendererList')return rendererList(S.get(args[0]));
        if(args[3])fail('Render-state overrides need a material pass');
        const param={cullingResults:S.get(args[0]),drawSettings:S.get(args[1]),filteringSettings:S.get(args[2])};
        if(args.length===4)param.stateBlock=S.get(args[3]);
        if(args.length===5)Object.assign(param,{tagName:{name:'RenderType'},tagValues:args[3],stateBlocks:args[4]});
        if(args.length===7)Object.assign(param,{tagName:args[3],isPassTagName:args[4],tagValues:args[5],stateBlocks:args[6]});
        return drawList(rendererList(param));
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
                p.profilingSampler={$type:R+'ProfilingSampler',name:p.$type?.split(/[.+]/).pop()||'ScriptableRenderPass'};
                p.renderPassEvent=300;p.clearFlag=0;p.clearColor=color(0,0,0,1);p.input=0;p.requiresIntermediateTexture=false;return;
            case 'get_passName':return p.profilingSampler?.name??p.$type?.split(/[.+]/).pop()??'ScriptableRenderPass';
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
        if(x.$graphBuilder)return x.close();
        if(x.$type===R+'ProfilingScope')return;
        if(x.$feature&&!x.$disposed){x.$disposed=true;invoke(x,'Dispose',1)}
    }

    function call(type,name,target,args,generic,param,extra){
        const x=S.get(target),[a,b,c,d,e]=args,key=name.slice(4);
        if(type===U+'StencilStateData')return set(target,{$type:type,overrideStencilState:0,stencilReference:0,
            stencilCompareFunction:8,passOperation:0,failOperation:0,zFailOperation:0});
        if(Object.prototype.hasOwnProperty.call(stateFields,type.slice(R.length)))
            return stateCall(type.slice(R.length),name,x,target,args);
        if(type===U+'UniversalRenderer'&&name==='IsOffscreenDepthTexture')
            return +(S.get(a)?.targetTexture?.format===1);
        if(type===descriptorType)return graphAttributes(name,x,target,args);
        if(type===G+'TextureHandle'){
            if(name==='get_nullHandle')return zero(type);
            if(name==='IsValid')return +(!!frames.length&&!!current().graph?.valid(x));
            if(name==='op_Implicit'&&(!frames.length||!current().graph?.valid(a)))
                return generic===idType?zero(idType):null;
        }
        if(type===G+'RendererListHandle'&&name==='IsValid')return +(!!frames.length&&x?.list?.frame===current());
        if(type===U+'ScriptableRenderPass')return configure(name,x,args);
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
            if(name==='SupportsRenderTextureFormat')
                return S.formats?S.formats.system(name,[a],'RenderTextureFormat'):S.host.device(name,a);
            if(name==='CreateDrawingSettings')return drawing(a,args.at(-1));
            return reallocate(args,extra);
        }
        if(type===handleType){
            if(name==='Release')return release(x);
            if(name==='op_Implicit'){
                if(!a||a.released)return generic===idType?zero(idType):null;
                return generic===idType?copy(a.nameID):a.rt;
            }
            if(name==='get_useScaling')return 0;
            if(name==='GetScaledSize'&&a)return copy(a);
            if(name==='GetScaledSize'||name==='get_referenceSize')return handleSize(x);
            if(name==='get_isMSAAEnabled')return +(x.rt?.antiAliasing>1);
            if(name==='get_rtHandleProperties')return {...zero(R+'RTHandleProperties'),rtHandleScale:q(1,1,1,1)};
            return attribute(name,x,args);
        }
        if(type===R+'RTHandles'){
            if(name==='Release')return release(a);
            const o=unpack(extra,args);
            if(a?.target)return handle(a,!!o.transferOwnership,o.name);
            // A RenderTargetIdentifier is a late-bound reference. Renderer
            // features often allocate it in Create before any camera exists.
            // Unity leaves rt null even for identifiers wrapping a native RT.
            if(a?.$type===idType)return {...handle(null,false,o.name),nameID:copy(a),external:true};
            const desc=args.map(S.get).find(p=>p?.$type==='RenderTextureDescriptor')||
                S.targets.descriptor([o.width,o.height,0,o.depthBufferBits??0]);
            if(o.scaleFactor||o.scaleFunc||o.info)fail('Use a fixed-size RTHandle descriptor');
            if(o.colorFormat)S.targets.call('RenderTextureDescriptor','set_graphicsFormat',desc,[o.colorFormat]);
            if(o.enableRandomWrite||o.slices>1||o.msaaSamples>1||o.dimension&&o.dimension!==2)
                fail('Only a single 2D color attachment is available');
            return allocate(desc,o);
        }
        if(type===R+'CoreUtils'){
            if(name==='CreateEngineMaterial'){
                const shader=typeof a==='string'?S.call('Shader','Find',null,[a]):a;
                return shader?S.call('Material','.ctor',null,[shader]):null;
            }
            if(name==='Destroy'){if(a)S.call('Object','Destroy',null,[a]);return}
            const opts=unpack(extra,args);
            if(name==='SetRenderTarget'){
                const target=b?.$type===handleType?b.nameID:b;
                S.commands.call(R+'CommandBuffer','SetRenderTarget',a,[target]);
            }
            const flags=opts.clearFlag??0;
            return S.commands.call(R+'CommandBuffer','ClearRenderTarget',a,[!!(flags&2),!!(flags&1),opts.clearColor||color(0,0,0,0)]);
        }
        if(type===R+'Blitter'){
            if(name==='GetBlitMaterial')return {$type:'Material',$copyMaterial:true};
            const o=unpack(extra,args);
            if('material' in o&&!o.material)fail('A blit material was not assigned');
            if(o.mipLevel||o.destViewport)fail('Use the entire image at mip zero');
            if(o.scaleBias&&(o.scaleBias.x!==1||o.scaleBias.y!==1||o.scaleBias.z||o.scaleBias.w))
                fail('Use the whole image for a camera blit');
            const dst=name==='BlitTexture'?current().target:c;
            if(a?.$graphCommand){
                if(a.frame!==current())fail('Expired graph command buffer');
                return blit(b,dst,o.material,o.pass);
            }
            return S.commands.call(R+'CommandBuffer','FeatureBlit',a.buffer||a,[b,dst,o.material,o.pass]);
        }
        if(type===R+'ProfilingSampler')return name==='.ctor'?{$type:type,name:a}:x.name;
        if(type===R+'ProfilingScope')return name==='.ctor'?set(target,zero(type)):dispose(x);
        if(type===R+'ShaderTagId'){
            if(name==='op_Explicit')return typeof a==='string'?{...zero(type),name:a}:a?.name||'';
            if(name==='.ctor')return set(target,{...zero(type),name:a||''});
            if(name==='get_name')return x.name||'';
            if(name==='GetHashCode'){
                let h=0;for(const ch of x.name||'')h=(Math.imul(h,31)+ch.charCodeAt(0))|0;
                return h;
            }
            const same=((x||a)?.name||'')===((x?a:b)?.name||'')&&(x?a:b)?.$type===type;
            return +(name==='op_Inequality'?!same:same);
        }
        if(type===R+'RenderQueueRange'){
            if(name==='get_all')return range();
            if(name==='get_opaque')return range(0,2500);
            if(name==='get_transparent')return range(2501,5000);
            return attribute(name,x,args);
        }
        if(type===R+'FilteringSettings'){
            if(name==='get_defaultValue')return filter();
            if(name==='.ctor')return set(target,filter(a,b,c));
            return attribute(name,x,args);
        }
        if(type===R+'ScriptableCullingParameters')return parameterCall(name,x,args);
        if(type===R+'DrawingSettings'){
            if(name==='.ctor')return set(target,drawing(a,b));
            if(name==='SetShaderPassName'||name==='GetShaderPassName'){
                if(!Number.isInteger(a)||a<0||a>=16)fail('Use a shader tag slot from 0 through 15');
                if(name==='SetShaderPassName'){x.tags=x.tags.slice();x.tags[a]=copy(b);return}
                return x.tags[a]||zero(R+'ShaderTagId');
            }
            return attribute(name,x,args);
        }
        if(type===R+'SortingSettings')return name==='.ctor'?set(target,{...zero(type),camera:a,criteria:0}):attribute(name,x,args);
        if(type===R+'RendererListParams')return set(target,{...zero(type),cullingResults:a,drawSettings:copy(b),filteringSettings:copy(c),
            tagName:zero(R+'ShaderTagId'),isPassTagName:0,tagValues:null,stateBlocks:null});
        if(type===R+'RendererList')return +(!!frames.length&&x?.frame===current());
        if(type===R+'CommandBufferHelpers'){
            if(name==='GetNativeCommandBuffer')return a.buffer||a;
            return {$type:R+'RasterCommandBuffer',buffer:a};
        }
        if(type===R+'UnsafeCommandBuffer'||type===R+'RasterCommandBuffer'||
            type===R+'IBaseCommandBuffer'||type===R+'IRasterCommandBuffer'){
            if(x.buffer)return S.commands.call(R+'CommandBuffer',name,x.buffer,args,param,generic);
            return graphCommand(x,name,args,param);
        }
        if(current().graph)return current().graph.call(type,name,target,args,generic,param,extra);
        fail(type+'.'+name);
    }
    const api={initialize,byIndex,settings,publish,graphCommand,initColor,colorEdit,handles,zero,call,renderer,begin,open,close,prepare,before,after,
        output,append,parameters,contextCall,rendererList,drawList,clear,dimensions,graphDescriptor,depthBits,clearCommand,copyCommand,blit,texture,dispose,assign};
    return api;
}
