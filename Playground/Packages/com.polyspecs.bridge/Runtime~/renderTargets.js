// Only explicit game render targets are readable. Never fall back to the
// physical viewer, an AR camera image, or the system compositor.
function polyRenderTargets(M,S){
    const {v2,copy,clamp}=M,profile=S.doc.targets||{};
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
            enableRandomWrite:!!t.enableRandomWrite,useDynamicScale:!!t.useDynamicScale};
    }
    function descriptor(args,isTexture=false,temp=false){
        const [a,b,c,d,e,f]=args;
        if(a?.$type==='RenderTextureDescriptor')return copy(a);
        if(a?.target)return describe(a);
        const t=describe({width:a||0,height:b||0});
        const readWrite=isTexture?(e||0):1;
        colorMode(t,isTexture?d??7:c??7,readWrite===2||!readWrite&&profile.linear);
        depthMode(t,(isTexture?c:d)||0);
        if(temp){t.msaaSamples=f||1;t.useDynamicScale=!!args[8]}
        else if(!isTexture&&e!==undefined)t.mipCount=e;
        else if(isTexture&&f!==undefined)t.mipCount=f;
        return t;
    }
    function configure(t,d){
        t.width=d.width;t.height=d.height;t.depth=d.depthBufferBits;t.format=d.colorFormat;
        t.antiAliasing=d.msaaSamples;t.bindTextureMS=d.bindMS;
        for(const key of ['sRGB','graphicsFormat','dimension','volumeDepth','depthStencilFormat','useMipMap',
            'mipCount','autoGenerateMips','enableRandomWrite','useDynamicScale'])t[key]=d[key];
        if(t.sourceWidth!==undefined){t.sourceWidth=t.width;t.sourceHeight=t.height}
    }
    function field(d,key,a){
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
    function make(args,temp){
        const d=descriptor(args,true,temp);
        const id=':rt:'+(++serial);
        const texture={$type:'RenderTexture',target:true,id,name:'',created:false,filter:1,wrap:1,temp,revision:0};
        configure(texture,d);pool[id]=texture;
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
        if((t.dimension??2)!==2||(t.volumeDepth??1)!==1||t.enableRandomWrite)
            fail('Render targets require a 2D color texture with random write disabled');
        const sz=shape(t.width,t.height);
        const cost=sz.width*sz.height;
        if(allocated+cost>maximum)fail('Render targets exceed the 4 megapixel shared budget. Release unused textures.');
        allocated+=cost;t.sizeInPixels=cost;t.created=true;
        return 1;
    }
    function release(t,destroy=false){
        if(!t||t.$dead)return;
        if(t.created)allocated-=t.sizeInPixels;
        t.created=false;t.sizeInPixels=0;
        t.cpu=null;t.revision=(t.revision||0)+1;
        if(active===t)active=null;
        S.video?.outputs.delete(t.id);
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
    let imageSource=null,finalImage=null;
    function canSee(n,camera,planes,cull){
        if(!n.visible||n.dead||n.prefab||!S.active(n)||!n.kind||n.ui||
            !((cull?.cullingMask??camera.projection.mask)&(1<<n.layer)))return false;
        const renderer=S.component(n,'Renderer');
        if(!renderer||n.levelOwner&&!S.levels.accepts(n,camera))return false;
        const box=S.call('Renderer','get_bounds',renderer,[]);
        const lens=camera.projection,limit=lens.layerCullDistances?.[n.layer];
        if(cull){
            const cutoff=cull.layerDistances[n.layer];
            const delta=M.sub(box.center,cull.origin);
            if(cull.spherical){
                if(cutoff>0&&M.len(delta)-M.len(box.extents)>cutoff)return false;
            }else{
                const a=cull.forward,e=box.extents;
                const radius=Math.abs(a.x)*e.x+Math.abs(a.y)*e.y+Math.abs(a.z)*e.z;
                if(M.dot(box.center,a)-radius>cutoff)return false;
            }
        }else if(limit>0){
            const eye=S.cameras.motion(camera);
            const delta=M.sub(box.center,eye.p);
            const d=lens.layerCullSpherical?M.len(delta):M.dot(delta,M.rotate(eye.q,M.v(0,0,1)));
            if(d-M.len(box.extents)>limit)return false;
        }
        return !!S.cameras.geometry('TestPlanesAABB',[planes,box]);
    }
    function planesFor(n){
        return S.cameras.geometry('CalculateFrustumPlanes',[S.cameras.call('get_cullingMatrix',n,[])]);
    }
    function isVisible(n){
        for(const c of S.cameras.enabled())if(canSee(n,c,planesFor(c)))return true;
        return false;
    }
    function callbacks(camera,draw,last=true,base=camera){
        const cam=camera.components.Camera;
        if(visiting.has(cam))fail('Camera.Render cannot recursively render the current camera');
        if(visiting.size>=8)fail('Maximum nested camera draws exceeded');
        const prior=S.cameras.call('get_current',null,[]),outer=active,source=imageSource;
        visiting.add(cam);
        S.cameras.call('SetupCurrent',null,[cam]);
        try{
            const target=S.visual.texture(camera.projection.target);
            if(target)select(target);
            if(S.features)S.features.open(camera,base,last);
            if(S.doc.pipelineHooks)S.commands.cameraEvent(cam,false);
            if(S.features)S.features.prepare();
            S.hook(camera,'OnPreCull');
            // A beginCameraRendering listener may reduce detail only for a
            // reflection. Preserve each camera's choice until Lens draws it.
            if(S.levels)S.levels.capture(camera);
            const planes=planesFor(camera);
            for(const n of S.visible){
                if(!n.scripts?.length||!canSee(n,camera,planes))continue;
                if(!observed.has(n)){
                    observed.add(n);
                    S.hook(n,'OnBecameVisible');
                }
                n.lastVisible=S.time.frameCount;
                S.hook(n,'OnWillRenderObject');
            }
            S.hook(camera,'OnPreRender');
            if(S.features)S.features.before();
            if(S.doc.aoSamples)S.cameras.obscurance(camera);
            if(S.commands)S.commands.runEvent(camera,false);
            if(draw)draw();
            if(S.features)S.features.after();
            if(S.commands)S.commands.runEvent(camera,true);
            S.hook(camera,'OnPostRender');
            if(camera.id===S.doc.camera&&S.doc.display&&!target){
                const size=shape(S.screen.width,Math.round(S.screen.width/S.doc.aspect));
                imageSource={$type:'RenderTexture',target:true,panel:true,id:':panel:source',...size,created:true};
                active=imageSource;
                S.hook(camera,'OnRenderImage',[imageSource,null]);
            }
            if(S.doc.pipelineHooks)S.commands.cameraEvent(cam,true);
        }finally{
            try{if(S.features)S.features.close(camera)}
            finally{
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
        finalImage=null;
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
    function render(n){
        if(S.doc.pipelineHooks)return S.commands.frame([n],()=>callbacks(n,()=>submit(n)),true);
        if(S.doc.renderHooks)return callbacks(n,()=>submit(n));
        if(S.doc.aoSamples)S.cameras.obscurance(n);
        submit(n);
    }
    function submit(n){
        const l=n.projection,t=S.visual.texture(l.target);
        if(!t)fail('Camera.Render needs an explicit targetTexture on SPECS');
        if(!S.active(n))return;
        create(t);
        const pose=S.cameras.motion(n);
        manual.set(t.id,{n,info:{...l},detail:n.detail,overlays:S.cameras.overlays(n),pose:{p:copy(pose.p),q:copy(pose.q),flip:!!pose.flip}});
    }
    function passes(){
        const list=[];
        for(const n of S.nodes){
            const info=n.projection;
            if(!info?.target||n.universal?.renderType===1||n.dead||n.prefab||!S.active(n)||!n.components.Camera?.$enabled)continue;
            const t=S.visual.texture(info.target);
            if(!t||t.$dead)continue;
            list.push({n,info,overlays:S.cameras.overlays(n),pose:S.cameras.motion(n)});
        }
        list.sort((a,b)=>(a.info.depth||0)-(b.info.depth||0));
        for(const pass of manual.values()){
            if(!pass.n.dead&&!list.some(p=>p.n===pass.n&&p.info.target===pass.info.target))list.unshift(pass);
        }
        manual.clear();
        if(S.commands)for(const pass of S.commands.passes.values())list.push(pass);
        if(S.features)S.features.append(list);
        for(const entry of list){
            const t=S.visual.texture(entry.info.target);
            create(t);
            if(t.cpu){t.cpu=null;t.revision++;S.adapter.upload?.(t,null)}
        }
        return list;
    }
    function uploaded(t,rgba){
        create(t);manual.delete(t.id);
        t.cpu=rgba;t.revision=(t.revision||0)+1;
        S.adapter.upload?.(t,rgba);
    }
    function cpuSize(t){
        requireTarget(t);
        if(t.width>1024||t.height>1024)fail('Readback and CPU copies require render targets no larger than 1024 per edge');
    }
    function data(src){
        if(!src||src.$dead)fail('Missing source texture');
        if(src.target){
            if(src.panel)fail('Use an explicit render target for a readable source');
            cpuSize(src);
            if(src.cpu)return src.cpu;
            if(!src.created)fail('The render target has not been drawn');
        }
        if(src.snapshot)return src.snapshot;
        const bytes=S.adapter.readTexture?.(src);
        if(!bytes||bytes.length!==src.width*src.height*4)fail('Texture has no completed render or upload. Try again after the next frame.');
        return bytes;
    }
    function read(t,r,x,y){
        if(!t?.data)fail('ReadPixels needs a readable runtime Texture2D');
        const src=requireTarget(active),w=Math.trunc(r.width),h=Math.trunc(r.height);
        const sx=Math.trunc(r.x),sy=Math.trunc(r.y);
        if(Math.min(sx,sy,x,y,w,h)<0||sx+w>src.width||sy+h>src.height||x+w>t.width||y+h>t.height)
            fail('ReadPixels rectangle is outside a texture');
        const input=data(src);
        for(let j=0;j<h;j++){
            const start=((sy+j)*src.width+sx)*4,out=((y+j)*t.width+x)*4;
            if(t.float)for(let k=0;k<w*4;k++)t.data[out+k]=input[start+k]/255;
            else{
                t.data.set(input.subarray(start,start+w*4),out);
                if(t.format===3)for(let k=3;k<w*4;k+=4)t.data[out+k]=255;
            }
        }
    }
    function blit(src,dest,scale=v2(1,1),offset=v2(),exact=false){
        if(!dest||src===dest)fail('Specify a separate destination texture');
        const w=dest.width,h=dest.height;
        if(exact&&(src.width!==w||src.height!==h))fail('CopyTexture requires equal dimensions');
        if(dest.target)cpuSize(dest);
        else if(!exact||!dest.data)fail('Expected a writable texture');
        if(w*h>1048576)fail('Limit pixel copies to one megapixel');
        const input=data(src);
        let bytes;
        if(src.width===w&&src.height===h&&scale.x===1&&scale.y===1&&!offset.x&&!offset.y)bytes=input.slice();
        else{
            bytes=new Uint8Array(w*h*4);
            const sw=src.width,sh=src.height;
            const at=(i,size)=>src.wrap===0?(i%size+size)%size:clamp(i,0,size-1);
            for(let j=0;j<h;j++)for(let i=0;i<w;i++){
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
            }
        }
        if(dest.target){
            uploaded(dest,bytes);
            if(!exact)select(dest);
        }else{
            if(dest.float)for(let i=0;i<bytes.length;i++)dest.data[i]=bytes[i]/255;
            else dest.data.set(bytes);
            dest.snapshot=bytes;S.adapter.upload?.(dest,bytes);
        }
    }
    // GL and command buffers supply clear colors in working space.
    // Only the RGB channels change when writing a color-encoded target.
    function encodeClear(dest,value){
        return dest.sRGB?M.tint('get_gamma',[],value):value;
    }
    function clear(depth,color,value){
        if(!color)return;
        const dest=requireTarget(active);cpuSize(dest);
        const bytes=new Uint8Array(dest.width*dest.height*4);
        dest.background=M.ar(encodeClear(dest,value));
        const rgba=dest.background.map(x=>Math.round(255*clamp(x)));
        for(let j=0;j<bytes.length;j+=4)bytes.set(rgba,j);
        uploaded(dest,bytes);
    }
    function gpu(a,into){
        const m=copy(a),z=profile.z??1,w=profile.w||0,y=(into?profile.textureY:profile.y)??1;
        for(let j=0;j<4;j++){
            m['m1'+j]*=y;m['m2'+j]=z*a['m2'+j]+w*a['m3'+j];
        }
        return m;
    }
    function call(type,name,target,args){
        const x=S.get(target),[a,b,c,d]=args,key=name.slice(4);
        if(type==='Camera'){
            if(name==='Render')return render(x.$node);
            return S.cameras.call('get_current',null,[])===x?active:null;
        }
        if(type==='Graphics'){
            if(name==='Blit'){
                if(c?.$type==='Material'||!b&&imageSource)return composite(a,b,c,d);
                return blit(a,b,c??undefined,d);
            }
            if(name==='CopyTexture')return blit(a,b,undefined,undefined,true);
            if(name==='SetRenderTarget')return select(a);
        }
        if(type==='GL'){
            if(name==='GetGPUProjectionMatrix')return gpu(a,b);
            if(name==='Clear')return clear(a,b,c);
            if(name==='set_invertCulling'){invert=!!a;return}
            if(name==='get_invertCulling')return +invert;
            if(name==='set_sRGBWrite'){writeSRGB=!!a;return}
            if(name==='get_sRGBWrite')return +writeSRGB;
        }
        if(type==='RenderTextureDescriptor'){
            if(name==='.ctor'){
                const value=descriptor(args);
                if(target?.$ref)S.write(target,value);
                else if(x)Object.assign(x,value);
                return value;
            }
            if(name.startsWith('get_'))return typeof x[key]==='boolean'?+x[key]:x[key]??0;
            return field(x,key,a);
        }
        switch(name){
            case '.ctor':case 'GetTemporary':return make(args,name==='GetTemporary');
            case 'ReleaseTemporary':
                if(a&&!a.temp)fail('ReleaseTemporary requires a temporary texture');
                return release(a,true);
            case 'get_active':return active;
            case 'set_active':return select(a);
            case 'Create':return create(x);
            case 'Release':return release(x);
            case 'IsCreated':return +!!x.created;
            case 'DiscardContents':if(a!==false&&a!==0){x.cpu=null;x.revision++}return;
            case 'get_descriptor':return describe(x);
            case 'set_descriptor':if(x.created)fail('Release before changing the texture descriptor');configure(x,a);return;
            case 'get_isPowerOfTwo':return +(power(x.width)&&power(x.height));
            case 'set_isPowerOfTwo':return; // Deprecated Unity hint.
        }
        if(name.startsWith('get_'))return typeof x[key]==='boolean'?+x[key]:x[key]??0;
        if(name.startsWith('set_')){
            if(x.created&&key!=='autoGenerateMips')fail('Release before changing '+key);
            const d=describe(x);
            field(d,({depth:'depthBufferBits',format:'colorFormat',antiAliasing:'msaaSamples',bindTextureMS:'bindMS'})[key]||key,a);
            configure(x,d);return;
        }
        throw Error('Unknown render operation '+type+'.'+name);
    }
    return {call,read,render,passes,pool,create,release,isVisible,finishFrame,describe,descriptor,select,blit,clear,encodeClear,canSee,planesFor,get finalImage(){return finalImage},get active(){return active},
        get allocated(){return allocated},get invert(){return invert}};
}
