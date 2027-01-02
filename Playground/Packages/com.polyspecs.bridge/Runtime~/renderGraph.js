// Handles are local to the camera. Only live passes allocate storage.
// Readback takes an independent snapshot before the graph is released.
function polyGraphBuffers(M,S,graph,external,access,fail){
    const type='Rendering.RenderGraphModule.BufferHandle',kind='Rendering.RenderGraphModule.BufferDesc';
    const slots=new Map(),imports=new Map();
    const storage=S.compute?.storage;
    let active=null,index=0;
    const valid=h=>h?.$type===type&&h.graph===graph&&slots.has(h.index);
    function slot(h){
        h=S.get(h);
        if(!valid(h))fail('Buffer handle expired or belongs to a different camera');
        return slots.get(h.index);
    }
    function descriptor(value){
        const src=S.get(value);
        return M.copy(src?.$type===type?slot(src).desc:src);
    }
    function add(desc,buffer=null,owner=null){
        if(!storage)fail('Buffer passes require the compute module');
        if(++index>128)fail('Use at most 128 buffer handles per camera');
        if(!desc||desc.$type!==kind||!Number.isInteger(desc.count)||!Number.isInteger(desc.stride)||
            desc.count<=0||desc.stride<=0)fail('A buffer needs a positive count and stride');
        const handle={$type:type,$struct:true,graph,index};
        const entry={desc,handle,buffer,owner,imported:!!buffer};
        slots.set(index,entry);
        if(owner)owner.transients.add(entry);
        if(buffer){imports.set(buffer,entry);external.add(entry)}
        return M.copy(handle);
    }
    function load(buffer){
        if(!buffer)return {$type:type,$struct:true};
        if(buffer.$type!=='GraphicsBuffer')fail('ImportBuffer expects a GraphicsBuffer');
        storage.requireBuffer(buffer);
        if(imports.has(buffer))return M.copy(imports.get(buffer).handle);
        return add({$type:kind,$struct:true,name:buffer.name??null,count:buffer.count,stride:buffer.stride,
            target:buffer.flags,usageFlags:buffer.mode},buffer);
    }
    function use(pass,h,flags=1){
        const entry=slot(h);
        if(entry.owner)fail('A transient buffer is private to the pass that created it');
        access(pass,entry,flags);
        return M.copy(entry.handle);
    }
    function resolve(h){
        const entry=slot(h),d=entry.desc;
        if(!active||entry.owner&&active!==entry.owner||!entry.owner&&!active.reads.has(entry)&&!active.writes.has(entry))
            fail('Declare the buffer on the executing pass with UseBuffer');
        if(!entry.buffer){
            const buffer=storage.call('GraphicsBuffer','.ctor',null,[d.target,d.usageFlags,d.count,d.stride]);
            buffer.name=d.name;entry.buffer=buffer;
        }
        return storage.requireBuffer(entry.buffer);
    }
    function free(entry){
        if(!entry.imported&&entry.buffer){
            storage.release(entry.buffer);entry.buffer=null;
        }
    }
    function enter(pass){active=pass}
    function leave(pass){
        active=null;
        for(const entry of pass.transients)free(entry);
    }
    function close(){
        active=null;
        for(const entry of slots.values())free(entry);
        slots.clear();imports.clear();
    }
    return {valid,resolve,load,use,descriptor,enter,leave,close,create:(src,owner)=>add(descriptor(src),null,owner)};
}

