// Only game-owned surfaces are readable. Never fall back to the
// physical viewer, an AR camera image, or the system compositor.
function polyRenderTargets(M,S){
    const {v2,copy,clamp}=M,profile=S.doc.targets||{};
    const attachments=typeof polyAttachments==='function'?polyAttachments(M,S):null;
    const pool=Object.create(null),manual=new Map();
    let serial=0,allocated=0,active=null,invert=false,writeSRGB=!!profile.linear;
    const maximum=4194304;
    const formats=profile.formats||{0:[0,8,4],7:[0,8,4],20:[20,59,57],2:[2,48,48],9:[2,48,48]};
    const depth=profile.depth||[[0,0,0],[16,16,90],[24,24,92],[32,32,94]];
    const power=n=>n>0&&(n&(n-1))===0;
    const fail=msg=>{throw S.exception(msg)};
    const shape=(width,height)=>{
        if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>16384||height>16384)
            fail('Invalid render target dimensions');
        const ratio=Math.min(1,1024/Math.max(width,height));
        return {width:Math.max(1,Math.round(width*ratio)),height:Math.max(1,Math.round(height*ratio))};
    };
    function colorMode(d,format,srgb){
        const info=formats[format];
        if(!info)fail('Unmapped 2D render target format '+format);
        d.colorFormat=info[0];d.sRGB=!!srgb&&info[1]!==info[2];d.graphicsFormat=info[d.sRGB?2:1];
    }
    function depthMode(d,bits){
        const info=depth.find(row=>row[0]>=bits)||depth[depth.length-1];
        d.depthBufferBits=info[1];d.depthStencilFormat=info[2];
    }
    function describe(t){
        return {$type:'RenderTextureDescriptor',$struct:true,width:t.width,height:t.height,
            depthBufferBits:t.depth??0,colorFormat:t.format??0,graphicsFormat:t.graphicsFormat??8,
            msaaSamples:t.antiAliasing||1,depthStencilFormat:t.depthStencilFormat??0,sRGB:!!t.sRGB,
            volumeDepth:t.volumeDepth??1,dimension:t.dimension??2,useMipMap:!!t.useMipMap,
            autoGenerateMips:!!(t.autoGenerateMips??true),mipCount:t.mipCount??-1,bindMS:!!t.bindTextureMS,
            enableRandomWrite:!!t.enableRandomWrite,useDynamicScale:!!t.useDynamicScale,
            stencilFormat:t.stencilFormat||0,shadowSamplingMode:t.shadowSamplingMode??2,
            vrUsage:t.vrUsage||0,memoryless:t.memoryless||0,useDynamicScaleExplicit:!!t.useDynamicScaleExplicit,
            enableShadingRate:!!t.enableShadingRate,baseFlags:t.target?160:128};
    }
    function flags(d){
        return (d.baseFlags||0)|(d.useMipMap?1:0)|(d.autoGenerateMips?2:0)|(d.sRGB?4:0)|
            (d.enableRandomWrite?16:0)|(d.useDynamicScale?1024:0)|(d.bindMS?2048:0)|
            (d.enableShadingRate?16384:0)|(d.useDynamicScaleExplicit?131072:0);
    }
    function descriptor(args,isTexture=false,temp=false,signature=''){
        const [a,b,c,d,e,f]=args;
        if(a?.$type==='RenderTextureDescriptor')return copy(a);
        if(a?.target)return describe(a);
        const t=describe({width:a||0,height:b||0});
        if(S.formats&&signature)return S.formats.describe(t,args,signature,isTexture,temp);
        const readWrite=isTexture?(e||0):1;
        colorMode(t,isTexture?d??7:c??7,readWrite===2||!readWrite&&profile.linear);
        depthMode(t,(isTexture?c:d)||0);
        if(temp){t.msaaSamples=f||1;t.useDynamicScale=!!args[8]}
        else if(!isTexture&&e!==undefined)t.mipCount=e;
        else if(isTexture&&f!==undefined)t.mipCount=f;
        return t;
    }
    function levels(t){
        return t.useMipMap?Math.max(1,Math.min(t.mipCount>0?t.mipCount:32,1+Math.floor(Math.log2(Math.max(1,t.width,t.height))))):1;
    }
    function configure(t,d){
        t.width=d.width;t.height=d.height;t.depth=d.depthBufferBits;t.format=d.colorFormat;
        t.antiAliasing=d.msaaSamples;t.bindTextureMS=d.bindMS;
        for(const key of ['sRGB','graphicsFormat','dimension','volumeDepth','depthStencilFormat','useMipMap',
            'mipCount','autoGenerateMips','enableRandomWrite','useDynamicScale','useDynamicScaleExplicit',
            'vrUsage','memoryless','stencilFormat','shadowSamplingMode','enableShadingRate'])t[key]=d[key];
        t.mipmapCount=levels(t);
        if(t.sourceWidth!==undefined){t.sourceWidth=t.width;t.sourceHeight=t.height}
    }
    function field(d,key,a){
        if(S.formats){
            const fmt=S.formats;
            if(key==='colorFormat')return fmt.setColor(d,a,d.sRGB?2:1);
            if(key==='graphicsFormat')return fmt.color(d,a);
            if(key==='sRGB')return fmt.color(d,fmt.graphic(a?'GetSRGBFormat':'GetLinearFormat',d.graphicsFormat||0));
            if(key==='depthStencilFormat')return fmt.attachDepth(d,a);
            if(key==='depthBufferBits')return fmt.attachDepth(d,fmt.depth(a,d.shadowSamplingMode===0?0:undefined));
        }
        if(key==='depthBufferBits')depthMode(d,a);
        else if(key==='colorFormat')colorMode(d,a,d.sRGB);
        else if(key==='sRGB')colorMode(d,d.colorFormat,a);
        else if(key==='graphicsFormat'){
            const info=Object.values(formats).find(k=>k[1]===a||k[2]===a);
            if(!info)fail('Unmapped color graphics format '+a);
            colorMode(d,info[0],info[2]===a);
        }else if(key==='depthStencilFormat'){
            const info=depth.find(row=>row[2]===a);
            if(!info)fail('Unmapped depth format '+a);
            d.depthStencilFormat=a;d.depthBufferBits=info[1];
        }else d[key]=a;
    }
    function make(args,temp,sig){
        const d=descriptor(args,true,temp,sig);
        const id=':rt:'+(++serial);
        const texture={$type:'RenderTexture',target:true,id,name:'',created:false,filter:1,wrap:1,temp,revision:0};
        configure(texture,d);
        pool[id]=texture;
        if(!S.doc.textureInfo)S.doc.textureInfo=Object.create(null);
        S.doc.textureInfo[id]=texture;
        return texture;
    }
    function requireTarget(t){
        if(!t?.target||t.$dead)fail('Use a live game RenderTexture');
        return t;
    }
    function create(t){
        requireTarget(t);
        if(t.created)return 1;
        const volume=(t.dimension??2)!==2,cube=!!S.cubes&&t.dimension===4;
        if(cube&&(t.width!==t.height||t.width>1024||t.volumeDepth!==1||t.antiAliasing>1))
            fail('Cubemap targets require square, single-sample faces of at most 1024 per edge');
        if(t.enableRandomWrite){
            if(!S.compute?.supported()||!S.compute.images.supports(t.graphicsFormat))
                fail('A writable render target requires native compute support for its format');
            if(volume&&(t.dimension!==3&&t.dimension!==5||t.volumeDepth<1||t.volumeDepth>256))
                fail('Expected a 2D, 3D or array kernel image');
            if(t.width>1024||t.height>1024)fail('Compute target exceeds 1024 per edge');
        }else if(volume&&!cube&&t.dimension!==5||(t.volumeDepth??1)!==1)
            fail('Use one 2D color surface or a one-slice XR color array');
        const sz=shape(t.width,t.height);
        const cost=sz.width*sz.height*(cube?6:t.volumeDepth||1);
        if(allocated+cost>maximum&&cost<=maximum)S.features?.trimPool(allocated+cost-maximum);
        if(allocated+cost>maximum)fail('Render targets exceed the 4 megapixel shared budget. Release unused textures.');
        allocated+=cost;t.sizeInPixels=cost;t.created=true;t.fresh=true;
        t.mipmapCount=levels(t);
        return 1;
    }
    function resizeAll(changes){
        const seen=new Set();
        let total=allocated;
        for(const {t,width,height} of changes){
            requireTarget(t);
            if(t.dimension!==2&&t.dimension!==5||t.volumeDepth!==1||t.enableRandomWrite||seen.has(t))
                fail('Automatic resize needs distinct 2D render targets');
            seen.add(t);
            const sz=shape(width,height);
            total+=sz.width*sz.height-(t.sizeInPixels||0);
        }
        if(total>maximum)fail('Render targets exceed the 4 megapixel shared budget. Release unused textures.');
        for(const {t} of changes)release(t);
        for(const {t,width,height} of changes){
            t.width=width;t.height=height;
            if(t.sourceWidth!==undefined){t.sourceWidth=width;t.sourceHeight=height}
            create(t);
        }
    }
    function release(t,destroy=false){
        if(!t||t.$dead)return;
        if(S.customTextures)S.customTextures.released(t,destroy);
        S.transfers?.invalidate(t,true);
        if(t.created)allocated-=t.sizeInPixels;
        if(t.dimension===4)S.cubes?.release(t);
        t.created=false;t.sizeInPixels=0;
        t.channel=null;t.cpu=null;t.computePixels=null;t.revision=(t.revision||0)+1;
        if(active===t)active=null;
        S.video?.releaseOutput(t.id);
        manual.delete(t.id);
        S.adapter.releaseTarget?.(t.id);
        if(destroy){
            if(pool[t.id]===t){delete pool[t.id];delete S.doc.textureInfo[t.id]}
            t.$dead=true;
        }
    }
    function select(t){
        if(t)create(t);
        active=t||null;
    }
    // These messages observe Unity's virtual cameras. The physical viewer
    // never appears in Camera.allCameras and cannot be captured by a script.
    const visiting=new Set(),observed=new Set();
    const listeners=new Set(Object.keys(S.doc.types||{}).filter(t=>{
        const h=S.doc.types[t];
        return h&&(h.OnBecameVisible!=null||h.OnBecameInvisible!=null||h.OnWillRenderObject!=null);
    }));
    const observes=script=>listeners.has(script.$type);
    const afterRender=new Set(Object.keys(S.doc.types||{}).filter(t=>S.doc.types[t]?.OnRenderObject!=null));
    let imageSource=null,finalImage=null;
    const finished=new Map();
    function present(camera,source){
        if(!S.doc.display||camera.id!==S.doc.camera)
            fail('Use the game screen camera or an explicit output texture for a computed image');
        finalImage={base:requireTarget(source),overlay:null,fit:0};
    }
    function resolved(camera,target){finished.set(camera,target)}
    // Cache absolute plane coefficients only for one list construction.
    // Do not share them across a user callback or another camera.
    function selection(camera,planes,cull){
        const set=planes.map(({normal:u,distance})=>({x:u.x,y:u.y,z:u.z||0,distance,
            a:Math.abs(u.x),b:Math.abs(u.y),c:Math.abs(u.z)}));
        const lens=camera.projection;
        const eye=!cull&&lens.layerCullDistances?S.cameras.motion(camera):null;
        const axis=eye&&!lens.layerCullSpherical?M.rotate(eye.q,M.v(0,0,1)):null;
        const query={eye,axis,lod:S.levels?.selector(camera),inside(box){
            const h=box.extents,c=box.center;
            for(let i=0;i<set.length;i++){
                const p=set[i];
                if(p.x*c.x+p.y*c.y+p.z*(c.z||0)+p.distance+p.a*h.x+p.b*h.y+p.c*h.z<0){
                    // Nearby renderers often fail the same plane. Move that
                    // test first for this camera list only. Keep inclusive
                    // boundaries and the exact dot-product evaluation order.
                    if(i){set[i]=set[0];set[0]=p}
                    return false;
                }
            }
            return true;
        }};
        return n=>canSee(n,camera,planes,cull,query);
    }
    function canSee(n,camera,planes,cull,query){
        if(!n.visible||n.forceRenderingOff||!n.kind||n.dead||n.prefab||n.ui||
            !((cull?.cullingMask??camera.projection.mask)&(1<<n.layer))||!S.active(n))return false;
        if(camera.projection.scene&&!S.cameras.includesScene(camera.projection,n))return false;
        if(!S.hasRenderer(n)||n.levelOwner&&!(query?.lod?query.lod(n):S.levels.accepts(n,camera)))return false;
        const box=S.rendererBounds(n);
        if(query&&!query.inside(box))return false;
        const lens=camera.projection,limit=lens.layerCullDistances?.[n.layer];
        if(cull){
            const cutoff=cull.layerDistances[n.layer];
            if(cull.spherical){
                if(cutoff>0&&M.len(M.sub(box.center,cull.origin))-M.len(box.extents)>cutoff)return false;
            }else{
                const a=cull.forward,e=box.extents;
                const radius=Math.abs(a.x)*e.x+Math.abs(a.y)*e.y+Math.abs(a.z)*e.z;
                if(M.dot(box.center,a)-radius>cutoff)return false;
            }
        }else if(limit>0){
            const eye=query?.eye||S.cameras.motion(camera);
            const delta=M.sub(box.center,eye.p);
            const d=lens.layerCullSpherical?M.len(delta):M.dot(delta,query?.axis||M.rotate(eye.q,M.v(0,0,1)));
            if(d-M.len(box.extents)>limit)return false;
        }
        return query?true:!!S.cameras.geometry('TestPlanesAABB',[planes,box]);
    }
    function planesFor(n){
        return S.cameras.geometry('CalculateFrustumPlanes',[S.cameras.call('get_cullingMatrix',n,[])]);
    }
    function isVisible(n){
        for(const c of S.cameras.enabled())if(canSee(n,c,planesFor(c)))return true;
        return false;
    }
    const invoking=new Set();
    function hasRenderObjects(){
        if(!afterRender.size)return false;
        return S.nodes.some(n=>!n.prefab&&!n.dead&&!n.retiring&&S.active(n)&&
            n.scripts.some(s=>s.$running&&!s.$dead&&!s.$dying&&!s.$retiring&&afterRender.has(s.$type)));
    }
    function invokeRenderObjects(){
        const camera=S.cameras.call('get_current',null,[]);
        if(invoking.has(camera))fail('Recursive OnRenderObject callbacks are not supported');
        if(!afterRender.size)return;
        // A callback can create or destroy a behaviour. Only this invocation
        // keeps the original set. The next one must observe the changes.
        invoking.add(camera);
        try{
            for(const n of S.nodes.slice())
                if(!n.prefab&&!n.dead&&n.scripts.some(s=>afterRender.has(s.$type)))S.hook(n,'OnRenderObject');
        }finally{invoking.delete(camera)}
    }
    function callbacks(camera,draw,last=true,base=camera,events=true){
        const cam=camera.components.Camera;
        if(visiting.has(cam))fail('Camera.Render cannot recursively render the current camera');
        if(visiting.size>=8)fail('Maximum nested camera draws exceeded');
        const prior=S.cameras.call('get_current',null,[]),outer=active,source=imageSource;
        const finish=S.gl?.enter(camera);
        let submitted;
        visiting.add(cam);
        S.cameras.call('SetupCurrent',null,[cam]);
        try{
            const target=S.visual.texture(camera.projection.target);
            if(target)select(target);
            if(S.post)S.post.camera(camera);
            if(S.features)S.features.open(camera,base,last);
            if(events&&S.doc.pipelineHooks)S.commands.cameraEvent(cam,false);
            if(S.features)S.features.prepare();
            S.hook(camera,'OnPreCull');
            // A beginCameraRendering listener may reduce detail only for a
            // reflection. Preserve each camera's choice until Lens draws it.
            if(S.levels)S.levels.capture(camera);
            const groups=S.culling?.wants(cam);
            const planes=(groups||listeners.size)&&planesFor(camera);
            if(groups)S.culling.update(cam,planes);
            if(listeners.size)for(const n of S.visible){
                if(!n.scripts?.some(observes)||!canSee(n,camera,planes))continue;
                if(!observed.has(n)){
                    observed.add(n);
                    S.hook(n,'OnBecameVisible');
                }
                n.lastVisible=S.time.frameCount;
                S.hook(n,'OnWillRenderObject');
            }
            S.hook(camera,'OnPreRender');
            // Capture the value for this pass before OnPostRender resets it.
            camera.pixelSnapSpacing=S.pixelSnapSpacing||0;
            if(S.features)S.features.before();
            if(S.doc.aoSamples)S.cameras.obscurance(camera);
            if(S.commands)S.commands.runEvent(camera,false,planes);
            // GL state is global and can be restored by OnPostRender or
            // a nested render. Lens consumes the view later in the frame.
            if(!draw){
                camera.cullingFrame=S.time.frameCount;
                camera.invertFaces=invert;
            }
            submitted=draw?.();
            if(S.features){
                S.features.after();
                // Manual cameras capture ordinary objects at draw time.
                // Their final renderer list, subviews and color passes only
                // exist after URP has finished that particular submission.
                // Attach them before the camera can be reused on a new target.
                if(submitted){
                    const info=submitted.info=S.features.output(camera,submitted.info);
                    const view=info.captured;
                    if(view&&info.featureList)
                        view.parts=view.parts.filter(p=>p.submitted||info.featureList.has(p.sourceRenderer));
                }
            }
            if(S.commands)S.commands.runEvent(camera,true);
            if(S.doc.viewHistory)S.cameras.commit(camera,!draw);
            // OnRenderObject also reaches behaviours without renderers
            // and is independent of the current camera's culling mask.
            invokeRenderObjects();
            S.hook(camera,'OnPostRender');
            if(camera.id===S.doc.camera&&S.doc.display&&!target){
                const size=shape(S.screen.width,Math.round(S.screen.width/S.doc.aspect));
                imageSource={$type:'RenderTexture',target:true,panel:true,id:':panel:source',...size,created:true};
                active=imageSource;
                S.hook(camera,'OnRenderImage',[imageSource,null]);
            }
            if(events&&S.doc.pipelineHooks)S.commands.cameraEvent(cam,true);
        }finally{
            try{if(S.features)S.features.close(camera)}
            finally{
                finish?.(submitted);
                visiting.delete(cam);
                try{if(S.commands&&!visiting.size)S.commands.clearTemps()}
                finally{
                    active=outer?.$dead?null:outer;imageSource=source;
                    S.cameras.call('SetupCurrent',null,[prior]);
                }
            }
        }
    }
    function finishFrame(){
        finalImage=null;finished.clear();
        const list=S.cameras.enabled();
        const visit=node=>{
            if(node.dead||node.universal?.renderType===1)return;
            const layers=S.features?S.cameras.overlays(node):null;
            callbacks(node,null,!layers?.length);
            const overlays=layers||S.cameras.overlays(node);
            if(overlays)for(const view of overlays)callbacks(view.n,null,view===overlays.at(-1),node);
        };
        if(S.doc.pipelineHooks)S.commands.frame(list,visit);
        else for(const node of list)visit(node);
        for(const n of observed)if(n.lastVisible!==S.time.frameCount){
            observed.delete(n);
            if(!n.dead)S.hook(n,'OnBecameInvisible');
        }
    }
    function composite(src,dst,mat,pass=-1){
        if(!imageSource||dst||src!==imageSource)fail('Use the main screen camera OnRenderImage source and destination for a material blit');
        if(!mat){finalImage=null;return}
        const key=mat.shader?.name,config=S.doc.compositors?.[key];
        if(!config||pass>0)fail('Add PolyImagePass to map the texture inputs for '+key);
        const get=k=>k?S.visual.call('Material','GetTexture',mat,[k])||S.visual.shaderValue('GetGlobalTexture',k):null;
        const base=get(config.base)||src,overlay=get(config.overlay);
        if(!base.target||overlay&&!overlay.target)fail('Use 2D render targets in the screen compositor');
        finalImage={base,overlay,fit:config.fit};
    }
    function cameraDraw(n,stack,events=true){
        if(n.universal?.renderType===1)return;
        const layers=stack?S.cameras.overlays(n):null;
        let entry;
        callbacks(n,()=>entry=submit(n,stack),!layers?.length,n,events);
        if(layers)for(const layer of layers)
            callbacks(layer.n,()=>entry?.overlays?.find(view=>view.n===layer.n),layer===layers.at(-1),n,events);
    }
    function render(n){
        S.terrain?.paint?.finish();
        if(n.pixel)S.cameras.grid(n);
        if(S.doc.pipelineHooks)return S.commands.frame([n],()=>cameraDraw(n,true),true);
        S.host?.pipelineLights();
        if(S.doc.renderHooks)return cameraDraw(n,true);
        if(S.post)S.post.camera(n);
        if(S.doc.aoSamples)S.cameras.obscurance(n);
        submit(n);
    }
    function request(type,name,a,b){
        const single='Rendering.Universal.UniversalRenderPipeline+SingleCameraRequest';
        const standard='Rendering.RenderPipeline+StandardRequest';
        if(name==='.ctor')return {$type:type,destination:null,mipLevel:0,face:-1,slice:0};
        if(name==='RenderSingleCamera'){
            // Older URP code can issue this from a camera begin hook.
            // The request stays inside the current context. Raising the
            // event again would recursively schedule the reflection.
            if(!b?.$node?.projection)fail('RenderSingleCamera requires a camera');
            return cameraDraw(b.$node,false,false);
        }
        const valid=!!S.doc.urp&&(b?.$type===standard||b?.$type===single);
        if(name==='SupportsRenderRequest')return +valid;
        if(!valid||!a?.$node?.projection)fail('Unsupported render request or camera');
        const n=a.$node,dst=b.destination,previous=n.projection;
        if(!dst?.target||dst.$dead)fail('SubmitRenderRequest requires a destination');
        if(b.mipLevel||b.slice||b.face!==-1||dst.dimension!==2&&(dst.dimension!==5||dst.volumeDepth!==1))
            fail('SubmitRenderRequest supports the base mip of a 2D color target');
        if(n.universal?.renderType===1)return;
        const nested=n.processingRequest;
        n.processingRequest=true;
        n.projection={...previous};
        try{
            S.cameras.call('set_targetTexture',n,[dst]);
            S.commands.frame([n],()=>cameraDraw(n,b.$type===standard),true);
        }finally{n.processingRequest=nested;n.projection=previous}
    }
    // The host executes at the end of the frame. Retain draw-time properties
    // so a script can restore layers, swap targets, or destroy a stroke as soon
    // as Camera.Render returns. Leave live rigs attached to their bone arrays.
    const draws=[];
    function capturable(n){
        return !!(n.kind&&!n.ui&&!n.fx&&!n.tilemap&&!n.label&&n.parts?.length&&
            n.kind!=='SpriteMask'&&S.hasRenderer(n));
    }
    // Lens renders with a proper rotation and mirrors the resulting
    // image as a separate UV operation. Account for that reflection
    // when choosing the faces that reach the texture in the first place.
    function reverseFaces(info,pose,override=invert){
        const p=info?.customProjection;
        const flip=p&&p.m00*p.m11-p.m01*p.m10<0;
        return (!!override!==!!pose?.flip)!==!!flip;
    }
    function automatic(n,info,pose,main=false){
        const saved=n.cullingFrame===S.time.frameCount?n.invertFaces:invert;
        const flip=reverseFaces(info,pose,saved);
        return flip||n.replacement?snapshot(n,info,pose,main,flip):null;
    }
    function primaryView(n){
        if(!n?.projection||n.projection.target||!S.active(n)||!n.components.Camera.$enabled)return null;
        if(!n.replacement&&!n.projection.customView&&!n.projection.customProjection&&
            !(n.cullingFrame===S.time.frameCount?n.invertFaces:invert))return null;
        return automatic(n,n.projection,S.cameras.motion(n),true);
    }
    function snapshot(camera,info,pose,main=false,reverse=reverseFaces(info,pose)){
        const parts=[],view={parts,main,reverse,
            pose:{p:copy(pose.p),q:copy(pose.q),flip:!!pose.flip},projection:{...info}};
        const back=M.rotate(pose.q,M.v(0,0,-1)),replacement=camera.replacement;
        const foliage=S.terrain?.foliage;
        const nodes=foliage?[...S.visible,...foliage.present(camera)]:S.visible;
        function capture(n){
            if(!capturable(n)||n.onlyCamera&&n.onlyCamera!==camera)return;
            if(!n.submitted&&(info.scene&&!S.cameras.includesScene(info,n)||info.featureList&&!info.featureList.has(n)))return;
            if(!n.visible||n.forceRenderingOff||n.sprite===null||n.sprite?.incomplete||!((info.mask??-1)&(1<<n.layer)))return;
            const pose=n.submitted?n:S.world(n);
            const item={name:n.name,kind:n.kind,parent:0,tag:n.tag,components:n.components,raw:n.raw,active:true,
                visible:true,layer:n.layer,sortLayer:n.sortLayer,order:n.order,drawOrder:n.drawOrder,
                p:copy(pose.p),q:copy(pose.q),s:copy(pose.s),parts:n.parts.map(p=>S.visual.captured(p,replacement)),
                onlyCamera:camera,captured:view,sourceRenderer:n,skin:n.skin,morph:n.morph,cloth:n.cloth,renderFlags:n.renderFlags,
                sprite:n.sprite,flipX:n.flipX,flipY:n.flipY,paint:n.paint&&S.visual.captured(n.paint,replacement),
                bounds:n.bounds,renderingLayerMask:n.renderingLayerMask,lightLayer:n.lightLayer};
            if(n.submitted){
                item.submitted=true;
                item.selectedSubmesh=n.selectedSubmesh;
                item.prevObjectToWorld=n.prevObjectToWorld;
                item.shaderUser=n.shaderUser;
                item.maskInteraction=n.maskInteraction;
                item.stencilRead=n.stencilRead;
                if(item.paint)item.paintParts=[item.paint];
            }
            if(n.drawMesh){
                item.drawMesh={mesh:n.drawMesh.mesh};
                item.forceMeshLod=S.meshes.meshLevel(n,camera,view);
                if(n.slots)item.slots=n.slots.map(p=>S.visual.captured(p,replacement));
            }
            if(n.line){
                item.line=S.lines.snapshot(n.line);
                item.back=back;
            }
            if(!item.parts.every(p=>!p||p.materialMissing))parts.push(item);
        }
        for(const n of nodes)capture(n);
        // Include submissions made by beginCameraRendering before the
        // scene is captured. Later submissions belong to later views.
        if(S.commands)for(const n of S.commands.draws)if(n.submitted&&!n.graphDraw)capture(n);
        return {...info,captured:view};
    }
    function appendView(info){
        if(!info?.captured)return;
        for(const n of info.captured.parts){
            n.id=-1000000-(S.commands?.draws.length||0)-draws.length;
            draws.push(n);
        }
    }
    function replacement(n,name,value,tag){
        if(name==='ResetReplacementShader'){n.replacement=null;return}
        // Unity's scriptable pipeline draws with each object's material,
        // including in the RenderWithShader path. Built-in selects a
        // subshader by the replacement tag at submission time.
        const spec=S.doc.scriptableCamera||S.doc.urp?null:
            value?{value,tag:(tag||'').toLowerCase()}:null;
        if(name==='SetReplacementShader'){n.replacement=spec;return}
        const previous=n.replacement;
        n.replacement=spec;
        try{return render(n)}
        finally{n.replacement=previous}
    }
    function submit(n,stack=true){
        const l=n.projection,t=S.visual.texture(l.target);
        if(!t)fail('Camera.Render needs an explicit targetTexture on SPECS');
        if(!S.active(n))return;
        create(t);
        const pose=S.cameras.motion(n);
        const info=S.features?S.features.output(n,l):l;
        const overlays=stack?S.cameras.overlays(n):null;
        if(overlays&&S.features)for(const layer of overlays){
            layer.info=S.features.output(layer.n,layer.info);layer.featureCopy=true;
        }
        const captured=snapshot(n,info,pose);
        manual.delete(t.id);
        const entry={n,info:captured,featureCopy:true,detail:n.detail,overlays,pose:captured.captured.pose};
        manual.set(t.id,entry);
        return entry;
    }
    function passes(limit=8,primary=null){
        draws.length=0;
        appendView(primary);
        const list=[];
        for(const n of S.cameras.all()){
            const info=n.projection;
            if(!info?.target||n.universal?.renderType===1||n.dead||n.prefab||!S.active(n)||!n.components.Camera?.$enabled)continue;
            const t=S.visual.texture(info.target);
            if(!t||t.$dead||finished.get(n)===t)continue;
            const pose=S.cameras.motion(n);
            list.push({n,info:automatic(n,info,pose)||info,overlays:S.cameras.overlays(n),pose});
        }
        list.sort((a,b)=>(a.info.depth||0)-(b.info.depth||0));
        // Two dependent draws into alternating surfaces must execute in
        // script order. For an enabled camera the later automatic draw wins.
        const before=[];
        for(const pass of manual.values()){
            if(!pass.n.dead&&!list.some(p=>p.n===pass.n&&p.info.target===pass.info.target))before.push(pass);
        }
        if(before.length)list.unshift(...before);
        manual.clear();
        if(S.commands)for(const pass of S.commands.passes.values())list.push(pass);
        if(S.features)S.features.append(list);
        S.toolkit?.views?.append(list,limit);
        S.cubes?.append(list,limit);
        for(const entry of list){
            appendView(entry.info);
            draw(S.visual.texture(entry.info.target));
        }
        return list;
    }
    // Allocating a target does not submit a draw. A partial write into
    // fresh storage must not read an uninitialized Lens render texture.
    function populated(t){return t.created&&(!t.fresh||t.cpu||t.computePixels)}
    function draw(t){
        create(t);t.fresh=false;
        S.transfers?.invalidate(t);
        if(t.cpu||t.computePixels){t.channel=t.cpu=t.computePixels=null;t.revision++;S.adapter.upload?.(t,null)}
    }
    // Keep R8 and R16 control values at their logical precision. The Lens
    // display samples a derived RGBA8 preview. A CPU readback or another
    // single-channel transfer must not round-trip through that preview.
    function uploaded(t,rgba,channel=null,copy=false){
        if(!copy)S.transfers?.invalidate(t);
        create(t);t.fresh=false;manual.delete(t.id);
        if(t.owner)S.cubes.mark(t);
        const g=t.graphicsFormat;
        if(g===21||g===5){
            const bytes=g===21?2:1,n=t.width*t.height;
            const dst=bytes===2?new Uint16Array(n):new Uint8Array(n);
            const preview=new Uint8Array(n*4),q=bytes===2?257:1;
            for(let i=0;i<n;i++){
                const v=channel?channel[i]:rgba[i*4];
                dst[i]=channel?(channel.BYTES_PER_ELEMENT===bytes?v:bytes===2?v*257:Math.round(v/257)):v*q;
                preview[i*4]=Math.round(dst[i]/q);preview[i*4+3]=255;
            }
            t.channel=dst;rgba=preview;
        }else t.channel=null;
        t.computePixels=null;t.cpu=rgba;t.revision=(t.revision||0)+1;
        S.adapter.upload?.(t,rgba);
    }
    function cpuSize(t){
        requireTarget(t);
        if(t.width>1024||t.height>1024)fail('Readback and CPU copies require render targets no larger than 1024 per edge');
    }
    // Camera.Render snapshots are submitted on the Lens render thread.
    // A synchronous CPU consumer may need to wait for that particular
    // submission. Ordinary sampling, cached pixels and unrelated surfaces
    // must never wait. Inspect both surfaces for partial texture copies.
    function pending(type,name,args,x){
        const queued=t=>{
            if(t?.dimension===4){
                const part=S.cubes?.waiting(t)||t.faces?.find(item=>item&&manual.has(item.id));
                if(part)return part;
            }
            return t?.target&&manual.has(t.id)?t:null;
        };
        if(type==='Texture2D')return queued(active);
        if(type==='RenderTexture')return queued(S.get(x))||queued(args[0]);
        if(type==='Rendering.AsyncGPUReadback')return queued(args[name.includes('IntoNative')?1:0]);
        if(type!=='Graphics')return null;
        if(name==='Blit')return args[2]?.$type==='Material'?null:queued(args[0]);
        if(name==='CopyTexture')return queued(args[0])||queued(args[args.length===12?7:args.length/2]);
        if(name==='ExecuteCommandBuffer'){
            for(const [op,a,param,mode] of args[0]?.records||[]){
                const id=t=>queued(t?.$type==='Rendering.RenderTargetIdentifier'?
                    t.texture||(t.builtin===1?active:null):t);
                let wait;
                if(op==='RequestReadback'&&mode?.texture)wait=queued(a[mode.into?1:0]);
                else if(op==='GenerateMips'||op==='Blit'&&a[2]?.$type!=='Material')wait=id(a[0]);
                else if(op==='CopyTexture')wait=id(a[0])||id(a[a.length===12?7:a.length/2]);
                if(wait)return wait;
            }
        }
        return null;
    }
    // The exported preview image, CPU data and actual GPU chain
    // can all have different resolutions for the same texture.
    function extent(t){
        const mip=S.host?.mipLimit(t)||0;
        const level=t.uploadLevels?.[mip]||t.gpuLayout?.levels[mip];
        if(level)return {width:level.width,height:level.height,mip};
        const original=S.readbacks&&!t.target&&t.readable&&t.byteCount>0;
        const w=t.sourceWidth??t.width,h=t.sourceHeight??t.height;
        return {width:Math.max(1,Math.min(original?w:t.width,w>>mip)),
            height:Math.max(1,Math.min(original?h:t.height,h>>mip)),mip};
    }
    function data(src){
        if(!src||src.$dead)fail('Missing source texture');
        if(src.dimension===4)fail('Select a cubemap face before copying pixels');
        if(src.target){
            if(S.adapter.deferDraw&&manual.has(src.id))fail('Readback during a synchronous callback cannot wait for Camera.Render');
            if(src.panel)fail('Use an explicit render target for a readable source');
            cpuSize(src);
            if(src.cpu)return src.cpu;
            if(!src.created)fail('The render target has not been drawn');
        }
        if(src.snapshot)return src.snapshot;
        if(S.readbacks&&!src.target&&(src.gpuLayout||src.readable&&src.byteCount>0))return S.readbacks.rgba(src);
        const bytes=S.adapter.readTexture?.(src);
        const size=extent(src);
        if(!bytes||bytes.length!==size.width*size.height*4)fail('Texture has no completed render or upload. Try again after the next frame.');
        return bytes;
    }
    function read(t,r,x,y){
        if(!t?.data)fail('ReadPixels needs a readable runtime Texture2D');
        const game=!active&&S.doc.display&&S.capture?.frame();
        const src=game||requireTarget(active),w=Math.trunc(r.width),h=Math.trunc(r.height);
        const sx=Math.trunc(r.x),sy=Math.trunc(r.y);
        const l=t.levels[0];
        if(Math.min(sx,sy,x,y,w,h)<0||sx+w>src.width||sy+h>src.height||x+w>l.width||y+h>l.height)
            fail('ReadPixels rectangle is outside a texture');
        if(!game&&S.pixels.fmt.readTarget(src,t,sx,sy,x,y,w,h))return;
        const input=game?game.pixels:src.owner?S.cubes.read(src.owner,src.face):data(src);
        for(let j=0;j<h;j++){
            const start=((sy+j)*src.width+sx)*4;
            S.pixels.row(t,(y+j)*l.width+x,input.subarray(start,start+w*4));
        }
    }
    function transfer(args,resolve=x=>x){
        const n=args.length,second=n===2?1:n===4?2:n===6?3:7;
        if(![2,4,6,12].includes(n))fail('Unexpected CopyTexture signature');
        const src=resolve(args[0]),dest=resolve(args[second]);
        if(!src||!dest||src.$dead||dest.$dead)fail('CopyTexture requires live textures');
        if(S.pixels?.copyUploaded(src,dest,args,second))return;
        if(S.transfers?.copy(src,dest,args,second))return;
        if(src.dimension===4||dest.dimension===4)return S.cubes.copy(src,dest,args,second);
        if(src.$volume||dest.$volume)fail('Copying texture volumes requires matching texture storage');
        if(n!==2&&(args[1]!==0||args[second+1]!==0))fail('CopyTexture requires element zero of 2D textures');
        const from=n>=6?args[2]:0,to=n>=6?args[second+2]:0;
        const box=n===12?[...args.slice(3,7),args[10],args[11]]:null;
        if(from||to)fail('Only readable Texture2D assets can copy mip levels above zero');
        if(!box)return blit(src,dest,undefined,undefined,true);
        const {width:sw,height:sh,mip:a}=extent(src),{width:dw,height:dh,mip:b}=extent(dest);
        const [x,y,w,h,u,v]=S.pixels?S.pixels.region(box,a,b):box;
        if(dest.target)cpuSize(dest);
        else if(!S.pixels)fail('Expected a writable destination');
        if(Math.min(x,y,w,h,u,v)<0||x+w>sw||y+h>sh||u+w>dw||v+h>dh)
            fail('CopyTexture region exceeds a texture');
        const source=data(src);
        const bytes=!dest.target?new Uint8Array(w*h*4):populated(dest)?data(dest).slice():new Uint8Array(dw*dh*4);
        for(let j=0;j<h;j++){
            const i=((y+j)*sw+x)*4,k=(v+j)*dw+u;
            const row=source.subarray(i,i+w*4);
            bytes.set(row,(dest.target?k:j*w)*4);
        }
        if(dest.target){
            let values;
            if(dest.channel||src.channel&&(dest.graphicsFormat===21||dest.graphicsFormat===5)){
                const unit=dest.graphicsFormat===21?257:1;
                values=dest.channel?.slice()||(unit===1?new Uint8Array(dw*dh):new Uint16Array(dw*dh));
                for(let j=0;j<h;j++)for(let i=0;i<w;i++){
                    const p=(y+j)*sw+x+i;
                    const k=src.channel?src.channel[p]/(src.channel.BYTES_PER_ELEMENT===2?257:1):source[p*4];
                    values[(v+j)*dw+u+i]=Math.round(k*unit);
                }
            }
            uploaded(dest,bytes,values);
        }else S.pixels.writeUploaded(dest,bytes,u,v,w);
    }
    // Resolve a coverage window in bottom-left pixel coordinates. It
    // limits writes only. A blit still samples against the entire target.
    function windowPixels(t,r){
        if(!r)return null;
        const x=Math.max(0,Math.ceil(r.x-.5)),y=Math.max(0,Math.ceil(r.y-.5));
        const right=Math.min(t.width,Math.ceil(r.x+r.width-.5)),top=Math.min(t.height,Math.ceil(r.y+r.height-.5));
        return x||y||right<t.width||top<t.height?{x,y,right,top}:null;
    }
    function blit(src,dest,scale=v2(1,1),offset=v2(),exact=false,scissor=null){
        if(!dest||src===dest)fail('Specify a separate destination texture');
        if(dest.target)cpuSize(dest);
        else if(!exact||!S.pixels)fail('Expected a writable texture');
        const {width:w,height:h}=extent(dest);
        const {width:sw,height:sh,mip}=extent(src);
        if(exact&&(sw!==w||sh!==h))fail('CopyTexture requires equal dimensions');
        if(w*h>1048576)fail('Limit pixel copies to one megapixel');
        const crop=windowPixels(dest,scissor);
        if(crop&&(crop.x>=crop.right||crop.y>=crop.top))return select(dest);
        if(!exact&&S.transfers?.blit(src,dest,scale,offset,crop))return select(dest);
        const input=data(src);
        let bytes,channel=null;
        if(!crop&&sw===w&&sh===h&&scale.x===1&&scale.y===1&&!offset.x&&!offset.y){
            bytes=input.slice();channel=src.channel;
            if(!channel&&src.format===9&&src.uploaded&&!src.target){
                const base=src.uploadLevels?.[mip]?.offset||0;
                channel=new Uint16Array(src.uploaded.buffer,src.uploaded.byteOffset+base,w*h);
            }
        }
        else{
            bytes=crop&&populated(dest)?data(dest).slice():new Uint8Array(w*h*4);
            if(crop&&dest.channel)channel=dest.channel.slice();
            const start=crop?.x??0,end=crop?.right??w,bottom=crop?.y??0,top=crop?.top??h;
            const at=(i,size)=>src.wrap===0?(i%size+size)%size:clamp(i,0,size-1);
            for(let j=bottom;j<top;j++)for(let i=start;i<end;i++){
                const x=((i+.5)/w*scale.x+offset.x)*sw-.5,y=((j+.5)/h*scale.y+offset.y)*sh-.5;
                const k=(j*w+i)*4;
                if(src.filter===0){
                    const from=(at(Math.floor(y+.5),sh)*sw+at(Math.floor(x+.5),sw))*4;
                    for(let c=0;c<4;c++)bytes[k+c]=input[from+c];
                }else{
                    const x0=Math.floor(x),y0=Math.floor(y),u=x-x0,v=y-y0;
                    const left=at(x0,sw)*4,right=at(x0+1,sw)*4,b=at(y0,sh)*sw*4,t=at(y0+1,sh)*sw*4;
                    for(let c=0;c<4;c++)bytes[k+c]=Math.round(
                        (input[b+left+c]*(1-u)+input[b+right+c]*u)*(1-v)+(input[t+left+c]*(1-u)+input[t+right+c]*u)*v);
                }
                if(channel)channel[k>>2]=bytes[k]*(channel.BYTES_PER_ELEMENT===2?257:1);
            }
        }
        if(dest.target){
            uploaded(dest,bytes,channel);
            if(!exact)select(dest);
        }else{
            S.pixels.writeUploaded(dest,bytes);
        }
    }
    // GL and command buffers supply clear colors in working space.
    // Only the RGB channels change when writing a color-encoded target.
    function encodeClear(dest,value){
        return dest.sRGB?M.tint('get_gamma',[],value):value;
    }
    function intersection(r,s){
        if(!r||!s)return r||s;
        const x=Math.max(r.x,s.x),y=Math.max(r.y,s.y);
        return {x,y,width:Math.min(r.x+r.width,s.x+s.width)-x,
            height:Math.min(r.y+r.height,s.y+s.height)-y};
    }
    function clear(depth,color,value,viewport=null,scissor=null){
        if(!color)return;
        const dest=requireTarget(active);cpuSize(dest);
        // Clearing a whole surface is a load action. A partial
        // viewport uses a rectangle draw and obeys the scissor.
        const crop=windowPixels(dest,viewport);
        const area=crop&&scissor?windowPixels(dest,intersection(viewport,scissor)):crop;
        if(area&&(area.right<=area.x||area.top<=area.y))return;
        const {width:w,height:h}=dest,ink=M.ar(encodeClear(dest,value));
        if(S.transfers?.clear(dest,ink,area))return;
        const rgba=ink.map(x=>Math.round(255*clamp(x)));
        const bytes=area&&populated(dest)?data(dest).slice():new Uint8Array(w*h*4);
        const channel=dest.graphicsFormat===21?(area&&dest.channel?dest.channel.slice():new Uint16Array(w*h)):null;
        const red=Math.round(clamp(value.r)*65535);
        const {x,y,right,top}=area||{x:0,y:0,right:w,top:h};
        for(let j=y;j<top;j++){
            const start=j*w+x,end=j*w+right;
            for(let i=start;i<end;i++)bytes.set(rgba,i*4);
            if(channel)channel.fill(red,start,end);
        }
        dest.background=area?null:ink;
        uploaded(dest,bytes,channel);
    }
    function gpu(a,into){
        const m=copy(a),z=profile.z??1,w=profile.w||0,y=(into?profile.textureY:profile.y)??1;
        for(let j=0;j<4;j++){
            m['m1'+j]*=y;m['m2'+j]=z*a['m2'+j]+w*a['m3'+j];
        }
        return m;
    }
    function call(type,name,target,args,sig){
        const x=S.get(target),[a,b,c,d]=args,key=name.slice(4);
        if(type==='Camera'){
            if(name==='Render')return render(x.$node);
            if(name!=='get_activeTexture')return replacement(x.$node,name,a,b);
            return S.cameras.call('get_current',null,[])===x?active:null;
        }
        if(type==='Graphics'){
            if(name==='Blit'){
                if(c?.$type==='Material'&&b&&S.doc.fullScreenPasses){
                    S.features.blit(a,b,c,d??-1);
                    return select(b);
                }
                if(c?.$type==='Material'||!b&&imageSource)return composite(a,b,c,d);
                return blit(a,b,c??undefined,d);
            }
            if(name==='CopyTexture')return transfer(args);
            if(name==='ConvertTexture')return S.transfers.convert(args);
            if(name==='SetRenderTarget')return attachments.bind(args,sig);
            if(name==='get_activeColorBuffer'||name==='get_activeDepthBuffer')
                return attachments.buffer(active,name==='get_activeDepthBuffer');
        }
        if(type==='RenderTargetSetup'||type==='Rendering.RenderTargetBinding')
            return attachments.call(type,name,target,args);
        if(type==='GL'){
            if(name==='GetGPUProjectionMatrix')return gpu(a,b);
            if(name==='Clear')return clear(a,b,c);
            if(name==='set_invertCulling'||name==='SetRevertBackfacing'){invert=!!a;return}
            if(name==='get_invertCulling')return +invert;
            if(name==='set_sRGBWrite'){writeSRGB=!!a;return}
            if(name==='get_sRGBWrite')return +writeSRGB;
            if(S.gl)return S.gl.call(name,args);
        }
        if(type==='RenderTextureDescriptor'){
            if(name==='.ctor'){
                const value=descriptor(args,false,false,sig);
                if(target?.$ref)S.write(target,value);
                else if(x)Object.assign(x,value);
                return value;
            }
            if(name==='get_flags')return flags(x);
            if(name==='get_colorFormat'&&!x.graphicsFormat&&x.colorFormat===undefined)return x.shadowSamplingMode?1:3;
            if(name.startsWith('get_'))return typeof x[key]==='boolean'?+x[key]:x[key]??0;
            return field(x,key,a);
        }
        switch(name){
            case '.ctor':case 'GetTemporary':return make(args,name==='GetTemporary',sig);
            case 'ReleaseTemporary':
                if(a&&!a.temp)fail('ReleaseTemporary requires a temporary texture');
                return release(a,true);
            case 'get_active':return active?.owner||active;
            case 'get_colorBuffer':case 'get_depthBuffer':
                create(x);return attachments.buffer(x,name==='get_depthBuffer');
            case 'SupportsStencil':return +(S.formats?S.formats.graphic('IsStencilFormat',a.depthStencilFormat||0):
                [92,94,95].includes(a.depthStencilFormat));
            case 'SetGlobalShaderProperty':return S.visual.shaderValue('SetGlobalTexture',a,x);
            case 'get_memorylessMode':return x.memoryless||0;
            case 'set_active':return select(a);
            case 'GenerateMips':return S.transfers.generate(x);
        case 'ConvertToEquirect':return S.transfers.equirect(x,a,b);
        case 'Create':return create(x);
            case 'Release':return release(x);
            case 'IsCreated':return +!!x.created;
            case 'DiscardContents':if(a!==false&&a!==0){S.transfers?.invalidate(x,true);x.channel=x.cpu=x.computePixels=null;x.fresh=true;x.revision++}return;
            case 'get_descriptor':return describe(x);
            case 'set_descriptor':if(x.created)fail('Release before changing the texture descriptor');configure(x,a);return;
            case 'get_isPowerOfTwo':return +(power(x.width)&&power(x.height));
            case 'set_isPowerOfTwo':return; // Deprecated Unity hint.
        }
        if(name.startsWith('get_'))return typeof x[key]==='boolean'?+x[key]:x[key]??0;
        if(name.startsWith('set_')){
            if(x.created&&key!=='autoGenerateMips')fail('Release before changing '+key);
            const d=describe(x);
            field(d,({depth:'depthBufferBits',format:'colorFormat',antiAliasing:'msaaSamples',bindTextureMS:'bindMS',memorylessMode:'memoryless'})[key]||key,a);
            configure(x,d);return;
        }
        throw Error('Unknown render operation '+type+'.'+name);
    }
    return {gpu,draws,present,resolved,pending,hasRenderObjects,invokeRenderObjects,primaryView,reverseFaces,capturable,call,make,request,attachments,transfer,extent,data,draw,uploaded,read,render,passes,pool,create,release,resizeAll,isVisible,finishFrame,describe,descriptor,select,blit,clear,intersection,encodeClear,canSee,selection,planesFor,get finalImage(){return finalImage},get active(){return active},
        get allocated(){return allocated},get available(){return maximum-allocated},get invert(){return invert}};
}
