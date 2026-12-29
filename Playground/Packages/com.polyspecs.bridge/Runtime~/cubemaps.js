// A cubemap has six independent faces at each mip. Keep their element
// indices in Unity order, including for readback and Graphics.CopyTexture.
function polyCubemaps(M,S){
    const {v,look,clamp}=M;
    const px=S.pixels;
    const fail=msg=>{throw S.exception(msg,'UnityException')};
    const argument=msg=>{throw S.exception(msg,'System.ArgumentException')};
    const owned=t=>t&&!t.$dead&&t.dimension===4;
    const directions=[v(1),v(-1),v(0,1),v(0,-1),v(0,0,1),v(0,0,-1)];
    const rotations=directions.map(z=>look(z,z.y?v(0,0,-z.y):v(0,1,0)));
    const changed=t=>{t.updateCount=((t.updateCount||0)+1)>>>0;t.revision=(t.revision||0)+1};
    function allocate(args,mode){
        const [w,f,count,extra]=args;
        // The final bool in a TextureFormat constructor controls allocation
        // of uninitialized storage. There is no "linear" argument here.
        const layout=mode==='graphics'||mode==='default'?
            extra==null?[w,w,f,count]:[w,w,f,extra,count]:[w,w,f,count,true];
        return px.make(layout,mode,true);
    }
    function image(t){
        if(!owned(t))fail('Expected a live cubemap');
        if(t.atlasEdge)fail('Display-only atlas has no raw texels. Rebuild with cubemap readback enabled.');
        if(!t.uploaded&&t.byteCount>0){
            const meta=px.planes(px.fmt.plan(t.width,t.height,t.format,t.mipmapCount,t.sRGB),6);
            t.uploaded=px.unpack(t,meta.bytes);
            t.uploadLevels=meta.levels;
            t.stride=meta.stride;
        }
        // A procedural cubemap may be bound before its first Apply.
        // Leave uncommitted CPU edits out of that initial GPU image.
        if(!t.uploaded&&t.data&&t.levels){
            t.uploaded=new Uint8Array(t.data.length);t.uploadLevels=t.levels;
        }
        if(!t.uploaded)return null;
        return {...t,data:t.uploaded,levels:t.uploadLevels,
            view:new DataView(t.uploaded.buffer,t.uploaded.byteOffset,t.uploaded.byteLength)};
    }
    function apply(t,mips,discard){
        if(mips)for(let i=0;i<6;i++)px.buildMips(t,i);
        t.uploaded=discard?t.data:t.data.slice();
        t.uploadLevels=t.levels;
        if(t.faces)release(t);
        changed(t);
        if(!px.pool[t.id])px.pool[t.id]=t;
        if(discard)px.free(t);
    }
    function read(t,f,m=0){
        if(!Number.isInteger(f)||f<0||f>=6)argument('Invalid CubemapFace '+f);
        if(!Number.isInteger(m)||m<0||m>=(t.mipmapCount||1))argument('Invalid cubemap mip level '+m);
        if(t.target||t.gpuFaces?.[f]){
            if(m>0)return S.transfers?S.transfers.rgba(t,m,f):mip(t,f,m);
            const item=face(t,f);
            const source=S.targets.data(item);
            if(!item.inverted)return source;
            const out=new Uint8Array(source.length),stride=item.width*4;
            for(let i=0;i<source.length;i+=stride)out.set(source.subarray(i,i+stride),source.length-i-stride);
            return out;
        }
        const gpu=image(t);
        if(!gpu)fail('Apply the cubemap before reading back pixels');
        const info=px.slice(gpu,m,f);
        if(t.format===4)return gpu.data.subarray(info.offset,info.offset+info.length);
        const bytes=new Uint8Array(info.width*info.height*4),fmt=px.fmt;
        for(let i=0,j=0;i<info.width*info.height;i++){
            const p=fmt.read(gpu,info,i);
            bytes[j++]=fmt.q8(p.r);bytes[j++]=fmt.q8(p.g);bytes[j++]=fmt.q8(p.b);bytes[j++]=fmt.q8(p.a);
        }
        return bytes;
    }
    function mip(t,f,n){
        const parent=read(t,f,n-1),w=Math.max(1,t.width>>(n-1)),a=Math.max(1,w>>1);
        const dst=new Uint8Array(a*a*4);
        for(let y=0,i=0;y<a;y++)for(let x=0;x<a;x++)
            for(let k=0,j=(2*y*w+2*x)*4;k<4;k++,j++)
                dst[i++]=(parent[j]+parent[j+4]+parent[j+w*4]+parent[j+w*4+4]+2)>>2;
        return dst;
    }
    // The editor can deliver an already filtered RGBM chain. Keep that
    // compact GPU representation separate from addressable Unity pixels.
    // Cubes with script-visible data take the raw path and normalize here
    // only when first bound as a reflection or after Apply.
    function atlas(t,coverage=false){
        if(!owned(t)||t.width!==t.height||!(t.width>0&&t.width<=1024))fail('Reflection requires a live square cubemap up to 1024 pixels per face');
        if(t.atlasEdge){
            if(coverage)fail('Rebuild with alpha data for built-in point light cookies');
            if(t.atlasEdge>256||t.atlasEdge<1||t.atlasEdge&(t.atlasEdge-1)||t.atlasMips<1||
                t.atlasMips>1+Math.log2(t.atlasEdge))fail('Invalid reflection layout');
            return px.unpack(t,t.atlasEdge*t.atlasEdge*32);
        }
        const gpu=image(t);
        if(!gpu)fail('Apply the cubemap before displaying it');
        const edge=Math.min(256,t.width),mips=coverage?1:mipLevels(t);
        const out=new Uint8Array(32*edge*edge);
        const channel=t.sRGB?x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4):x=>x;
        for(let l=0;l<mips;l++){
            const parent=edge>>(l&~1),cols=l&1?2:3,w=edge>>l;
            const left=4*(edge-parent)+(cols===2?3*parent:0),base=2*(edge-parent);
            for(let i=0;i<6;i++){
                const level=px.slice(gpu,l,i),n=level.width;
                const x0=left+(i%cols)*w,y0=base+Math.floor(i/cols)*w;
                for(let y=0;y<w;y++){
                    let j=((y0+y)*edge*4+x0)*4;
                    for(let x=0;x<w;x++){
                        let r=0,g=0,b=0,alpha=0,count=0;
                        const top=Math.floor((y+1)*n/w),right=Math.floor((x+1)*n/w);
                        for(let v=Math.floor(y*n/w);v<top;v++)for(let u=Math.floor(x*n/w);u<right;u++){
                            const c=px.fmt.read(gpu,level,v*n+u);
                            if(coverage)alpha+=c.a;
                            else{r+=channel(c.r);g+=channel(c.g);b+=channel(c.b)}
                            count++;
                        }
                        if(coverage){
                            out[j+3]=px.fmt.q8(alpha/count);j+=4;continue;
                        }
                        const m=Math.min(255,Math.max(1,Math.ceil(Math.max(r,g,b)*255/(32*count))));
                        const gain=255/(32*m*count);
                        out[j++]=px.fmt.q8(r*gain);out[j++]=px.fmt.q8(g*gain);
                        out[j++]=px.fmt.q8(b*gain);out[j++]=m;
                    }
                }
            }
        }
        return out;
    }
    function mipLevels(t){
        const w=Math.min(256,t.width);
        return t.atlasMips||((w&(w-1))?1:Math.min(1+Math.log2(w),t.mipmapCount||1));
    }
    function layout(t){
        const gpu=!!(t.target||t.gpuFaces);
        return {edge:t.atlasEdge||Math.min(256,t.width),mips:gpu?1:mipLevels(t),gpu};
    }
    function call(name,t,args,mode){
        const [a,b,c,d,e]=args;
        if(name==='.ctor')return allocate(args,mode);
        if(!owned(t))fail('Expected a live Cubemap');
        if(name==='get_format')return t.format;
        if(name==='get_isReadable')return +px.readable(t);
        if(name==='get_requestedMipmapLevel')return t.requestedMipmapLevel??-1;
        if(name==='set_requestedMipmapLevel'){t.requestedMipmapLevel=a;return}
        if(name==='ClearRequestedMipmapLevel'){t.requestedMipmapLevel=-1;return}
        if(name==='get_streamingMipmaps'||name==='get_streamingMipmapsPriority'||name==='get_desiredMipmapLevel'||
            name==='get_loadingMipmapLevel'||name==='get_loadedMipmapLevel')return 0;
        if(name==='IsRequestedMipmapLevelLoaded')return 1;
        px.prepare(t);
        const {fmt,views}=px;
        if(name==='Apply')return apply(t,a===undefined||!!a,b);
        if(name==='CopyPixels'){px.copyPixels(t,args);changed(t);return}
        if(name==='GetPixelData')return views.borrow(t,px.slice(t,a,b),mode);
        if(name==='SetPixelData'){
            views.write(t,px.slice(t,b,c),mode,a,d??0);changed(t);return;
        }
        if(name==='GetPixel'||name==='SetPixel'){
            const level=px.slice(t,(name==='SetPixel'?e:d)??0,a),i=px.index(t,level,b,c);
            if(name==='GetPixel')return fmt.read(t,level,i);
            fmt.write(t,level,i,d.r,d.g,d.b,d.a);changed(t);return;
        }
        if(name==='SetPixels'||name==='GetPixels'){
            const set=name==='SetPixels',level=px.slice(t,(set?c:b)??0,set?b:a);
            const count=level.width*level.height;
            if(set){
                if(!a||a.length<count)argument('Expected colors for an entire cubemap face');
                for(let i=0;i<count;i++){
                    const p=a[i];fmt.write(t,level,i,p.r,p.g,p.b,p.a);
                }
                changed(t);return;
            }
            return Array.from({length:count},(_,i)=>fmt.read(t,level,i));
        }
        if(name==='SmoothEdges')return smooth(t,a??1);
        fail('Unsupported Cubemap method '+name);
    }
    // Opposite edge texels are keyed by the same point on the surface
    // of a cube. Corners have three contributors, including on tiny mips.
    function smooth(t,width){
        if(px.fmt.compressed(t.format))fail('SmoothEdges needs an uncompressed cubemap');
        if(!Number.isInteger(width)||width<0)argument('Invalid smoothing region');
        const direction=(f,u,w,r)=>[[r,-w,-u],[-r,-w,u],[u,r,w],[u,-r,-w],[u,-w,r],[-u,-w,-r]][f];
        for(let m=0;m<t.mipmapCount;m++){
            const size=t.levels[m].width;
            for(let k=0;k<Math.min(width,Math.ceil(size/2));k++){
                const groups=new Map(),r=size-1-2*k;
                for(let f=0;f<6;f++){
                    const l=px.slice(t,m,f);
                    const sample=(x,y)=>{
                        const key=direction(f,x*2-r,y*2-r,r).join(',');
                        const a=groups.get(key)||[],i=(k+y)*size+x+k;
                        a.push([l,i,px.fmt.read(t,l,i)]);
                        groups.set(key,a);
                    };
                    for(let i=0;i<=r;i++){
                        sample(i,0);
                        if(r)sample(i,r);
                        if(i&&i<r){sample(0,i);sample(r,i)}
                    }
                }
                for(const group of groups.values()){
                    const average=key=>group.reduce((a,p)=>a+p[2][key],0)/group.length;
                    const avg=['r','g','b','a'].map(average);
                    for(const [l,i,p] of group)px.fmt.write(t,l,i,...[p.r,p.g,p.b,p.a].map((x,j)=>M.mix(avg[j],x,k/width)));
                }
            }
        }
        if(width)changed(t);
    }
    const queued=new Map();
    function face(t,f){
        if(!owned(t)||!Number.isInteger(f)||f<0||f>5)argument('Select a cubemap and a face in the range 0 to 5');
        const targets=S.targets;
        if(t.target)targets.create(t);
        const list=t.faces||(t.faces=[]);
        let item=list[f];
        if(!item){
            const descriptor=t.target?targets.describe(t):targets.descriptor([t.width,t.height,24,0],true);
            Object.assign(descriptor,{dimension:2,volumeDepth:1,msaaSamples:1,useMipMap:false,mipCount:1});
            item=list[f]=targets.make([descriptor],false,'');
            Object.defineProperty(item,'owner',{value:t,writable:true});item.face=f;
            // A cube target paid for its six slices when it was created.
            if(t.target){item.created=true;item.sizeInPixels=0}
            else targets.create(item);
        }
        return item;
    }
    function release(t){
        if(t.faces)for(const part of t.faces)if(part){
            queued.delete(part.id);
            S.targets.release(part,true);
            part.owner=null;
        }
        S.adapter.releaseCube?.(t);
        t.faces=t.gpuFaces=null;
    }
    function mark(item,inverted=false){
        const t=item.owner;
        item.inverted=inverted;
        (t.gpuFaces||(t.gpuFaces=[]))[item.face]=true;
        changed(t);
    }
    function capture(n,src,t,mask=63){
        if(!owned(t)||t.width!==t.height||t.width>1024||t.enableRandomWrite)return 0;
        if(t.target)S.targets.create(t);
        const p={...S.world(n).p};
        for(let i=0;i<6;i++)if(mask&(1<<i)){
            const out=face(t,i);
            const info={aspect:1,fov:90,ortho:false,fixedAspect:true,size:1,
                near:src.near,far:src.far,clear:src.clear.slice(),clearFlags:src.clearFlags,
                mask:src.mask,color:src.color,target:out.id,enabled:true,cube:true};
            queued.set(out.id,{n,info,featureCopy:true,face:out,pose:{p,q:rotations[i]}});
        }
        return 1;
    }
    function append(list,limit=8){
        for(const pass of list)limit-=1+(pass.overlays?.length||0);
        // Reserve room for the main camera and output passes. Splitting
        // full captures avoids black faces at the Simulator camera limit.
        limit=Math.min(3,limit);
        for(const [id,entry] of queued){
            if(limit<=0)break;
            queued.delete(id);
            if(entry.n.dead||entry.face.$dead)continue;
            mark(entry.face,true);
            list.push(entry);limit--;
        }
    }
    function write(t,f,data,channel=null,copy=false){
        const out=face(t,f);
        queued.delete(out.id);
        S.targets.uploaded(out,data,channel,copy);
    }
    function download(t,m){
        if(t.width>1024||t.width!==t.height)fail('Cube readback needs square faces up to 1024 per edge');
        const width=Math.max(1,t.width>>m),size=width*width*4;
        if(size*6>16777216)fail('Cubemap readback exceeds 16 MiB');
        const dst=new Uint8Array(size*6);
        for(let i=0;i<6;i++)dst.set(read(t,i,m),i*size);
        return dst;
    }
    function copy(src,dst,args,index){
        const n=args.length,from=n>=6?args[2]:0,to=n>=6?args[index+2]:0;
        if(to)fail('GPU cubemap copies can write only the base level');
        const count=n===2?6:1;
        if(n===2&&(!owned(src)||!owned(dst)))argument('Specify face indices for a copy across dimensions');
        const w=Math.max(1,src.width>>from),h=Math.max(1,src.height>>from);
        const [x,y,a,b,u,v]=n===12?[...args.slice(3,7),args[10],args[11]]:[0,0,w,h,0,0];
        if(Math.min(x,y,a,b,u,v)<0||x+a>w||y+b>h||u+a>dst.width||v+b>dst.height||
            n!==12&&(dst.width!==w||dst.height!==h))argument('Invalid cubemap copy rectangle');
        for(let f=0;f<count;f++){
            const i=n===2?f:args[1],j=n===2?f:args[index+1];
            if(!owned(src)&&(i!==0||from!==0)||!owned(dst)&&j!==0)argument('A 2D texture copy requires element zero');
            const input=owned(src)?read(src,i,from):S.targets.data(src);
            let bytes;
            if(n===12&&!(a===dst.width&&b===dst.height)){
                if(owned(dst))bytes=read(dst,j).slice();
                else bytes=S.targets.data(dst).slice();
            }else bytes=new Uint8Array(dst.width*dst.height*4);
            for(let row=0;row<b;row++){
                const start=((row+y)*w+x)*4;
                bytes.set(input.subarray(start,start+a*4),((row+v)*dst.width+u)*4);
            }
            if(owned(dst))write(dst,j,bytes);
            else if(dst.target)S.targets.uploaded(dst,bytes);
            else px.writeUploaded(dst,bytes);
        }
    }
    function blend(a,b,amount,dst){
        if(!owned(a)||!owned(b)||!owned(dst)||!dst.target||dst===a||dst===b||
            a.width!==b.width||a.width!==dst.width||!Number.isFinite(amount))return 0;
        const u=clamp(amount);
        for(let i=0;i<6;i++){
            const x=read(a,i),y=read(b,i);
            const out=new Uint8Array(x.length);
            for(let j=0;j<x.length;j++)out[j]=Math.round(x[j]+(y[j]-x[j])*u);
            write(dst,i,out);
        }
        return 1;
    }
    function waiting(t){return t?.faces?.find(item=>item&&queued.has(item.id))}
    return {waiting,pending:t=>!!waiting(t),call,apply,release,face,image,atlas,layout,owned,capture,mark,append,download,read,write,copy,blend};
}