// A bounded render graph. Pass callbacks and their payloads are recorded,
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
    const privateImages=new Map(),descriptors=new Map(),importClears=new Map();
    let count=0,total=0,open=true,executing=null;
    // The dependency graph does not version transient images. The pass that
    // requested one owns it, including any aliases made by the render callback.
    function checkImage(t){
        const owner=privateImages.get(t);
        if(owner&&owner!==executing&&!builders.has(owner))
            fail('A transient texture belongs to its creating pass');
        return t;
    }
    function add(texture){
        if(++count>64)fail('Use at most 64 texture handles per camera');
        textures.set(count,texture);
        return {...blank(),graph,index:count};
    }
    function valid(h){return !!(open&&h?.$type===G+'TextureHandle'&&h.graph===graph&&textures.has(h.index))}
    function resolve(h){
        h=S.get(h);
        if(!valid(h))fail('Texture handle expired or belongs to a different camera');
        return checkImage(textures.get(h.index));
    }
    const external=new Set(),globalTextures=new Map();
    const buffers=polyGraphBuffers(M,S,graph,external,access,fail);
    function importTexture(h,opt=null,flags=null){
        if(!h||h.released)return blank();
        if(imports.has(h))return copy(imports.get(h));
        const t=F.texture(h,f);
        if(privateImages.has(t))fail('Cannot import a transient texture');
        const info=opt?.$type===G+'RenderTargetInfo'?opt:null;
        const params=info?flags:opt;
        if(info&&(info.width!==t.width||info.height!==t.height||(info.volumeDepth??1)!==1||
            (info.msaaSamples??1)>1||!info.format))fail('RenderTargetInfo does not match the imported 2D texture');
        const handle=add(t);
        // Keep the color and depth handles of a camera separate. A real
        // imported RenderTexture retains its own sampling and layout flags.
        const camera=t===f.panel;
        const desc=F.graphDescriptor([camera?f.view.cameraTargetDescriptor:
            t.target?t:S.targets.describe(t)]);
        if(camera)desc.format=f.view.cameraTargetDescriptor.graphicsFormat||t.graphicsFormat||8;
        if(info)Object.assign(desc,{format:info.format,bindTextureMS:!!info.bindMS,
            msaaSamples:info.msaaSamples??1,slices:info.volumeDepth??1});
        desc.name=t.name??'Color';
        desc.clearBuffer=!!params?.clearOnFirstUse;
        desc.clearColor=copy(params?.clearColor??M.color(0,0,0,0));
        desc.discardBuffer=!!(params?.discardOnLastUse||desc.memoryless||info?.isMemoryless);
        if(desc.clearBuffer)importClears.set(t,desc.clearColor);
        descriptors.set(handle.index,{desc,info:info&&copy(info)});
        imports.set(h,handle);external.add(t);
        return copy(handle);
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
            width>16384||height>16384||!desc.format||
            desc.msaaSamples>1||desc.slices!==1||desc.dimension!==2&&desc.dimension!==5)fail('Use one single-sample 2D color or depth texture');
        if(desc.enableRandomWrite)return add(F.writable(desc,width,height,graph));
        if(F.depthBits(desc))return add({name,width,height,virtual:true,depth:true,desc:copy(desc),graph});
        const mapping=Object.values(S.doc.targets?.formats||{}).find(row=>row[2]===desc.format||row[1]===desc.format);
        const sRGB=mapping?mapping[2]===desc.format&&mapping[1]!==mapping[2]:desc.format===4;
        const target={name,width,height,virtual:true,desc:copy(desc),graph,sRGB};
        return add(target);
    }
    function transient(src,owner){
        const h=create(S.get(src)?.$type===G+'TextureHandle'?description(src):src);
        const t=resolve(h);
        privateImages.set(t,owner);
        owner.images.add(t);
        return h;
    }
    function description(texture){
        const t=resolve(texture);
        const imported=descriptors.get(S.get(texture).index);
        if(imported){
            if(imported.info)fail('An explicit RenderTargetInfo import has no TextureDesc');
            return copy(imported.desc);
        }
        if(t.desc)return copy(t.desc);
        return {...F.graphDescriptor([t.width,t.height]),format:t.depth===true?(f.view.cameraTargetDescriptor.depthStencilFormat||92):t.graphicsFormat||8,
            name:t.name||'Color',dimension:t.dimension??2,slices:t.volumeDepth??1,clearColor:M.color(0,0,0,0),filterMode:t.filter??1,wrapMode:t.wrap??1};
    }
    // Unity records resource versions as each builder closes. A reverse
    // walk of these ordered reads and writes finds the same live producers
    // without materializing another copy of every texture. Partial writes
    // depend on the previous version. WriteAll discards that dependency.
    external.add(resolve(depth));
    function access(p,t,flags){
        if(!Number.isInteger(flags)||flags<0||flags>7)fail('Invalid resource access flags');
        if(!(flags&4))p.reads.add(t);
        if(flags&2){
            if(p.writes.has(t))fail('A pass cannot write the same texture twice');
            p.writes.add(t);
        }
    }
    function record(fn,p){
        if(++total>128)fail('Use at most 128 graph passes per camera');
        passes.push({event:f.event,fn,reads:p.reads,writes:p.writes,keep:p.cull===false});
    }
    function makePass(type,name){
        if(builders.size)fail('Close the current graph builder before opening another pass');
        return {$type:G+type,$graphBuilder:true,name,frame:f,globals:[],colors:[],inputs:[],
            writes:new Set(),reads:new Set(),sampled:new Set(),images:new Set(),transients:new Set(),allGlobals:false,allowGlobal:false,cull:true};
    }
    function finishPass(pass){
        if(pass.allGlobals)for(const t of globalTextures.values())use(pass,t,1);
        // Global names resolve at record time. Their textures only become
        // visible to shaders after this pass has actually executed.
        for(const [t,id] of pass.globals){
            if(t)globalTextures.set(id,t);
            else globalTextures.delete(id);
        }
    }
    function transfer(fn,src,dst,options){
        if(src===dst)fail('Use a different destination for a graph copy');
        const b=makePass('IBaseRenderGraphBuilder',options.passName);
        use(b,src,1);use(b,dst,2);
        b.close=()=>{
            if(!builders.delete(b))return;
            finishPass(b);
            record(()=>{
                fn();
                for(const [t,id] of b.globals)F.publish(t,id);
            },b);
        };
        builders.add(b);
        if(options.returnBuilder)return b;
        b.close();
        return null;
    }
    function cameraPass(fn,withDepth=false){
        // Built-in passes share the graph's *current* color. A custom pass
        // may have replaced it even if no commands have executed yet.
        const color=resolve(resources.cameraColor);
        const io=new Set([color]);
        if(withDepth)io.add(resolve(resources.cameraDepth));
        record(()=>fn(color),{reads:new Set([...io,...globalTextures.values()]),writes:io});
    }
    function flush(){
        if(builders.size)fail('Close every raster pass builder before leaving RecordRenderGraph');
        const live=new Set([resolve(resources.cameraColor)]);
        for(let i=passes.length-1;i>=0;i--){
            const p=passes[i];
            if(!p.keep)for(const t of p.writes)if(external.has(t)||live.has(t)){p.keep=true;break}
            if(!p.keep)continue;
            for(const t of p.writes)live.delete(t);
            for(const t of p.reads)live.add(t);
        }
        const last=f.event;
        try{
            for(const p of passes)if(p.keep){
                f.event=p.event;
                for(const resource of p.reads){
                    if(importClears.has(resource)){
                        F.clear(resource,importClears.get(resource));
                        importClears.delete(resource);
                    }
                    if(resource.clearPending)F.initializeImage(resource);
                }
                for(const resource of p.writes){
                    importClears.delete(resource);
                    if(resource.clearPending)resource.clearPending=false;
                }
                p.fn();
            }
        }finally{f.event=last;passes.length=0}
    }
    function builder(name,type,ref,mode){
        const unsafe=mode==='AddUnsafePass',compute=mode==='AddComputePass';
        const data=Object.create(null);data.$type=type;
        const ctor=S.doc.types.$data?.[type]?.ctor;
        if(ctor!==undefined)S.run(ctor,[data]);
        S.write(ref,data);
        const b=makePass(unsafe?'IUnsafeRenderGraphBuilder':compute?'IComputeRenderGraphBuilder':'IRasterRenderGraphBuilder',name);
        b.data=data;
        b.close=()=>{
            if(!builders.delete(b))return;
            if(!b.render)fail('Pass '+name+' has no render function');
            finishPass(b);
            // A shader can write higher slots first during recording. Validate
            // the completed set once the builder has all its attachments.
            if(b.colors.length&&!b.colors[0])fail('Bind the first color attachment');
            const color=b.colors[0]||resolve(resources.cameraColor);
            const depth=b.depth;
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
            record(()=>{
                const last=f.target,prior=f.raster;
                f.target=color;
                f.raster=b;
                const cmd={frame:f,$type:R+(unsafe?'UnsafeCommandBuffer':compute?'ComputeCommandBuffer':'RasterCommandBuffer'),$graphCommand:true};
                // Core RP reads BaseCommandBuffer's backing field from managed
                // scopes. Its lifetime is the same as the graph callback.
                Object.defineProperty(cmd,'m_WrappedCommandBuffer',{value:cmd});
                buffers.enter(b);
                executing=b;
                try{
                    for(const image of b.images)if(image.clearPending)F.initializeImage(image);
                    if(!compute)for(const t of b.colors.length?b.colors:[f.target]){
                        if(t?.desc?.clearBuffer&&!t.enableRandomWrite&&!f.plans.has(t))F.clear(t,t.desc.clearColor);
                    }
                    S.broadcast(b.render,[data,{$type:G+(unsafe?'UnsafeGraphContext':compute?'ComputeGraphContext':'RasterGraphContext'),cmd}]);
                    for(const [t,id] of b.globals)F.publish(t,id);
                }finally{executing=null;buffers.leave(b);cmd.frame=null;cmd.state=null;f.target=last;f.raster=prior}
            },b);
        };
        builders.add(b);return b;
    }
    function use(pass,t,flags=1){
        if(privateImages.has(t))fail('A transient texture is already available in its creating pass');
        if(pass.colors.includes(t)||pass.inputs.includes(t)||t===pass.depth)fail('A sampled texture cannot be an attachment of the same pass');
        access(pass,t,flags);pass.sampled.add(t);
    }
    function attachment(pass,t,flags,key,index=0){
        if(!Number.isInteger(index)||index<0||index>=8)fail('Use a color or input attachment index from 0 to 7');
        const list=key==='color'?pass.colors:key==='input'?pass.inputs:null;
        if(list?list[index]:pass.depth)fail('Duplicate '+key+' attachment at index '+index);
        if(pass.sampled.has(t))fail('An attachment cannot also be a sampled texture');
        if(pass.colors.includes(t)||pass.inputs.includes(t)||pass.depth===t)fail('Duplicate texture attachment');
        if(key==='input'&&flags!==1)fail('Read input attachments without writing');
        if(pass.size&&(pass.size.width!==t.width||pass.size.height!==t.height))fail('Attachment sizes differ');
        access(pass,t,flags);
        if(list)list[index]=t;
        else pass.depth=t;
        pass.size=t;
    }
    function configure(x,name,args){
        if(!builders.has(x))fail('Pass builder is closed');
        const [a,b,c,d,e]=args;
        switch(name){
            case 'SetRenderFunc':x.render=a;return;
            case 'SetInputAttachment':case 'SetRenderAttachment':{
                const t=resolve(a),read=name==='SetInputAttachment';
                if(d||e>0||e< -1||t.depth===true)fail('Use a color attachment at the first mip and slice');
                return attachment(x,t,c??(read?1:2),read?'input':'color',b);
            }
            case 'SetRenderAttachmentDepth':{
                const t=resolve(a);
                if(t.depth!==true||c||d>0)fail('Expected a depth attachment at mip zero');
                return attachment(x,t,b??3,'depth');
            }
            case 'UseRendererList':if(S.get(a).list?.frame!==f)fail('Expired renderer list');return;
            case 'UseTexture':use(x,resolve(a),b);return;
            case 'UseBuffer':return buffers.use(x,a,b);
            case 'CreateTransientTexture':return transient(a,x);
            case 'CreateTransientBuffer':return buffers.create(a,x);
            case 'EnableAsyncCompute':
                // The device advertises no async queue. Keep compute work
                // ordered with its producers, including a following readback.
                if(a&&x.$type===G+'IRasterRenderGraphBuilder')fail('A raster pass cannot run on the compute queue');
                x.async=!!a;return;
            case 'UseAllGlobalTextures':x.allGlobals=!!a;return;
            case 'UseGlobalTexture':
                if(!globalTextures.has(a))fail('No global texture at property '+a);
                use(x,globalTextures.get(a),b);return;
            case 'SetGlobalTextureAfterPass':{
                const h=S.get(a);
                const t=h?.graph||h?.index?resolve(h):null;
                if(privateImages.has(t))fail('Cannot publish a transient texture');
                if(t?.depth===true)fail('Publish a color texture');
                x.globals.push([t,b]);return;
            }
            case 'AllowGlobalStateModification':
                x.allowGlobal=!!a;
                if(a)x.cull=false;
                return;
            case 'AllowPassCulling':if(!a||!x.allowGlobal)x.cull=!!a;return;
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
                case 'set_cameraColor':
                    if(privateImages.has(resolve(a)))fail('The camera cannot keep a transient texture');
                    if(resolve(a).depth===true)fail('Expected color');
                    resources.cameraColor=copy(a);return;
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
                case 'CreateBuffer':return buffers.create(a);
                case 'GetBufferDesc':return buffers.descriptor(a);
                case 'ImportBuffer':return buffers.load(a);
                case 'CreateTexture':{
                    if(S.get(a)?.$type!==G+'TextureHandle')return create(a);
                    const desc=description(a);
                    if(args.length>1){desc.name=b;desc.clearBuffer=!!c}
                    return create(desc);
                }
                case 'CreateTextureIfInvalid':if(!valid(S.get(b)))S.write(b,create(a));return;
                case 'GetRenderTargetInfo':{
                    const t=resolve(a),info=descriptors.get(S.get(a).index)?.info;
                    if(info)return copy(info);
                    const d=description(a);
                    return {...F.zero(G+'RenderTargetInfo'),width:t.width,height:t.height,volumeDepth:d.slices,
                        msaaSamples:d.msaaSamples,format:d.format,bindMS:!!d.bindTextureMS,isMemoryless:!!d.memoryless};
                }
                case 'ImportTexture':return importTexture(a,S.get(b),S.get(c));
                case 'CreateRendererList':{
                    // Convert through Unity's installed RendererListDesc code. Its
                    // NativeArrays are temporary, unlike a caller's own parameters.
                    const value=extra?S.run(extra[0],[a?.$ref?a:S.ref([a],0)]):S.get(a);
                    try{return {$type:G+'RendererListHandle',list:F.rendererList(value)}}
                    finally{if(extra)S.run(extra[1],[S.ref([value],0)])}
                }
                case 'AddRasterRenderPass':case 'AddUnsafePass':case 'AddComputePass':return builder(a,generic,b,name);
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
            if(name==='CanAddCopyPassMSAA')return 0; // Single-sample graph attachments.
            if(a!==graph)fail('Expired graph');
            if(name==='CanAddCopyPass'){
                if(!valid(S.get(b))||!valid(S.get(c)))return 0;
                const src=resolve(b),dst=resolve(c);
                return +(src.depth!==true&&dst.depth!==true&&src.width===dst.width&&src.height===dst.height&&
                    (src.volumeDepth??1)===(dst.volumeDepth??1)&&(src.antiAliasing??1)===(dst.antiAliasing??1));
            }
            const props=S.get(b),fields=Object.fromEntries((extra||'').split(' ').map((key,i)=>[key,S.get(args[i])]));
            const options=props?.source?{...props,returnBuilder:fields.returnBuilder,passName:fields.passName}:fields;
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
            const exact=name==='AddCopyPass';
            if(exact&&(source.width!==dest.width||source.height!==dest.height))fail('CopyPass requires equal dimensions');
            return transfer(()=>F.blit(source,dest,options.material,options.shaderPass,exact,options),source,dest,options);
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
            buffers.close();
            owned.length=0;cache.clear();textures.clear();imports.clear();builders.clear();passes.length=0;
            globalTextures.clear();external.clear();attachments.clear();
            privateImages.clear();descriptors.clear();importClears.clear();executing=null;
        }
    }
    return {graph,container,call,resolve,checkImage,isTransient:t=>privateImages.has(t),resolveColor,close,flush,valid,cameraPass,buffers};
}
