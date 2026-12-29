// Unity Texture3D / Texture2DArray storage. Layers and mip levels are
// preserved independently of any 2D color attachment used for display.
function polyComputeImages(M,S){
    const fmt=polyPixelFormat(M,S),views=polyStorageViews(S);
    const {color,clamp}=M,limit=16777216,objects=new Map();
    let used=0,next=0;
    const fail=(msg,kind='System.ArgumentException')=>{throw S.exception(msg,kind)};
    function make(type,args,mode,imported=null){
        const [width,height,depth,format,option,extra]=args,array=type==='Texture2DArray';
        if(![width,height,depth].every(Number.isInteger)||Math.min(width,height,depth)<1||
            Math.max(width,height)>4096||depth>256)fail('Invalid texture volume');
        const params=mode.split('/');
        let f=format,srgb=!extra,levels;
        if(params[3]==='TextureFormat'){
            levels=params[4]==='Boolean'?option?-1:1:option;
            if(params.includes('IntPtr'))fail('Native texture pointers are unavailable');
            if(params[5]!=='Boolean')srgb=true;
        }else{
            [f,srgb]=fmt.formatOf(params[3]==='DefaultFormat'?S.doc.defaultFormats?.[format]:format);
            if(option&~3077)fail('Unsupported volume creation flags');
            levels=(option&1)?extra??-1:1;
        }
        const full=1+Math.floor(Math.log2(Math.max(width,height,array?1:depth)));
        if(levels===-1)levels=full;
        if(!Number.isInteger(levels)||levels<1||levels>full)fail('Invalid number of texture mipmaps');
        const plan=fmt.plan(width,height,f,1,srgb);
        const packed=fmt.compressed(f);
        const info=[];
        let bytes=0;
        for(let m=0;m<levels;m++){
            const w=Math.max(1,width>>m),h=Math.max(1,height>>m),d=array?depth:Math.max(1,depth>>m);
            const length=(packed?Math.ceil(w/4)*Math.ceil(h/4):w*h)*d*plan.stride;
            info.push({width:w,height:h,depth:d,length,offset:bytes});
            bytes+=length;
        }
        if(bytes>limit-used)fail('Texture volumes exceed 16 MiB','System.OutOfMemoryException');
        const data=new Uint8Array(bytes);
        if(imported){
            const encoded=new Uint8Array(S.adapter.bytes(imported.data));
            if(imported.byteCount!==bytes)fail('Exported byte count does not match mip dimensions');
            const raw=encoded.length===bytes?encoded:polyInflate(encoded,bytes);
            if(raw.length!==data.length)fail('Texture asset byte layout changed');
            data.set(raw);
        }
        const id=imported?.id||':volume:'+(++next);
        const t={...plan,$type:type,id,$volume:true,name:imported?.name||'',dimension:array?5:3,
            width,height,depth,mipmapCount:levels,levels:info,bytes,data,view:new DataView(data.buffer),
            wrap:imported?.wrap??0,filter:imported?.filter??1,readable:imported?.readable??true};
        if(array&&!imported){
            const descriptor=args[7];
            t.ignoreMipmapLimit=!descriptor?.useMipmapLimit;
            t.mipmapLimitGroup=descriptor?.groupName||'';
        }
        if(imported){
            for(const field of ['wrapU','wrapV','wrapW','anisoLevel','mipMapBias','ignoreMipmapLimit','mipmapLimitGroup','activeMipmapLimit'])
                if(imported[field]!=null)t[field]=imported[field];
            // Before Apply, the GPU sees the original asset.
            t.uploaded=t.readable?t.data.slice():t.data;
        }
        used+=bytes;
        objects.set(id,t);
        return t;
    }
    function asset(id){
        if(objects.has(id))return objects.get(id);
        const item=S.doc.compute.volumes?.[id];
        if(!item)fail('Missing texture volume');
        return make(item.type,[item.width,item.height,item.depth,item.format,item.mips,!item.sRGB],
            'Int32/Int32/Int32/TextureFormat/Int32/Boolean',{...item,id});
    }
    function release(t){
        if(t.$dead)return;
        views.release(t);
        objects.delete(t.id);
        t.$dead=true;used-=t.bytes;t.view=t.data=null;
    }
    function mip(t,level=0,slice){
        const l=t.levels[level];
        if(!l)fail('Invalid texture mipmap');
        if(slice===undefined)return l;
        if(!Number.isInteger(slice)||slice<0||slice>=l.depth)fail('Invalid array layer');
        const length=l.length/l.depth;
        return {...l,offset:l.offset+slice*length,depth:1,length};
    }
    function index(t,l,x,y,z){
        const at=(k,n,wrap)=>(wrap??t.wrap)===0?(k%n+n)%n:clamp(k,0,n-1);
        return (at(z,l.depth,t.wrapW)*l.height+at(y,l.height,t.wrapV))*l.width+at(x,l.width,t.wrapU);
    }
    function blend(t,l,u,v,w){
        const p=[u*l.width-.5,v*l.height-.5,w*l.depth-.5],base=p.map(Math.floor);
        const [x,y,z]=p.map((q,i)=>q-base[i]),out=color(0,0,0,0);
        for(let i=0;i<8;i++){
            const weight=((i&1)?x:1-x)*((i&2)?y:1-y)*((i&4)?z:1-z);
            const k=index(t,l,base[0]+(i&1),base[1]+(i>>1&1),base[2]+(i>>2));
            const c=fmt.read(t,l,k);
            out.r+=weight*c.r;out.g+=weight*c.g;out.b+=weight*c.b;out.a+=weight*c.a;
        }
        return out;
    }
    function build(t){
        for(let i=1;i<t.levels.length;i++){
            const l=t.levels[i],parent=t.levels[i-1];
            for(let z=0;z<l.depth;z++)for(let y=0;y<l.height;y++)for(let x=0;x<l.width;x++){
                const c=blend(t,parent,(x+.5)/l.width,(y+.5)/l.height,(z+.5)/l.depth);
                fmt.write(t,l,index(t,l,x,y,z),c.r,c.g,c.b,c.a);
            }
        }
    }
    function call(type,name,t,args,mode){
        if(name==='.ctor')return make(type,args,mode);
        if(name==='get_allSlices')return -1;
        if(!t||t.$dead)fail('Texture volume is unavailable');
        if(name==='get_depth')return t.depth;
        if(name==='get_format')return t.format;
        if(name==='get_isReadable')return +t.readable;
        if(name==='get_mipmapLimitGroup')return t.mipmapLimitGroup||'';
        if(name==='get_ignoreMipmapLimit')return +!!t.ignoreMipmapLimit;
        if(name==='get_activeMipmapLimit')return S.host?.mipLimit(t,true)??(t.ignoreMipmapLimit?0:t.activeMipmapLimit??0);
        if(name==='set_ignoreMipmapLimit'){
            if(!t.readable)fail('Texture is no longer CPU readable','UnityException');
            t.ignoreMipmapLimit=!!args[0];return;
        }
        if(name==='CopyPixels')return S.pixels.copyPixels(t,args);
        if(!t.readable)fail('Texture is no longer CPU readable','UnityException');
        const [a,b,c,d,e]=args,array=type==='Texture2DArray';
        if(name==='Apply'){
            if((a===undefined||a)&&t.levels.length>1){
                if(fmt.compressed(t.format))fail('Supply compressed mip data explicitly');
                build(t);
            }
            if(b){t.$frozenMip=S.host?.mipLimit(t)??0;t.readable=false;views.release(t)}
            t.uploaded=b?t.data:t.data.slice();t.updateCount=(t.updateCount||0)+1;return;
        }
        if(name==='SetPixelData')return views.write(t,mip(t,b,array?c:undefined),mode,a,(array?d:c)??0);
        if(name==='GetPixelData')return views.borrow(t,mip(t,a,array?b:undefined),mode);
        if(name==='GetPixelBilinear'){
            const l=mip(t,d);
            return blend(t,l,a+.5/l.width,b+.5/l.height,c+.5/l.depth);
        }
        if(name==='GetPixel'||name==='SetPixel'){
            const l=mip(t,name==='GetPixel'?d:e),k=index(t,l,a,b,c);
            if(name==='GetPixel')return fmt.read(t,l,k);
            return fmt.write(t,l,k,d.r,d.g,d.b,d.a);
        }
        const set=name.startsWith('Set'),raw=name.endsWith('32');
        if(!['SetPixels','GetPixels','SetPixels32','GetPixels32'].includes(name))fail('Unsupported volume operation '+name);
        const l=array?mip(t,set?c:b,set?b:a):mip(t,set?b:a);
        const n=l.width*l.height*l.depth;
        if(n>1048576||set&&(!a||a.length<n))fail('Invalid texture pixel count');
        const result=set?a:new Array(n);
        for(let i=0;i<n;i++){
            if(set){
                const p=result[i],s=raw?1/255:1;
                fmt.write(t,l,i,p.r*s,p.g*s,p.b*s,p.a*s);
            }else{
                const p=fmt.read(t,l,i);
                result[i]=raw?color(fmt.q8(p.r),fmt.q8(p.g),fmt.q8(p.b),fmt.q8(p.a)):p;
            }
        }
        return result;
    }
    // Native image IDs are shared with compute.hpp. A typed Vulkan storage
    // image must have exactly the format declared by the SPIR-V instruction.
    // Convert on upload/commit when an HLSL float4 writes to an RGBA8 surface.
    const graphics={4:14,8:1,57:14,59:1,52:2,48:3,49:4,50:5,46:6,45:7,5:8,6:9,41:10,44:11,37:12,40:13,21:15,22:16,24:17};
    const spirv={1:2,2:3,3:4,4:1,6:5,7:6,9:7,13:9,15:8,10:17,12:16,14:15,21:11,24:10,30:13,33:12};
    const texture=[0,4,20,17,18,19,16,15,63,62,0,0,0,0,4,9,72,74];
    const strides=[0,4,16,8,4,8,4,2,1,2,4,16,4,16,4,2,4,8];
    function supports(g){return !!graphics[g]&&graphics[g]!==14}
    function resource(bytes,id){
        return {data:bytes,stride:strides[id],format:texture[id],view:new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
    }
    function convert(bytes,from,to,curve=null){
        if(from===to)return bytes;
        if(!texture[from]||!texture[to])fail('Integer compute images require matching formats');
        const n=bytes.length/strides[from],size=n*strides[to];
        if(size>limit)fail('Image staging exceeds 16 MiB');
        const a=resource(bytes,from),b=resource(new Uint8Array(size),to);
        const l={offset:0};
        for(let i=0;i<n;i++){
            const c=fmt.read(a,l,i);
            if(curve)fmt.write(b,l,i,curve(c.r),curve(c.g),curve(c.b),c.a);
            else fmt.write(b,l,i,c.r,c.g,c.b,c.a);
        }
        return b.data;
    }
    // A sampled sRGB resource is decoded by the GPU. Storage images are
    // linear. Convert at that boundary and retain the original encoded bytes
    // for CopyTexture, ReadPixels and later sampling through another pass.
    function linearStore(bytes,from,to){
        if(from===to||from!==14&&to!==14)return convert(bytes,from,to);
        const f=from===14?M.gammaToLinear:M.linearToGamma;
        return convert(bytes,from,to,f);
    }
    function retain(target,raw,id){
        const preview=convert(raw,id,1);
        const channel=id===15?new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2):null;
        S.targets.uploaded(target,preview,channel);
        target.computePixels=raw;target.computeId=id;
    }
    function sampleColor(t){
        const {width,height,mip}=S.targets.extent(t);
        const id=t.computePixels?t.computeId:graphics[t.graphicsFormat];
        let src;
        if(t.channel&&!t.computePixels){
            const ch=t.channel;
            src=resource(new Uint8Array(ch.buffer,ch.byteOffset,ch.byteLength),ch.BYTES_PER_ELEMENT===2?15:8);
        }else if(t.computePixels&&texture[id])src=resource(t.computePixels,id);
        else if(!t.target&&t.uploaded&&t.uploadLevels?.[mip]){
            const l=t.uploadLevels[mip],data=t.uploaded.subarray(l.offset,l.offset+l.length);
            src={...t,data,view:new DataView(data.buffer,data.byteOffset,data.byteLength)};
            if(l.width!==width||l.height!==height)src=null;
        }
        if(!src)src=resource(S.targets.data(t),1);
        const level={width,height,offset:0},gamma=t.sRGB&&S.doc.targets?.linear;
        function at(x,y){
            const c=fmt.read(src,level,y*width+x);
            return gamma?M.color(M.gammaToLinear(c.r),M.gammaToLinear(c.g),M.gammaToLinear(c.b),c.a):c;
        }
        const address=(x,n,mode)=>{
            if(mode===0)return (x%n+n)%n;
            if(mode===2){
                const j=(x%(n*2)+2*n)%(2*n);
                return j<n?j:n*2-1-j;
            }
            return clamp(mode===3&&x<0?-x-1:x,0,n-1);
        };
        const u=x=>address(x,width,t.wrapU??t.wrap),v=y=>address(y,height,t.wrapV??t.wrap);
        return (x,y,w,h)=>{
            if(w===width&&h===height)return at(x,y);
            const fx=(x+.5)*width/w,fy=(y+.5)*height/h;
            if(t.filter===0)return at(u(Math.floor(fx)),v(Math.floor(fy)));
            const a=Math.floor(fx-.5),b=Math.floor(fy-.5),p=fx-.5-a,q=fy-.5-b;
            const left=u(a),right=u(a+1),bottom=v(b),top=v(b+1);
            const sw=at(left,bottom),se=at(right,bottom),nw=at(left,top),ne=at(right,top);
            const blend=key=>M.mix(M.mix(sw[key],se[key],p),M.mix(nw[key],ne[key],p),q);
            return color(blend('r'),blend('g'),blend('b'),blend('a'));
        };
    }
    function initialize(t,c,textureSource){
        const id=graphics[t.graphicsFormat];
        if(!texture[id])fail('Custom textures require a supported color format');
        const width=t.width,height=t.height,size=width*height*strides[id];
        if(size>limit)fail('Custom texture storage exceeds 16 MiB');
        S.targets.create(t);
        const read=textureSource&&sampleColor(textureSource);
        const dst=resource(new Uint8Array(size),id),level={offset:0};
        const gamma=id===14&&S.doc.targets?.linear;
        function put(i,r,g,b,a){
            if(gamma){r=M.linearToGamma(r);g=M.linearToGamma(g);b=M.linearToGamma(b)}
            fmt.write(dst,level,i,r,g,b,a);
        }
        if(!read){
            put(0,c.r,c.g,c.b,c.a);
            // Duplicate the stored texel, including half and float channels.
            for(let n=dst.stride;n<size;n*=2)dst.data.copyWithin(n,0,Math.min(n,size-n));
        }else{
            for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++){
                const f=read(x,y,width,height);
                put(i++,c.r*f.r,c.g*f.g,c.b*f.b,c.a*f.a);
            }
        }
        retain(t,dst.data,id);
    }
    function bind(slot,t,level=0,custom=false){
        if(!t||t.$dead)fail('Missing texture for '+slot.name);
        const volume=t.$volume||t.target;
        const source=volume?t:null,write=slot.kind==='w';
        const dimension=source?.dimension??2,dim=dimension===5?4:dimension;
        if(slot.dim!==dim)fail('Compute texture dimension mismatch for '+slot.name);
        const pass=custom&&custom.$type==='CustomRenderTexture'&&(custom===t||custom.doubleBuffered&&custom.back===t);
        if(write&&(!t.target||!t.enableRandomWrite&&!pass))fail('Writable kernel images require enableRandomWrite');
        const count=t.mipmapCount??1;
        if(!Number.isInteger(level)||level<0)fail('Invalid compute texture mip');
        level+=S.host?.mipLimit(t)||0;
        if(level>=count)fail('Invalid compute texture mip');
        const w=Math.max(1,(t.sourceWidth??t.width)>>level),h=Math.max(1,(t.sourceHeight??t.height)>>level);
        const d=t.target?t.volumeDepth??1:t.$volume?t.levels[level].depth:1;
        let id=graphics[t.graphicsFormat],bytes;
        if(t.target){
            if(!id)fail('Unsupported compute target format '+t.graphicsFormat);
            S.targets.create(t);
            if(t.computePixels)bytes=t.computePixels;
            else if(t.channel&&id===15)bytes=new Uint8Array(t.channel.buffer,t.channel.byteOffset,t.channel.byteLength);
            else if(t.cpu)bytes=convert(t.cpu,1,id);
            else if(!write&&dim===2)bytes=convert(S.targets.data(t),1,id);
            else{
                if(w*h*d*strides[id]>limit)fail('Compute texture exceeds 16 MiB');
                bytes=new Uint8Array(w*h*d*strides[id]);
            }
        }else if(t.$volume){
            const l=mip(t,level);
            bytes=(t.uploaded||t.data).subarray(l.offset,l.offset+l.length);
            if(!id||t.format===14){
                const size=4*w*h*d;
                if(size>limit)fail('Decoded volume exceeds the 16 MiB working set');
                const src={...t,data:bytes,view:new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
                const decoded=new Uint8Array(size),span={...l,offset:0};
                for(let i=0,j=0;i<w*h*d;i++){
                    const p=fmt.read(src,span,i);
                    decoded[j++]=fmt.q8(p.r);decoded[j++]=fmt.q8(p.g);decoded[j++]=fmt.q8(p.b);decoded[j++]=fmt.q8(p.a);
                }
                bytes=decoded;
                id=t.sRGB?14:1;
            }
        }else if(t.uploaded&&id&&t.format!==14){
            const l=t.uploadLevels[level];bytes=t.uploaded.subarray(l.offset,l.offset+l.length);
        }else{
            if(level)fail('Upload this texture mip before dispatch');
            bytes=S.targets.data(t);id=t.sRGB&&S.doc.targets?.linear?14:1;
        }
        if(t.sRGB&&id===14&&!S.doc.targets?.linear)id=1;
        if(bytes.length!==w*h*d*strides[id])fail('Texture dimensions changed before dispatch');
        const expected=slot.format?spirv[slot.format]:(write&&id===14?1:id);
        if(!expected)fail('Unsupported SPIR-V image format '+slot.format);
        if((slot.scalar==='u')!==(expected===12||expected===13)||(slot.scalar==='i')!==(expected===10||expected===11))
            fail('Compute image scalar type mismatch');
        const data=linearStore(bytes,id,expected);
        return {fields:[expected,w,h,d,dim===3?1:dim===4?2:0],data,commit:write?()=>{
            const raw=linearStore(data,expected,id);
            if(dim===2&&texture[id])retain(t,raw,id);
            else{t.computePixels=raw;t.computeId=id}
        }:null};
    }
    function readTarget(src,t,sx,sy,x,y,w,h){
        if(!src.computePixels||!texture[src.computeId])return false;
        const obj=resource(src.computePixels,src.computeId),l={offset:0,width:src.width,height:src.height};
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
            const c=fmt.read(obj,l,(sy+j)*src.width+sx+i);
            fmt.write(t,t.levels[0],(y+j)*t.levels[0].width+x+i,c.r,c.g,c.b,c.a);
        }
        return true;
    }
    function sampler(name,bound){
        const link=name.replace(/^sampler/i,''),lower=name.toLowerCase();
        const tex=bound.get(link)?.texture||bound.get('_'+link)?.texture;
        if(tex)return (tex.wrapU??tex.wrap??0)|((tex.wrapV??tex.wrap??0)<<2)|((tex.wrapW??tex.wrap??0)<<4)|
            (tex.filter===0?0:64);
        const wrap=lower.includes('clamp')?1:lower.includes('mirroronce')?3:lower.includes('mirror')?2:0;
        return wrap*21|(lower.includes('point')?0:64);
    }
    function sample3D(t,u,v,w){return blend(t,t.levels[0],u,v,w)}
    return {call,bind,sampler,initialize,readTarget,release,asset,supports,sample3D,
        layout:id=>({format:texture[id],stride:strides[id]})};
}
