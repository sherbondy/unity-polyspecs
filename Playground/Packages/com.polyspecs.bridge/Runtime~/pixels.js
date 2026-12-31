// Imported and constructed textures use the same CPU storage. A scaled PNG
// is only a display resource. Decompress serialized CPU bytes on first use.
function polyPixels(M,S){
    const pool=Object.create(null);
    const {color,clamp,mix}=M;
    const fmt=polyPixelFormat(M,S),views=polyStorageViews(S);
    const limit=16777216;
    let next=0,used=0;
    const fail=(message,type='UnityException')=>{throw S.exception(message,type)};
    function allocation(bytes,prior=0){
        if(bytes-prior+used>limit)fail('Texture2D allocation exceeds the 16 MiB working set');
    }
    function attach(t,plan,data){
        Object.assign(t,plan,{data,view:new DataView(data.buffer,data.byteOffset,data.byteLength),readable:true});
        used+=plan.bytes;
        return t;
    }
    function settings(args,mode,prior=null){
        const [w,h,arg=prior?.format??4,choice,extra]=args;
        let f=arg,srgb=prior?.sRGB??true,count;
        if(mode==='graphics'||mode==='default'){
            const graphics=mode==='default'?S.doc.defaultFormats?.[arg]:arg;
            [f,srgb]=fmt.formatOf(graphics);
            if(prior)count=choice?-1:1;
            else{
                const flags=(args.length===4?choice:extra)||0;
                if(flags&~3077)fail('Unsupported TextureCreationFlags '+flags);
                count=(flags&1)?(args.length===4?-1:choice):1;
            }
        }else{
            count=mode==='levels'?choice:choice===undefined?(!prior||prior.mipmapCount>1?-1:1):choice?-1:1;
            if(!prior)srgb=!extra;
        }
        return fmt.plan(w,h,f,count,srgb);
    }
    // All six faces share one allocation and lifetime. Use mip-major
    // storage for CopyTexture, readback and NativeArray views.
    function planes(plan,count){
        if(count>1){
            plan.bytes*=count;
            for(const l of plan.levels){l.offset*=count;l.length*=count;l.depth=count}
        }
        return plan;
    }
    function make(args,mode,cube=false){
        const [width,height]=args,plan=planes(settings(args,mode),cube?6:1);
        allocation(plan.bytes);
        const id=':pixels:'+(++next);
        const t={$type:'Texture2D',id,name:'',width,height,wrap:0,filter:1};
        const descriptor=args[6];
        if(!cube)t.ignoreMipmapLimit=true;
        if(!cube&&descriptor?.$type==='MipmapLimitDescriptor'){
            t.ignoreMipmapLimit=!descriptor.useMipmapLimit;
            t.mipmapLimitGroup=descriptor.groupName||'';
        }
        if(cube)Object.assign(t,{$type:'Cubemap',dimension:4,wrap:1,anisoLevel:1,updateCount:0});
        pool[id]=attach(t,plan,new Uint8Array(plan.bytes));
        return t;
    }
    // A renderer can replace two related textures in one operation. Check
    // both plans against the working set before changing either reference.
    function outputs(list){
        const plans=[],seen=new Set();
        let delta=0;
        for(const [prior,w,h,format] of list){
            const t=prior&&!prior.$dead?prior:null,plan=fmt.plan(w,h,format,1,false);
            if(t){
                if(t.$type!=='Texture2D'||t.target||t.builtin||seen.has(t))
                    fail('Expected distinct, writable Texture2D outputs','System.ArgumentException');
                seen.add(t);
            }
            delta+=plan.bytes-(t?.data?t.bytes:0);
            const same=t?.data&&t.width===w&&t.height===h&&t.format===format&&t.mipmapCount===1;
            plans.push({t,plan,same});
        }
        allocation(delta);
        for(const row of plans)if(!row.same)row.data=new Uint8Array(row.plan.bytes);
        return plans.map(({t,plan,same,data})=>{
            const {width,height}=plan.levels[0];
            if(!t)t={$type:'Texture2D',id:':pixels:'+(++next),name:'',ignoreMipmapLimit:true};
            else if(!same){
                free(t);
                S.adapter.upload?.(t,null);
                t.revision=(t.revision||0)+1;
                t.snapshot=t.uploaded=t.uploadLevels=t.gpuLayout=null;
            }
            if(same)t.data.fill(0);
            else{
                t.width=t.sourceWidth=width;t.height=t.sourceHeight=height;
                pool[t.id]=attach(t,plan,data);
            }
            t.filter=0;t.wrap=1;t.updateCount=((t.updateCount||0)+1)>>>0;
            return t;
        });
    }
    function readable(t){
        return !!(t&&!t.$dead&&(t.data||t.readable));
    }
    function unpack(t,size){
        if(size!==t.byteCount||size>limit)fail('Texture byte count does not match the exported mip layout');
        let data;
        if(t.block){
            const packed=S.doc.pixelBlocks?.[t.block];
            if(!packed)fail('Missing serialized pixel block');
            const bytes=new Uint8Array(S.adapter.bytes(packed));
            data=bytes.length===size?bytes:polyInflate(bytes,size);
        }else data=new Uint8Array(size).fill(t.fill||0);
        return data;
    }
    function prepare(t){
        if(!readable(t))fail('Pixel access requires a readable Texture2D. Enable Read/Write on the source texture.');
        if(t.data)return t;
        const w=t.sourceWidth??t.width,h=t.sourceHeight??t.height;
        if(!w||!h)fail('Reinitialize the empty texture before accessing its pixels');
        const plan=planes(fmt.plan(w,h,t.format??4,t.mipmapCount??1,t.sRGB!==false),t.$type==='Cubemap'?6:1);
        allocation(plan.bytes);
        const data=unpack(t,plan.bytes);
        if((S.doc.readback||S.compute||S.doc.targets)&&!t.uploaded){t.uploaded=data.slice();t.uploadLevels=plan.levels}
        return attach(t,plan,data);
    }
    function free(t){
        views.release(t);
        if(t.data)used-=t.bytes;
        t.data=t.view=t.encoded=null;t.whiteAlpha=false;t.readable=false;
    }
    function destroy(t){
        if(!t||pool[t.id]!==t)return;
        if(t.dimension===4)S.cubes?.release(t);
        free(t);t.$dead=true;t.snapshot=t.uploaded=t.uploadLevels=null;delete pool[t.id];
        S.adapter.upload?.(t,null);
    }
    function resize(t,args,mode){
        if(t.$dead||t.target||t.builtin)return 0;
        if(!readable(t))fail('Reinitialize requires a readable Texture2D');
        let plan;
        try{
            plan=settings(args,mode,t);
            allocation(plan.bytes,t.data?t.bytes:0);
        }catch(e){if(e.managed)return 0;throw e}
        const data=new Uint8Array(plan.bytes);
        free(t);
        S.adapter.upload?.(t,null);
        t.width=t.sourceWidth=args[0];t.height=t.sourceHeight=args[1];
        t.snapshot=t.uploaded=t.uploadLevels=t.gpuLayout=null;t.revision=(t.revision||0)+1;
        pool[t.id]=attach(t,plan,data);
        return 1;
    }
    function install(t,plan,data,discard){
        if(t.$dead||t.target||t.builtin||data.length!==plan.bytes)fail('Invalid destination texture');
        allocation(plan.bytes,t.data?t.bytes:0);
        // All potentially failing decode/packing work precedes replacement.
        // Invalidate old NativeArray views before exposing new CPU storage.
        free(t);
        S.adapter.upload?.(t,null);
        t.width=t.sourceWidth=plan.levels[0].width;
        t.height=t.sourceHeight=plan.levels[0].height;
        t.snapshot=t.uploaded=t.uploadLevels=t.gpuLayout=null;
        t.revision=(t.revision||0)+1;
        t.updateCount=((t.updateCount||0)+1)>>>0;
        pool[t.id]=attach(t,plan,data);
        apply(t,false,discard);
    }
    function level(t,n=0){
        const info=t.levels[n];
        if(!info)fail('Invalid mip level '+n);
        return info;
    }
    function index(t,l,x,y){
        const w=l.width,h=l.height;
        // Unity's CPU sampler repeats only Repeat. Other wrap modes clamp.
        const u=(t.wrapU??t.wrap)===0?(x%w+w)%w:clamp(x,0,w-1);
        const v=(t.wrapV??t.wrap)===0?(y%h+h)%h:clamp(y,0,h-1);
        return v*w+u;
    }
    // Unity's bulk Color32 conversion has channel expansion rules that
    // differ from the Color sampler for a few packed formats.
    function asBytes(t,c){
        if(t.format===1)return color(0,0,0,fmt.q8(c.a));
        if(t.format===9)return color(fmt.q8(c.r),fmt.q8(c.r),fmt.q8(c.r),255);
        if(t.format===7){
            const r=Math.round(c.r*31),g=Math.round(c.g*63),b=Math.round(c.b*31);
            return color((r<<3)|(r>>2),(g<<2)|(g>>4),(b<<3)|(b>>2),255);
        }
        return color(fmt.q8(c.r),fmt.q8(c.g),fmt.q8(c.b),fmt.q8(c.a));
    }
    function bilinear(t,l,x,y){
        const i=Math.floor(x),j=Math.floor(y);
        const a=fmt.read(t,l,index(t,l,i,j)),b=fmt.read(t,l,index(t,l,i+1,j));
        const c=fmt.read(t,l,index(t,l,i,j+1)),d=fmt.read(t,l,index(t,l,i+1,j+1));
        const channel=k=>mix(mix(a[k],b[k],x-i),mix(c[k],d[k],x-i),y-j);
        return color(channel('r'),channel('g'),channel('b'),channel('a'));
    }
    function buildMips(t,face=0){
        if(t.mipmapCount<2||fmt.compressed(t.format))return;
        for(let m=1;m<t.levels.length;m++){
            const src=slice(t,m-1,face),dst=slice(t,m,face);
            const u=src.width/dst.width,v=src.height/dst.height;
            const plain=t.format===1||t.format===3||t.format===4||t.format===5||t.format===14||t.format===62||t.format===63;
            if(plain&&(u===2||u===1)&&(v===2||v===1)){
                const row=src.width*t.stride,xStep=(u-1)*t.stride,yStep=(v-1)*row;
                const b=t.data;
                let out=dst.offset;
                for(let y=0;y<dst.height;y++)for(let x=0;x<dst.width;x++){
                    const at=src.offset+y*v*row+x*u*t.stride;
                    for(let k=at;k<at+t.stride;k++)
                        b[out++]=(((b[k]+b[k+xStep])>>1)+((b[k+yStep]+b[k+xStep+yStep])>>1))>>1;
                }
                continue;
            }
            for(let y=0;y<dst.height;y++)for(let x=0;x<dst.width;x++){
                const p=bilinear(t,src,(x+.5)*u-.5,(y+.5)*v-.5);
                const q=f=>plain?Math.floor(f*255+1e-8)/255:f;
                fmt.write(t,dst,y*dst.width+x,q(p.r),q(p.g),q(p.b),q(p.a));
            }
        }
    }
    function rgba(t,face=0,m=0){
        const l=face||t.dimension===4?slice(t,m,face):t.levels[m],n=l.width*l.height;
        if(t.format===4)return t.data.subarray(l.offset,l.offset+l.length);
        if(n>4194304)fail('RGBA8 upload exceeds 16 MiB');
        if(t.encoded?.length!==n*4){t.encoded=new Uint8Array(n*4);t.whiteAlpha=false}
        const result=t.encoded;
        if(t.format===1){
            if(!t.whiteAlpha){result.fill(255);t.whiteAlpha=true}
            for(let i=0;i<n;i++)result[i*4+3]=t.data[l.offset+i];
        }else{
            for(let i=0,j=0;i<n;i++){
                const p=fmt.read(t,l,i);
                result[j++]=fmt.q8(p.r);result[j++]=fmt.q8(p.g);result[j++]=fmt.q8(p.b);result[j++]=fmt.q8(p.a);
            }
        }
        return result;
    }
    // Copy identical storage without converting through Color32. That
    // preserves float/half payloads, block-compressed rows and authored mips.
    // Mip bounds refer to the actual level. A volume shrinks in depth,
    // while a 2D array preserves the number of slices at every level.
    function slice(t,m,index){
        const info=level(t,m),depth=info.depth||1;
        if(!Number.isInteger(index)||index<0||index>=depth)fail('Texture element is out of range','System.ArgumentException');
        const length=info.length/depth;
        return {...info,offset:info.offset+index*length,length,depth:1};
    }
    function copyPixels(dst,args,graphics=false){
        const src=args[0],n=args.length;
        if(!src||src.$dead||!dst||dst.$dead)fail('A live source and destination are required','System.ArgumentNullException');
        if(![1,3,5,11].includes(n))fail('Invalid pixel copy signature','System.ArgumentException');
        if(!graphics&&(!readable(src)||!readable(dst)||src.$volume&&!src.readable||dst.$volume&&!dst.readable))
            fail('Both textures must be readable');
        prepare(src);prepare(dst);
        const all=n===1;
        const from=n>=5?args[2]:0,to=n===11?args[8]:n===5?args[4]:0;
        const box=n===11?[...args.slice(3,7),args[9],args[10]]:null;
        if(box&&fmt.compressed(src.format)&&!graphics)fail('Compressed CopyPixels requires a full level','System.ArgumentException');
        const levels=n>=5?1:src.mipmapCount;
        if(n<5&&levels!==dst.mipmapCount)fail('Mipmap counts must match','System.ArgumentException');
        for(let i=0;i<levels;i++){
            const a=level(src,from+i),b=level(dst,to+i);
            const count=all?a.depth||1:1;
            if(all&&count!==(b.depth||1))fail('Texture depths must match','System.ArgumentException');
            for(let z=0;z<count;z++){
                const sa=all?z:args[1],sb=all?z:n===3?args[2]:n===5?args[3]:args[7];
                copyStorage(src,dst,from+i,to+i,box,sa,sb);
            }
        }
    }
    function copyStorage(src,dst,from,to,box,sourceSlice=0,destSlice=0){
        prepare(src);prepare(dst);
        if(src.format!==dst.format)fail('CopyTexture needs matching texture formats');
        const block=fmt.compressed(src.format)?4:1;
        const a=slice(src,from,sourceSlice),b=slice(dst,to,destSlice);
        const [x,y,w,h,u,v]=box||[0,0,a.width,a.height,0,0];
        if(!box&&(a.width!==b.width||a.height!==b.height))fail('Mipmap sizes do not match');
        if(Math.min(x,y,w,h,u,v)<0||x+w>a.width||y+h>a.height||u+w>b.width||v+h>b.height)
            fail('CopyTexture region exceeds a texture');
        if(box&&block>1&&(x%block||y%block||u%block||v%block||w%block||h%block))
            fail('Compressed texture regions require whole blocks');
        const stride=src.stride,sw=Math.ceil(a.width/block)*stride,dw=Math.ceil(b.width/block)*stride;
        const rows=Math.ceil(h/block),bytes=Math.ceil(w/block)*stride;
        let i=a.offset+(x*stride+y*sw)/block,j=b.offset+(u*stride+v*dw)/block;
        const delta=src===dst&&from===to&&i<j?-1:1;
        if(delta<0){i+=sw*(rows-1);j+=dw*(rows-1)}
        for(let k=0;k<rows;k++,i+=delta*sw,j+=delta*dw)
            dst.data.set(src.data.subarray(i,i+bytes),j);
    }
    function row(t,at,bytes){
        if(t.format===4)t.data.set(bytes,t.levels[0].offset+at*4);
        else for(let i=0;i<bytes.length;i+=4)
            fmt.write(t,t.levels[0],at++,bytes[i]/255,bytes[i+1]/255,bytes[i+2]/255,bytes[i+3]/255);
    }
    // CopyTexture runs against the last upload. A second CPU copy is
    // permitted only when both sides are readable. Neither side may
    // implicitly Apply unrelated, uncommitted SetPixel or NativeArray edits.
    function resident(t){
        if(t.target||t.gpuFaces)return null;
        if(readable(t))prepare(t);
        if(t.dimension===4&&!t.uploaded)S.cubes.image(t);
        if(t.gpuLayout&&S.transfers)return S.transfers.imported(t);
        const levels=t.uploadLevels||t.levels;
        if(!levels||!t.uploaded&&!t.data)return null;
        const data=t.uploaded||new Uint8Array(t.data.length);
        return {...t,levels,data,view:new DataView(data.buffer,data.byteOffset,data.byteLength),
            encoded:null,whiteAlpha:false};
    }
    const mip=t=>S.host?.mipLimit(t)??(t.ignoreMipmapLimit?0:t.activeMipmapLimit??0);
    // Mip arguments in graphics APIs address the resident chain. The
    // CPU Texture2D API and existing NativeArray views keep their indices.
    function gpuView(t,n){
        if(!n)return t;
        if(!t.data)prepare(t);
        const levels=t.levels.slice(n),base=levels[0];
        if(!base)fail('Texture has no resident mip');
        return {...t,levels,mipmapCount:levels.length,width:base.width,height:base.height};
    }
    function region(values,source,dest){
        if(!source&&!dest)return values;
        return values.map((value,i)=>{
            const shift=i<4?source:dest;
            return value<0?-1:Math.max(i===2||i===3?1:0,Math.floor(value/(2**shift)));
        });
    }
    function display(t,gpu){
        const m=mip(t),l=gpu.levels[m];
        if(t.$displayMip!==undefined&&t.$displayMip!==m)t.revision=(t.revision||0)+1;
        t.$displayMip=m;
        if(!S.adapter.upload&&!S.doc.targets)return;
        // Never feed uncommitted CPU edits into a new quality level.
        const bytes=rgba(gpu,0,m);
        if(S.doc.targets)t.snapshot=gpu.format===4&&gpu.data===t.uploaded?bytes:bytes.slice();
        S.adapter.upload?.(t,bytes,l.width,l.height);
    }
    function refreshMip(t){
        if(t.$dead||t.dimension===4||!t.uploaded||t.$displayMip===undefined||t.$displayMip===mip(t))return;
        display(t,resident(t));
    }
    function refreshMips(group){
        for(const id in pool){
            const t=pool[id];
            if(group===undefined||group===t.mipmapLimitGroup)refreshMip(t);
        }
    }
    function publish(t,gpu,base){
        t.uploaded=gpu.data;t.uploadLevels=gpu.levels;
        t.updateCount=((t.updateCount||0)+1)>>>0;
        if(t.$volume)return;
        if(!pool[t.id]){
            const l=gpu.levels[0];t.width=l.width;t.height=l.height;
            pool[t.id]=t;t.revision=(t.revision||0)+1;
        }
        if(t.dimension===4){t.revision=(t.revision||0)+1;return}
        if(base)display(t,gpu);
    }
    function copyUploaded(src,dst,args,index){
        if(src.target||dst.target||src.gpuFaces||dst.gpuFaces)return false;
        const a=resident(src),b=src===dst?a:resident(dst);
        if(!a||!b)return false;
        const rest=[...args.slice(1,index),...args.slice(index+1)];
        const am=mip(src),bm=mip(dst);
        if(args.length===12){
            const [x,y,w,h,u,v]=region([...args.slice(3,7),args[10],args[11]],am,bm);
            rest.splice(2,4,x,y,w,h);rest.splice(8,2,u,v);
        }
        const convert=(source,target)=>{
            const from=gpuView(source,am);
            copyPixels(source===target?from:gpuView(target,bm),[from,...rest],true);
        };
        convert(a,b);
        const cpu=t=>t.$volume?t.readable:readable(t);
        if(cpu(src)&&cpu(dst)&&!(args.length===12&&fmt.compressed(src.format)))convert(src,dst);
        publish(dst,b,args.length<6||!args[index+2]);
        return true;
    }
    function writeUploaded(t,bytes,x=0,y=0,width){
        const gpu=resident(t);
        if(!gpu)fail('No writable storage for texture copy');
        const view=gpuView(gpu,mip(t)),base=view.levels[0];
        width??=base.width;
        if(!(width>0)||bytes.length%(width*4)||Math.min(x,y)<0||
            x+width>base.width||y+bytes.length/(width*4)>base.height)
            fail('Copy exceeds the resident texture level');
        for(let i=0;i<bytes.length;i+=width*4,y++)
            row(view,y*base.width+x,bytes.subarray(i,i+width*4));
        publish(t,gpu,true);
    }
    function apply(t,mips,discard){
        if(t.$type==='Cubemap')return S.cubes.apply(t,mips,discard);
        if(t.$terrain)S.terrain.paint.applied(t);
        if(mips)buildMips(t);
        const l=t.levels[0];
        if(!pool[t.id]){
            // Rebind materials that sampled the original compressed image.
            t.width=l.width;t.height=l.height;
            pool[t.id]=t;t.revision=(t.revision||0)+1;
        }
        if(S.compute||S.doc.readback||S.doc.targets||t.uploaded||!discard&&S.host?.level&&t.mipmapCount>1){
            t.uploaded=discard?t.data:t.data.slice();t.uploadLevels=t.levels;
        }
        display(t,t.uploaded&&t.format===4?{...t,data:t.uploaded}:t);
        if(discard){t.$frozenMip=mip(t);free(t)}
    }
    function call(name,t,args,generic,mode){
        if(name==='.ctor')return make(args,mode);
        if(name==='CopyPixels'){
            // Texture2D has no destination element parameter.
            const p=args.length===4?3:args.length===10?7:-1;
            return copyPixels(t,p<0?args:[...args.slice(0,p),0,...args.slice(p)]);
        }
        if(name==='get_format')return t.format??4;
        if(name==='get_isReadable')return +readable(t);
        if(name==='get_alphaIsTransparency')return +!!t.alphaIsTransparency;
        if(name==='set_alphaIsTransparency'){t.alphaIsTransparency=!!args[0];return}
        if(name==='Reinitialize'||name==='Resize')return resize(t,args,mode);
        if(name==='Compress')return S.images.shrink(t,args[0]);
        if(name==='GenerateAtlas')return S.textureAtlas.generate(...args);
        if(name==='PackTextures')return S.textureAtlas.pack(t,...args);
        if(name==='get_streamingMipmaps'||name==='get_ignoreMipmapLimit'||name==='get_vtOnly')return +!!t[name.slice(4)];
        if(name==='get_streamingMipmapsPriority')return t.streamingMipmapsPriority??0;
        if(name==='get_mipmapLimitGroup')return t.mipmapLimitGroup||'';
        if(name==='set_ignoreMipmapLimit'){
            if(!readable(t))fail('Texture is no longer CPU readable');
            t.ignoreMipmapLimit=!!args[0];
            refreshMip(t);
            if(t.$displayMip===undefined)S.adapter.mipChanges?.(undefined,t);
            return;
        }
        if(name==='get_activeMipmapLimit')return S.host?.mipLimit(t,true)??mip(t);
        if(name==='set_minimumMipmapLevel'||name==='set_requestedMipmapLevel'){t[name.slice(4)]=args[0];return}
        if(name==='get_minimumMipmapLevel'||name==='get_requestedMipmapLevel')return t[name.slice(4)]??-1;
        if(name==='ClearRequestedMipmapLevel'){t.requestedMipmapLevel=-1;return}
        if(name==='ClearMinimumMipmapLevel'){t.minimumMipmapLevel=-1;return}
        // Native Lens texture pages are fetched as a whole. The resident set
        // contains the exported base image and all retained CPU mip levels.
        if(name==='get_desiredMipmapLevel'||name==='get_calculatedMipmapLevel')
            return t.streamingMipmaps?Math.max(0,Math.min(t.mipmapCount-1,t.requestedMipmapLevel??0)):0;
        if(name==='get_loadingMipmapLevel'||name==='get_loadedMipmapLevel')return 0;
        if(name==='IsRequestedMipmapLevelLoaded')return +!t.$dead;
        prepare(t);
        const [a,b,c,d,e,f]=args;
        if(name==='ReadPixels'){
            S.targets.read(t,a,b,c);
            if(args[3]??true)buildMips(t);
            return;
        }
        if(name==='Apply')return apply(t,a===undefined||!!a,b);
        if(name==='GetRawTextureData')return generic?views.borrow(t,{offset:0,length:t.bytes},mode):Array.from(t.data);
        if(name==='LoadRawTextureData'&&mode==='pointer'){
            if(!a||b<=0)return;
            if(b<t.bytes)throw S.exception('Insufficient bytes to load texture data');
            t.data.set(S.pointers.bytes(a,t.bytes));return;
        }
        if(name==='LoadRawTextureData')return views.write(t,{offset:0,length:t.bytes},mode||'Byte',a,0);
        if(name==='GetPixelData')return views.borrow(t,level(t,a),mode);
        if(name==='SetPixelData')return views.write(t,level(t,b),mode,a,c??0);
        if(name==='SetPixel'||name==='GetPixel'||name==='GetPixelBilinear'){
            const l=level(t,name==='SetPixel'?d:c);
            if(name==='GetPixelBilinear')return bilinear(t,l,a*l.width,b*l.height);
            const i=index(t,l,a,b);
            if(name==='SetPixel')return fmt.write(t,l,i,c.r,c.g,c.b,c.a);
            return fmt.read(t,l,i);
        }
        if(name!=='GetPixels'&&name!=='SetPixels'&&name!=='GetPixels32'&&name!=='SetPixels32')fail('Unsupported Texture2D method '+name);
        const region=args.length>=4,set=name.startsWith('Set'),raw=name.endsWith('32');
        const l=level(t,region?(set?f:e):(set?b:a));
        const x=region?a:0,y=region?b:0,w=region?c:l.width,h=region?d:l.height;
        const pixels=set?(region?e:a):[];
        if(x<0||y<0||w<0||h<0||x+w>l.width||y+h>l.height||set&&(!pixels||pixels.length<w*h))
            fail('Invalid pixel rectangle or buffer length');
        for(let j=0;j<h;j++)for(let col=0;col<w;col++){
            const i=(y+j)*l.width+x+col;
            if(set){
                const p=pixels[j*w+col],k=raw?1/255:1;
                if(!p)fail('Missing pixel');
                fmt.write(t,l,i,p.r*k,p.g*k,p.b*k,p.a*k);
            }else{
                const p=fmt.read(t,l,i);
                pixels.push(raw?asBytes(t,p):p);
            }
        }
        return pixels;
    }
    function unload(t){
        if(t.dimension===4)S.cubes?.release(t);
        if(t.data||t.view)free(t);
        if(t.snapshot||t.uploaded)S.adapter.upload?.(t,null);
        t.snapshot=t.uploaded=t.uploadLevels=null;
    }
    return {pool,call,destroy,prepare,resident,publish,mip,gpuView,unpack,rgba,row,apply,readable,unload,region,refreshMips,copyStorage,copyPixels,copyUploaded,writeUploaded,
        make,free,install,outputs,slice,index,bilinear,buildMips,fmt,views,planes};
}
