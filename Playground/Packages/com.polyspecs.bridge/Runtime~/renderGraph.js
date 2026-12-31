// A bounded color graph. Pass callbacks and their payloads are recorded,
// then replayed in source order. Handles belong to one camera invocation.
function polyRenderGraph(M,S,f,F,pool){
    const R='Rendering.',U=R+'Universal.',G=R+'RenderGraphModule.';
    const {copy}=M;
    const graph={$type:G+'RenderGraph'},container={$type:R+'ContextContainer'};
    const cache=new Map(),passes=[],textures=new Map(),imports=new Map(),builders=new Set(),attachments=new Map();
    const fail=msg=>{throw S.exception('Render graph: '+msg)};
    // ContextItem instances live on the renderer and are reset between
    // cameras. A nested camera uses a different pool to protect active data.
    const owned=[];
    function contextData(type,name){
        if(name==='Contains')return +cache.has(type);
        if(cache.has(type)){
            if(name==='Create')fail('Duplicate frame data for '+type);
            return cache.get(type);
        }
        const schema=S.doc.types.$data?.[type];
        if(name==='Get'||schema?.$reset===undefined)fail('No frame data for '+type);
        if(owned.length>=64)fail('Use at most 64 custom frame items');
        const item=pool.get(type)||{$type:type};
        if(!pool.has(type)){
            if(schema.ctor!==undefined)S.run(schema.ctor,[item]);
            pool.set(type,item);
        }
        owned.push([schema.$reset,item]);cache.set(type,item);
        return item;
    }
    const blank=()=>({$type:G+'TextureHandle',$struct:true});
    let count=0,total=0,open=true;
    function add(texture){
        if(++count>64)fail('Use at most 64 texture handles per camera');
        textures.set(count,texture);
        return {...blank(),graph,index:count};
    }
    function valid(h){return !!(open&&h?.graph===graph&&textures.has(h.index))}
    function resolve(h){
        h=S.get(h);
        if(!valid(h))fail('Texture handle expired or belongs to a different camera');
        return textures.get(h.index);
    }
    function importTexture(h){
        if(!h||h.released)return blank();
        if(!imports.has(h))imports.set(h,add(F.texture(h,f)));
        return imports.get(h);
    }
    const first=importTexture(f.color);
    const depth=add({depth:true,virtual:true,width:f.panel.width,height:f.panel.height});
    const resources={$type:U+'UniversalResourceData',cameraColor:first,cameraDepth:depth,cameraOpaqueTexture:first};
    // Attachment slots retain their URP indices even when the selected
    // renderer has no sampleable texture for the resource.
    resources.gBuffer=Array.from({length:7},()=>blank());
    resources.dBuffer=Array.from({length:3},()=>blank());
    cache.set(resources.$type,resources);
    cache.set(U+'CullContextData',{$type:U+'CullContextData',graph});
    cache.set(U+'UniversalCameraData',{...f.view,$type:U+'UniversalCameraData'});
    cache.set(U+'UniversalLightData',{$type:U+'UniversalLightData',mainLightIndex:-1,additionalLightsCount:0});
    cache.set(U+'UniversalRenderingData',{$type:U+'UniversalRenderingData',cullResults:f.data.cullResults});
    function create(desc){
        desc=S.get(desc);
        const {x:width,y:height}=F.dimensions(desc),name=desc.name;
        if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
            width>16384||height>16384||desc.enableRandomWrite||!desc.format||
            desc.msaaSamples>1||desc.slices!==1||desc.dimension!==2&&desc.dimension!==5)fail('Use one single-sample 2D color or depth texture');
        if(F.depthBits(desc))return add({name,width,height,virtual:true,depth:true,desc:copy(desc),graph});
        const mapping=Object.values(S.doc.targets?.formats||{}).find(row=>row[2]===desc.format||row[1]===desc.format);
        const sRGB=mapping?mapping[2]===desc.format&&mapping[1]!==mapping[2]:desc.format===4;
        const target={name,width,height,virtual:true,desc:copy(desc),graph,sRGB};
        return add(target);
    }
    function description(texture){
        const t=resolve(texture);
        if(t.desc)return copy(t.desc);
        return {...F.graphDescriptor([t.width,t.height]),format:t.depth===true?(f.view.cameraTargetDescriptor.depthStencilFormat||92):t.graphicsFormat||8,
            name:t.name||'Color',dimension:t.dimension??2,slices:t.volumeDepth??1,clearColor:M.color(0,0,0,0),filterMode:t.filter??1,wrapMode:t.wrap??1};
    }
    function record(fn){
        if(++total>128)fail('Use at most 128 graph passes per camera');
        const event=f.event;
        passes.push(()=>{
            const last=f.event;
            try{f.event=event;fn()}finally{f.event=last}
        });
    }
    function flush(){
        if(builders.size)fail('Close every raster pass builder before leaving RecordRenderGraph');
        for(const fn of passes)fn();
        passes.length=0;
    }
    function builder(name,type,ref,unsafe){
        const data=Object.create(null);data.$type=type;
        const ctor=S.doc.types.$data?.[type]?.ctor;
        if(ctor!==undefined)S.run(ctor,[data]);
        S.write(ref,data);
        const b={$type:G+(unsafe?'IUnsafeRenderGraphBuilder':'IRasterRenderGraphBuilder'),$graphBuilder:true,name,data,frame:f,globals:[]};
        b.close=()=>{
            if(!builders.delete(b))return;
            if(!b.render)fail('Pass '+name+' has no render function');
            record(()=>{
                const last=f.target;
                const color=resolve(b.color||resources.cameraColor);
                const depth=b.depth&&resolve(b.depth);
                if(depth){
                    if(depth.width!==color.width||depth.height!==color.height)fail('Color and depth attachment sizes differ');
                    // A Lens camera owns its depth surface. Reuse is valid
                    // for subsequent passes accumulating into this color.
                    if(depth.desc){
                        if(attachments.has(depth)&&attachments.get(depth)!==color)fail('Use a dedicated depth attachment per color texture');
                        if(attachments.has(color)&&attachments.get(color)!==depth)fail('Keep one depth attachment for a color texture');
                        attachments.set(depth,color);attachments.set(color,depth);
                    }
                }
                f.target=color;
                const cmd={frame:f,$type:R+(unsafe?'UnsafeCommandBuffer':'RasterCommandBuffer'),$graphCommand:true};
                // Core RP reads BaseCommandBuffer's backing field from managed
                // scopes. Its lifetime is the same as the graph callback.
                Object.defineProperty(cmd,'m_WrappedCommandBuffer',{value:cmd});
                try{
                    if(f.target.desc?.clearBuffer&&!f.plans.has(f.target))F.clear(f.target,f.target.desc.clearColor);
                    S.broadcast(b.render,[data,{$type:G+(unsafe?'UnsafeGraphContext':'RasterGraphContext'),cmd}]);
                    for(const [h,id] of b.globals){
                        F.publish(resolve(h),id);
                    }
                }finally{cmd.frame=null;cmd.state=null;f.target=last}
            });
        };
        builders.add(b);return b;
    }
    function configure(x,name,args){
        if(!builders.has(x))fail('Pass builder is closed');
        const [a,b,c,d,e]=args;
        switch(name){
            case 'SetRenderFunc':x.render=a;return;
            case 'SetRenderAttachment':
                if(b||d||e>0||resolve(a).depth===true)fail('Use the first color attachment, mip and slice');
                x.color=a;return;
            case 'SetRenderAttachmentDepth':
                if(resolve(a).depth!==true||c||d>0)fail('Expected a depth attachment at mip zero');
                x.depth=a;
                return;
            case 'UseRendererList':if(S.get(a).list?.frame!==f)fail('Expired renderer list');return;
            case 'UseTexture':resolve(a);return a;
            case 'SetGlobalTextureAfterPass':resolve(a);x.globals.push([a,b]);return;
            case 'AllowGlobalStateModification':case 'AllowPassCulling':return;
        }
        fail('Builder '+name);
    }
    function call(type,name,target,args,generic,param,extra){
        const x=S.get(target),[a,b,c,d]=args;
        if(type===R+'ContextContainer'){
            if(x!==container)fail('Expired frame data');
            return contextData(generic,name);
        }
        if(type===U+'CullContextData'){
            if(x.graph!==graph)fail('Expired culling context');
            return F.contextCall(name,args);
        }
        if(type===U+'UniversalResourceData'){
            if(x!==resources)fail('Expired camera resources');
            switch(name){
                case 'get_isActiveTargetBackBuffer':return 0;
                case 'get_activeColorTexture':case 'get_cameraColor':return copy(resources.cameraColor);
                case 'get_activeDepthTexture':case 'get_cameraDepth':return copy(resources.cameraDepth);
                // UseTexture can declare a dependency on camera depth without
                // making the attachment a color buffer or a CPU-readable surface.
                case 'get_cameraDepthTexture':
                    return f.view.requiresDepthTexture?copy(resources.cameraDepth):blank();
                case 'get_cameraOpaqueTexture':return copy(resources.cameraOpaqueTexture);
                case 'set_cameraColor':if(resolve(a).depth===true)fail('Expected color');resources.cameraColor=copy(a);return;
                case 'get_dBuffer':return resources.dBuffer;
                case 'get_gBuffer':return resources.gBuffer;
                case 'get_mainShadowsTexture':case 'get_additionalShadowsTexture':case 'get_dBufferDepth':
                case 'get_ssaoTexture':case 'get_motionVectorDepth':case 'get_internalColorLut':
                case 'get_afterPostProcessColor':case 'get_renderingLayersTexture':
                case 'get_cameraNormalsTexture':case 'get_motionVectorColor':
                    return blank();
            }
        }
        if(type===U+'UniversalRenderer'&&name==='CreateRenderGraphTexture'){
            if(a!==graph)fail('Expired graph');
            const desc=F.graphDescriptor([S.get(b)]);
            Object.assign(desc,{name:c,clearBuffer:!!d,clearColor:M.color(0,0,0,0),
                filterMode:args[4]??0,wrapMode:args[5]??1});
            return create(desc);
        }
        if(type===G+'RenderGraph'){
            if(x!==graph)fail('Expired graph');
            switch(name){
                case 'GetTextureDesc':return description(a);
                case 'CreateTexture':{
                    if(S.get(a)?.$type!==G+'TextureHandle')return create(a);
                    const desc=description(a);
                    if(args.length>1){desc.name=b;desc.clearBuffer=!!c}
                    return create(desc);
                }
                case 'CreateTextureIfInvalid':if(!valid(S.get(b)))S.write(b,create(a));return;
                case 'GetRenderTargetInfo':{
                    const t=resolve(a),d=description(a);
                    return {...F.zero(G+'RenderTargetInfo'),width:t.width,height:t.height,volumeDepth:d.slices,
                        msaaSamples:d.msaaSamples,format:d.format,bindMS:!!d.bindTextureMS};
                }
                case 'ImportTexture':return importTexture(a);
                case 'CreateRendererList':return {$type:G+'RendererListHandle',list:F.rendererList(S.get(a))};
                case 'AddRasterRenderPass':case 'AddUnsafePass':return builder(a,generic,b,name==='AddUnsafePass');
            }
        }
        if(x?.$graphBuilder)return configure(x,name,args);
        if(type===G+'RendererListHandle'){
            if(!a.list||a.list.frame!==f)fail('Expired renderer list');
            return a.list;
        }
        if(type===G+'TextureHandle'){
            if(name==='GetDescriptor'){
                if(a!==graph)fail('Descriptor from an expired camera');
                return description(x);
            }
            const t=resolve(a);
            if(generic===R+'RTHandle')return {$type:generic,rt:t,nameID:{$type:R+'RenderTargetIdentifier',texture:t}};
            if(generic===R+'RenderTargetIdentifier')return {$type:generic,$struct:true,texture:t};
            return t;
        }
        if(type===G+'Util.RenderGraphUtils+BlitMaterialParameters'){
            const obj={$type:type,$struct:true};
            for(const [i,k] of extra.split(' ').entries())obj[k]=copy(args[i]);
            if(target?.$ref)S.write(target,obj);
            else if(x)Object.assign(x,obj);
            return obj;
        }
        if(type===G+'Util.RenderGraphUtils'){
            if(name==='CanAddCopyPassMSAA')return +(args.length===0||S.get(a).msaaSamples<=1);
            if(a!==graph)fail('Expired graph');
            const props=S.get(b);
            const options=props?.source?{...props}:Object.fromEntries(extra.split(' ').map((key,i)=>[key,S.get(args[i])]));
            if(options.destinationMip>0||options.numMips>1||options.numSlices>1||
                options.sourceSlice>0||options.destinationSlice>0||name==='AddCopyPass'&&options.sourceMip>0)
                fail('Use a single 2D surface and write its base mip');
            if(name==='AddBlitPass'){
                const scale=options.scale,offset=options.offset;
                if(scale||offset)options.scaleBias=M.q(scale?.x??1,scale?.y??1,offset?.x??0,offset?.y??0);
                if(options.sourceMip>0)options.mipLevel=options.sourceMip;
                if(!options.material)options.bilinear=options.filterMode!==0;
            }
            const source=resolve(options.source),dest=resolve(options.destination);
            if(source.depth===true||dest.depth===true)fail('Depth copies are not supported');
            record(()=>F.blit(source,dest,options.material,options.shaderPass,name==='AddCopyPass',options));return;
        }
        fail(type+'.'+name);
    }
    function resolveColor(){
        const end=resolve(resources.cameraColor);
        if(end!==f.panel)F.blit(end,f.panel);
    }
    function close(){
        let failure;
        try{
            open=false;
            for(const [fn,item] of owned){
                try{S.run(fn,[item])}catch(e){failure??=e}
            }
            if(failure)throw failure;
        }finally{
            owned.length=0;cache.clear();textures.clear();imports.clear();builders.clear();passes.length=0;
        }
    }
    return {graph,container,call,resolve,resolveColor,close,flush,valid};
}
