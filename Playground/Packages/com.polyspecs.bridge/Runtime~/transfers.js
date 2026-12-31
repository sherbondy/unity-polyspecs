// Graphics copies address the uploaded image, independently of any
// outstanding edits to GetPixelData. A camera surface owns its base
// level. Smaller levels are allocated on demand and released with it.
function polyTransfers(M,S){
    const px=S.pixels,fmt=px.fmt,rt=S.targets;
    const chains=new WeakMap();
    const fail=msg=>{throw S.exception(msg,'UnityException')};
    const invalid=msg=>{throw S.exception(msg,'System.ArgumentException')};
    const slots=t=>t.dimension===4?6:t.$volume?t.depth:1;
    const levels=t=>(t.mipmapCount||1)-(t.target?0:px.mip(t));
    const valid=(t,at)=>Number.isInteger(at)&&at>=0&&at<slots(t);
    const part=(t,f)=>t.dimension===4?S.cubes.face(t,f):t;
    const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
    function imported(t){
        const {levels,stride,blockWidth,blockHeight}=t.gpuLayout;
        const [format,sRGB]=fmt.formatOf(t.graphicsFormat);
        const block=fmt.compressed(format)?4:1;
        if(blockWidth!==block||blockHeight!==block||stride!==fmt.plan(1,1,format,1).stride)
            fail('The native GPU layout cannot be converted');
        const data=t.uploaded||px.unpack(t,t.byteCount);
        const {width,height}=levels[0];
        return {...t,data,view:view(data),levels,width,height,stride,format,sRGB,mipmapCount:levels.length,
            encoded:null,whiteAlpha:false};
    }
    function plane(width,height,format,srgb,data=null){
        const meta=fmt.plan(width,height,format,1,srgb);
        if(meta.bytes>16777216)fail('Color transfer exceeds 16 MiB');
        if(data&&data.length!==meta.bytes)fail('Invalid GPU surface size');
        if(!data)data=new Uint8Array(meta.bytes);
        return {...meta,data,view:view(data),width,height};
    }
    function image(t){
        const gpu=px.resident(t);
        if(gpu)return px.gpuView(gpu,px.mip(t));
        if(t.gpuFaces&&t.dimension===4)return null;
        const size=rt.extent(t);
        return plane(size.width,size.height,4,!!t.sRGB,rt.data(t));
    }
    // Half and float color targets retain the shader-visible bytes.
    // The RGBA8 copy sent to the display is never used as their mip zero.
    const {graphics,texture}=fmt.storage;
    const wide=t=>{
        const id=graphics[t.graphicsFormat];
        return id>=2&&id<=7?id:0;
    };
    const storage=t=>texture[wide(t)]||(t.graphicsFormat===21?9:t.graphicsFormat===5?63:4);
    function base(t,f,empty=false){
        const item=part(t,f),w=item.width,h=item.height;
        if(w>1024||h>1024||item.volumeDepth>1)fail('A transfer requires a color surface up to 1024 per edge');
        const format=storage(item);
        if(empty)return plane(w,h,format,format===4&&item.sRGB);
        if(item.computePixels){
            const stored=texture[item.computeId];
            if(!stored)fail('Cannot filter integer compute output');
            return plane(w,h,stored,item.sRGB,item.computePixels);
        }
        let data;
        if(format===4)data=rt.data(item);
        else if(wide(item)){
            // Hardware snapshots can be limited to display precision.
            // Expand their channels only when no native upload exists.
            const raw=rt.data(item);
            const dst=plane(w,h,format,false);
            for(let i=0;i<raw.length;i+=4)
                fmt.write(dst,dst.levels[0],i>>2,raw[i]/255,raw[i+1]/255,raw[i+2]/255,raw[i+3]/255);
            data=dst.data;
        }
        else if(item.channel)data=new Uint8Array(item.channel.buffer,item.channel.byteOffset,item.channel.byteLength);
        else{
            const bytes=rt.data(item);
            const channel=format===9?new Uint16Array(w*h):new Uint8Array(w*h);
            for(let i=0;i<channel.length;i++)channel[i]=bytes[i*4]*(format===9?257:1);
            data=new Uint8Array(channel.buffer);
        }
        if(item.inverted){
            const flipped=new Uint8Array(data.length),step=data.length/h;
            for(let i=0;i<data.length;i+=step)flipped.set(data.subarray(i,i+step),data.length-i-step);
            data=flipped;
        }
        return plane(w,h,format,format===4&&item.sRGB,data);
    }
    function invalidate(item,force=false){
        if(!force&&!((item.owner||item).autoGenerateMips??true))return;
        chains.delete(item);
        if(force&&item.faces)for(const face of item.faces)if(face)chains.delete(face);
    }
    function list(item){
        let chain=chains.get(item);
        if(!chain)chains.set(item,chain=[]);
        return chain;
    }
    function surface(t,m,f,write=false,full=false){
        if(!valid(t,f)||!Number.isInteger(m)||m<0||m>=levels(t))invalid('Invalid target element or mip');
        const item=part(t,f);
        if(m===0){
            const empty=write&&(full||!item.created||item.fresh&&!item.cpu&&!item.computePixels);
            const value=base(t,f,empty);
            if(write&&!empty){
                value.data=value.data.slice();value.view=view(value.data);
            }
            return value;
        }
        const chain=list(item);
        if(write&&full||!chain[m]&&!(t.autoGenerateMips??true)){
            const format=storage(item);
            const value=plane(Math.max(1,t.width>>m),Math.max(1,t.height>>m),format,format===4&&item.sRGB);
            if(!write)chain[m]=value;
            return value;
        }
        if(!chain[m]){
            const from=surface(t,m-1,f);
            chain[m]=down(from);
        }
        if(!write)return chain[m];
        const src=chain[m];
        return plane(src.width,src.height,src.format,src.sRGB,src.data.slice());
    }
    function publish(t,gpu,base){
        if(t.gpuLayout)t.$uploadFormat=gpu.format;
        px.publish(t,gpu,base);
    }
    function store(t,f,m,img,copy){
        if(t.target)rt.create(t);
        if(m){list(part(t,f))[m]=img;return}
        let channel=null;
        if(img.format===9)channel=new Uint16Array(img.data.buffer,img.data.byteOffset,img.data.byteLength/2);
        else if(img.format===63)channel=img.data;
        const bytes=px.rgba(img);
        if(t.dimension===4)S.cubes.write(t,f,bytes,channel,copy);
        else rt.uploaded(t,bytes,channel,copy);
        const item=part(t,f),id=wide(item);
        if(id&&texture[id]===img.format){
            item.computePixels=img.data;
            item.computeId=id;
        }
    }
    function rgba(t,m,f){return px.rgba(surface(t,m,f))}
    function download(t,m){
        const first=surface(t,m,0),depth=slots(t),n=first.data.length;
        if(n*depth>16777216)fail('Readback exceeds 16 MiB');
        const data=depth===1?first.data:new Uint8Array(n*depth);
        if(depth>1)for(let f=0;f<depth;f++){
            const item=f?surface(t,m,f):first;
            if(item.format!==first.format)fail('Inconsistent mip formats across faces');
            data.set(item.data,n*f);
        }
        return {width:first.width,height:first.height,depth,format:first.format,data};
    }
    // Sample at texel centres. Perform linear filtering in the same
    // colour space as a blit, including an independently encoded output.
    function sampler(src,l,point=false,raw=false,wrap=null,grid=false){
        const {width:w,height:h}=l,data=src.data;
        const linear=!raw&&S.doc.targets?.linear&&src.sRGB;
        const rgb=linear?M.gammaToLinear:x=>x;
        const out={r:0,g:0,b:0,a:0};
        function add(i,k){
            if(!k)return;
            if(src.format===4){
                const p=l.offset+4*i;
                out.r+=rgb(data[p]/255)*k;out.g+=rgb(data[p+1]/255)*k;
                out.b+=rgb(data[p+2]/255)*k;out.a+=data[p+3]/255*k;
            }else{
                const p=fmt.read(src,l,i);
                out.r+=rgb(p.r)*k;out.g+=rgb(p.g)*k;out.b+=rgb(p.b)*k;out.a+=p.a*k;
            }
        }
        if(wrap){
            const x=i=>fmt.address(i,w,wrap.wrapU??wrap.wrap);
            const y=j=>fmt.address(j,h,wrap.wrapV??wrap.wrap)*w;
            return (u,v)=>{
                out.r=out.g=out.b=out.a=0;
                if(point)add(y(Math.floor(v*h))+x(Math.floor(u*w)),1);
                else{
                    u=u*w-.5;v=v*h-.5;
                    const i=Math.floor(u),j=Math.floor(v),dx=u-i,dy=v-j;
                    const l=x(i),r=x(i+1),b=y(j),t=y(j+1);
                    add(b+l,(1-dx)*(1-dy));add(b+r,dx*(1-dy));
                    add(t+l,(1-dx)*dy);add(t+r,dx*dy);
                }
                return out;
            };
        }
        return (u,v)=>{
            out.r=out.g=out.b=out.a=0;
            const x=Math.min(w-1,Math.max(0,u*w-.5)),y=Math.min(h-1,Math.max(0,v*h-.5));
            if(point)add(Math.floor(y+.5)*w+Math.floor(x+.5),1);
            else{
                const i=Math.floor(x),j=Math.floor(y),p=i+w*j;
                // Hardware linear filtering uses eight fractional bits.
                const dx=grid?Math.round((x-i)*256)/256:x-i;
                const dy=grid?Math.round((y-j)*256)/256:y-j;
                add(p,(1-dx)*(1-dy));add(p+1,dx*(1-dy));
                add(p+w,(1-dx)*dy);add(p+w+1,dx*dy);
            }
            return out;
        };
    }
    function writer(dst,l,raw=false,rendered=false){
        const rgb=!raw&&S.doc.targets?.linear&&dst.sRGB?M.linearToGamma:x=>x;
        if(rendered&&dst.format===4){
            // The shader result is already float32. An extra rounding of
            // result*255 would shift values just below the half-byte boundary.
            const pack=x=>Math.round(Math.max(0,Math.min(1,x))*255);
            return (i,c)=>{
                const p=l.offset+4*i,b=dst.data;
                b[p]=pack(rgb(c.r));b[p+1]=pack(rgb(c.g));b[p+2]=pack(rgb(c.b));b[p+3]=pack(c.a);
            };
        }
        return (i,c)=>fmt.write(dst,l,i,rgb(c.r),rgb(c.g),rgb(c.b),c.a,rendered);
    }
    function stretch(src,a,dst,b,point=false){
        const pixel=sampler(src,a,point),put=writer(dst,b);
        for(let y=0,k=0;y<b.height;y++){
            const v=(y+.5)/b.height;
            for(let x=0;x<b.width;x++)put(k++,pixel((x+.5)/b.width,v));
        }
    }
    // Use the ordinary byte path when both ends are display textures.
    // The full-size UVs are independent of any destination scissor.
    function blit(src,dst,scale,offset,crop){
        if(!dst.target||src.dimension===4||src.$volume)return false;
        const sourceWide=src.target?wide(src):src.format>=15&&src.format<=20;
        if(!wide(dst)&&!sourceWide)return false;
        const from=src.target?base(src,0):image(src);
        if(!from)return false;
        const out=surface(dst,0,0,true,!crop),{width:w,height:h}=out;
        const pixel=sampler(from,from.levels[0],src.filter===0,false,src);
        const put=writer(out,out.levels[0]);
        const {x,y,right,top}=crop||{x:0,y:0,right:w,top:h};
        for(let j=y;j<top;j++)for(let i=x;i<right;i++){
            const u=(i+.5)/w*scale.x+offset.x,v=(j+.5)/h*scale.y+offset.y;
            put(j*w+i,pixel(u,v));
        }
        store(dst,0,0,out,false);
        return true;
    }
    // A material pass must see the same uploaded mip and target format as
    // Graphics.Blit and readback. The committed display copy is quantized
    // separately. An interrupted pass leaves the destination unchanged.
    function filter(src,dst,mip,point,full){
        if(!Number.isInteger(mip)||mip<0)invalid('Expected a non-negative integer mip level');
        const imageIn=src.target?surface(src,mip,0):image(src);
        const level=imageIn?.levels[src.target?0:mip];
        if(!level)invalid('The input has no such mip level');
        const out=surface(dst,0,0,true,full);
        const get=sampler(imageIn,level,point,false,null,true);
        const put=writer(out,out.levels[0],false,true);
        const color={r:0,g:0,b:0,a:0};
        return {
            width:level.width,height:level.height,
            read:(x,y,p)=>{
                const c=get(x,y);
                p[0]=Math.fround(c.r);p[1]=Math.fround(c.g);
                p[2]=Math.fround(c.b);p[3]=Math.fround(c.a);
            },
            write:(i,p)=>{
                color.r=Math.fround(p[0]);color.g=Math.fround(p[1]);
                color.b=Math.fround(p[2]);color.a=Math.fround(p[3]);
                put(i,color);
            },
            commit:()=>store(dst,0,0,out,false)
        };
    }
    function clear(dst,ink,area){
        if(!wide(dst))return false;
        const out=surface(dst,0,0,true,!area),{width:w,height:h}=out;
        const {x,y,right,top}=area||{x:0,y:0,right:w,top:h};
        for(let j=y;j<top;j++)for(let i=x;i<right;i++)
            fmt.write(out,out.levels[0],j*w+i,ink[0],ink[1],ink[2],ink[3]);
        dst.background=area?null:ink;
        store(dst,0,0,out,false);
        return true;
    }
    function down(src){
        const w=Math.max(1,src.width>>1),h=Math.max(1,src.height>>1);
        const dst=plane(w,h,src.format,src.sRGB);
        if(src.format===4&&!(S.doc.targets?.linear&&src.sRGB)&&
            (src.width===1||src.width===w*2)&&(src.height===1||src.height===h*2)){
            const a=src.data,b=dst.data,row=src.width*4,dx=src.width===1?0:4,dy=src.height===1?0:row;
            for(let y=0,i=0;y<h;y++)for(let j=y*2*row,x=0;x<w;x++,j+=8)
                for(let k=j;k<j+4;k++)b[i++]=(a[k]+a[k+dx]+a[k+dy]+a[k+dx+dy]+2)>>2;
        }else stretch(src,src.levels[0],dst,dst.levels[0]);
        return dst;
    }
    function generate(t){
        if(!t?.target||t.$dead)invalid('Expected a live render texture');
        if(!t.useMipMap)fail('Enable useMipMap before generating the render texture mip chain');
        rt.create(t);
        if(levels(t)<2)return;
        for(let f=0;f<slots(t);f++){
            const item=part(t,f);
            if(!item.created||t.dimension===4&&!t.gpuFaces?.[f])continue;
            const chain=list(item);
            let image=base(t,f);
            for(let m=1;m<levels(t);m++)chain[m]=image=down(image);
        }
    }
    function convert(args,resolve=x=>x){
        const all=args.length===2,src=resolve(args[0]),dst=resolve(args[all?1:2]);
        if(!src||!dst||src.$dead||dst.$dead||src===dst||src.target||dst.target||src.$volume||
            dst.dimension===3||src.dimension===4&&(dst.dimension??2)===2||
            !all&&(!valid(src,args[1])||!valid(dst,args[3]))||all&&slots(src)>slots(dst))return 0;
        const gpu=px.resident(dst);
        if(!gpu||fmt.compressed(gpu.format))return 0;
        const target=px.gpuView(gpu,px.mip(dst)),from=image(src);
        for(let i=0;i<(all?slots(src):1);i++){
            const f=all?i:args[1],g=all?i:args[3];
            const input=from||plane(src.width,src.height,4,src.sRGB,S.cubes.read(src,f));
            let l=px.slice(input,0,from?f:0);
            let out=px.slice(target,0,g);
            stretch(input,l,target,out,src.filter===0);
            for(let m=1;m<target.levels.length;m++){
                l=out;out=px.slice(target,m,g);
                stretch(target,l,target,out);
            }
        }
        publish(dst,gpu,true);
        return 1;
    }
    // The pixel storage path already covers memory-to-memory copies.
    // These are transfers with at least one render attachment.
    function copy(src,dst,args,index){
        const n=args.length,ar=!!(src.target||src.gpuFaces),br=!!(dst.target||dst.gpuFaces);
        if(!ar&&!br)return false;
        if(!src.$volume&&!dst.$volume&&src.dimension!==4&&dst.dimension!==4&&
            levels(src)===1&&levels(dst)===1)return false;
        if(src.target)rt.create(src);
        if(dst.target)rt.create(dst);
        const layers=n===2?slots(src):1,mips=n<6?levels(src):1;
        const f=n===2?0:args[1],g=n===2?0:args[index+1],am=n>=6?args[2]:0,bm=n>=6?args[index+2]:0;
        if(n===2&&layers!==slots(dst)||n<6&&mips!==levels(dst)||!valid(src,f)||!valid(dst,g))
            invalid('CopyTexture needs matching subresources or explicit element and mip indices');
        const box=n===12?px.region([...args.slice(3,7),args[10],args[11]],px.mip(src),px.mip(dst)):null;
        const from=ar?null:image(src),gpu=br?null:px.resident(dst);
        if(!br&&!gpu)fail('No writable storage for texture copy');
        const target=br?null:px.gpuView(gpu,px.mip(dst));
        for(let z=0;z<layers;z++)for(let k=0;k<mips;k++){
            const se=f+z,de=g+z,sm=am+k,dm=bm+k;
            let source=from;
            if(!source){
                if(!src.target&&!src.gpuFaces?.[se]){
                    const side=Math.max(1,src.width>>sm);
                    source=plane(side,side,4,src.sRGB,S.cubes.read(src,se,sm));
                }else source=surface(src,sm,se);
            }
            const a=px.slice(source,ar?0:sm,ar?0:se);
            const dw=br?Math.max(1,dst.width>>dm):0,dh=br?Math.max(1,dst.height>>dm):0;
            const full=!box||(!box[4]&&!box[5]&&box[2]===dw&&box[3]===dh);
            const dest=target||surface(dst,dm,de,true,full);
            const b=px.slice(dest,br?0:dm,br?0:de);
            const [x,y,w,h,u,v]=box||[0,0,a.width,a.height,0,0];
            if(!box&&(b.width!==w||b.height!==h)||Math.min(x,y,w,h,u,v)<0||
                x+w>a.width||y+h>a.height||u+w>b.width||v+h>b.height)invalid('CopyTexture region exceeds a mip level');
            if(source.format===dest.format){
                px.copyStorage(source,dest,ar?0:sm,br?0:dm,box,ar?0:se,br?0:de);
            }else{
                if(fmt.compressed(source.format)||fmt.compressed(dest.format))fail('Cannot copy between compressed and color surfaces');
                // R16 copies retain all sixteen bits, independently of
                // the 8-bit image that represents this target on screen.
                const put=writer(dest,b,true);
                for(let row=0;row<h;row++)for(let col=0;col<w;col++)
                    put((v+row)*b.width+u+col,fmt.read(source,a,(y+row)*a.width+x+col));
            }
            if(br)store(dst,de,dm,dest,true);
        }
        if(!br)publish(dst,gpu,bm===0);
        return true;
    }
    function equirect(cube,dst,eye=2){
        if(!cube?.target||cube.$dead||cube.dimension!==4||!dst?.target||dst.$dead||dst.dimension!==2)
            invalid('Use a cube render texture and a 2D panorama destination');
        if(![0,1,2].includes(eye))invalid('Invalid stereoscopic eye');
        const first=eye===0?dst.height>>1:0,last=eye===1?dst.height>>1:dst.height;
        if(first===last)invalid('A stereo panorama needs at least two rows');
        rt.create(cube);
        // Explicit cube lookups use four directions in a fragment quad,
        // including helper lanes beyond the last odd row or column. Share
        // their LOD across the four pixels, separately for each stereo eye.
        const h=last-first,maxMip=levels(cube)-1,linear=cube.filter===2;
        const quality=!cube.filter?0:S.doc.host?.quality?.levels?.length?
            S.host.quality('Texture','get_anisotropicFiltering',null,[]):S.doc.targets?.anisotropicFiltering||0;
        const requested=cube.anisoLevel??1;
        // A zero per-texture request stays off even in ForceEnable. Use a
        // power-of-two tap budget for the desktop Metal reference profile.
        const amount=quality&&requested?Math.min(16,Math.max(1,requested,quality===2?9:1)):1;
        const limit=2**Math.ceil(Math.log2(amount));
        const ray=new Float64Array(16),delta=new Float64Array(8);
        function direction(offset,x,y,z){
            const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);
            const axis=ax>=ay&&ax>=az?0:ay>=az?1:2;
            const size=axis===0?ax:axis===1?ay:az;
            ray[offset]=x/size;ray[offset+1]=y/size;ray[offset+2]=z/size;
            ray[offset+3]=axis;
        }
        // Unfold q onto the face of p before measuring a difference.
        // Store it in that face's UV basis, as used for sampling below.
        function span(p,q,out){
            const a=ray[p+3],b=ray[q+3],u=(a+1)%3,v=(a+2)%3;
            let x=ray[q+u]-ray[p+u],y=ray[q+v]-ray[p+v];
            if(a!==b){
                const seam=(2-ray[p+a]*ray[q+a]-ray[p+b]*ray[q+b])*ray[q+b];
                if(b===u)x=seam;else y=seam;
            }else if(ray[p+a]*ray[q+a]<0){
                // Opposite faces require traversing one whole side.
                const dx=ray[p+u]+ray[q+u],dy=ray[p+v]+ray[q+v];
                if(Math.abs(dx)>=Math.abs(dy))x=(dx<0?-1:1)*(4-Math.abs(dx));
                else y=(dy<0?-1:1)*(4-Math.abs(dy));
            }
            const sign=ray[p+a];
            delta[out]=a===0?-sign*y:a===1?y:sign*x;
            delta[out+1]=a===1?sign*x:a===0?-x:-y;
            // Two linear segments approximate a hardware gradient length.
            const hi=Math.max(Math.abs(x),Math.abs(y)),lo=Math.min(Math.abs(x),Math.abs(y));
            return Math.max(hi+lo*(3/16),hi*(49/64)+lo*(42/64));
        }
        const faces=[],color={r:0,g:0,b:0,a:0};
        function tap(face,level,u,v,weight){
            if(weight<=0)return;
            const slot=level*6+face;
            if(!faces[slot]){
                const src=surface(cube,level,face);
                faces[slot]=sampler(src,src.levels[0],cube.filter===0);
            }
            const c=faces[slot](u,v);
            color.r+=c.r*weight;color.g+=c.g*weight;
            color.b+=c.b*weight;color.a+=c.a*weight;
        }
        // Every neighboring edge has a well-defined orientation. Unproject a
        // point on one face and address the same edge on its other face.
        function adjacent(face,level,u,v,horizontal,weight){
            const s=face&1?-1:1,axis=face>>1;
            const x=axis===0?s:axis===1?u:s*u;
            const y=axis===1?s:-v;
            const z=axis===0?-s*u:axis===1?s*v:s;
            const next=horizontal?(axis===0?2:0):(axis===1?2:1);
            const positive=(next===0?x:next===1?y:z)>0;
            const sign=positive?1:-1;
            const a=next===0?-sign*z:next===1?x:sign*x;
            const b=next===1?sign*z:-y;
            tap(2*next+(positive?0:1),level,(a+1)*.5,(b+1)*.5,weight);
        }
        function edgeTexel(face,level,i,j,size,weight){
            if(weight<=0)return;
            const ox=i<0||i>=size,oy=j<0||j>=size;
            const u=(Math.max(0,Math.min(size-1,i))+.5)/size;
            const v=(Math.max(0,Math.min(size-1,j))+.5)/size;
            // A corner belongs to three faces. Split the outside corner
            // weight between their nearest texels to keep the seam symmetric.
            if(ox&&oy)weight/=3;
            if(ox===oy)tap(face,level,u,v,weight);
            if(ox)adjacent(face,level,i<0?-1:1,2*v-1,true,weight);
            if(oy)adjacent(face,level,2*u-1,j<0?-1:1,false,weight);
        }
        function sample(face,level,u,v,weight){
            if(weight<=0)return;
            const size=Math.max(1,cube.width>>level);
            const x=u*size-.5,y=v*size-.5;
            if(!cube.filter||x>=0&&x<=size-1&&y>=0&&y<=size-1){
                tap(face,level,u,v,weight);
                return;
            }
            const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
            edgeTexel(face,level,i,j,size,weight*(1-a)*(1-b));
            edgeTexel(face,level,i+1,j,size,weight*a*(1-b));
            edgeTexel(face,level,i,j+1,size,weight*(1-a)*b);
            edgeTexel(face,level,i+1,j+1,size,weight*a*b);
        }
        function project(x,y,z,level,weight){
            const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);
            let face,u,v;
            if(ax>=ay&&ax>=az){face=x>0?0:1;u=-z/x;v=-y/ax}
            else if(ay>=az){face=y>0?2:3;u=x/ay;v=z/y}
            else{face=z>0?4:5;u=x/z;v=-y/az}
            const mip=Math.floor(level),mix=level-mip;
            u=Math.fround((u+1)*.5);v=Math.fround((v+1)*.5);
            sample(face,mip,u,v,weight*(1-mix));
            if(mix)sample(face,mip+1,u,v,weight*mix);
        }
        // The reference UNorm8 sampler keeps four fractional bits in each
        // channel through filtering, then returns normalized float32.
        const value=surface(dst,0,0,true,eye===2);
        const fixed=cube.filter&&(cube.graphicsFormat===8||cube.graphicsFormat===88);
        function pack(c){
            const unit=Math.fround(Math.round(Math.fround(c*4080))/4080);
            // The color attachment converts the shader's float result
            // directly. A second float32 multiply can introduce a tie.
            return value.format===4&&!(S.doc.targets?.linear&&value.sRGB)?Math.round(unit*255)/255:unit;
        }
        const put=writer(value,value.levels[0]),w=value.width;
        const columns=w+(w&1),sx=new Float64Array(columns),sz=new Float64Array(columns);
        // Reuse tap rotations for the same footprint size and orientation.
        // Stepping on the sphere lets a long footprint cross a face or pole.
        const strips=limit>1?new Uint8Array(columns>>1):null,patterns=[];
        function pattern(key){
            if(patterns[key])return patterns[key];
            const axis=key&3,count=key>>2;
            const tx=axis===1?0:axis===0?1:axis===2?Math.SQRT1_2:-Math.SQRT1_2;
            const ty=axis===0?0:axis===1?1:Math.SQRT1_2;
            const table=new Float64Array(count*4);
            for(let k=0;k<count;k++){
                const t=(k+.5)/count-.5,a=tx*t*2*Math.PI/w,b=ty*t*Math.PI/h;
                table[k*4]=Math.cos(a);table[k*4+1]=Math.sin(a);
                table[k*4+2]=Math.cos(b);table[k*4+3]=Math.sin(b);
            }
            return patterns[key]=table;
        }
        // The reference player quantizes the cube footprint before the
        // mip blend. Use four secants of log2 over [1,2), with 12 bits of
        // mantissa, 13 fractional bits for the table and an 8-bit result.
        const offsets=[1,2638,4793,6615],slopes=[2637,2155,1822,1578];
        function logFootprint(footprint){
            const exponent=Math.floor(Math.log2(footprint));
            const m=Math.floor(footprint*2**(12-exponent))-4096;
            const band=m>>>10;
            const fraction=(offsets[band]+slopes[band]*(m&1023)/1024)/32;
            return exponent+fraction/256;
        }
        const lods=new Float64Array(columns>>1);
        for(let i=0;i<columns;i++){
            const angle=Math.fround(((i+.5)/w-.5)*Math.PI*2);
            // Use the same single-precision basis on both sides of
            // a face diagonal before breaking a tie by major axis.
            sx[i]=Math.fround(Math.sin(angle));sz[i]=Math.fround(Math.cos(angle));

        }
        // Cube faces use the same basis as smoothing, capture and IBL.
        // Row 0 is the bottom row in script-visible texture storage.
        for(let j=first;j<last;j++){
            const angle=((j-first+.5)/(last-first)-.5)*Math.PI;
            const scale=Math.fround(Math.cos(angle)),y=Math.fround(Math.sin(angle));
            if((maxMip||strips)&&!((j-first)&1)){
                const next=angle+Math.PI/h,ny=Math.fround(Math.sin(next)),nc=Math.fround(Math.cos(next));
                for(let i=0;i<w;i+=2){
                    direction(0,sx[i]*scale,y,sz[i]*scale);
                    direction(4,sx[i+1]*scale,y,sz[i+1]*scale);
                    direction(8,sx[i]*nc,ny,sz[i]*nc);
                    direction(12,sx[i+1]*nc,ny,sz[i+1]*nc);
                    const dx=span(0,4,0),dy=span(0,8,2);
                    // The two diagonals can be longer at a cube corner.
                    // Approximate 1/sqrt(2) with the fixed-point scale 11/16.
                    const ac=span(0,12,4)*(11/16),bd=span(4,8,6)*(11/16);
                    const major=Math.max(dx,dy,ac,bd);
                    const pixels=cube.width*.5;
                    const majorLevel=major*pixels>1?logFootprint(major*pixels):0;
                    let level=majorLevel;
                    if(limit>1&&majorLevel>0){
                        // Divide area by the longest side in logarithmic units.
                        // Quantizing either dimension here biases long, thin footprints.
                        const area=.5*Math.abs(delta[4]*delta[7]-delta[5]*delta[6])*pixels*pixels;
                        level=Math.max(majorLevel-Math.log2(limit),area>1?logFootprint(area)-majorLevel:0);
                    }
                    if(strips){
                        const axis=major===dx?0:major===dy?1:major===ac?2:3;
                        const count=Math.ceil(Math.min(limit,2**(majorLevel-Math.max(0,level))));
                        strips[i>>1]=count>1?4*count+axis:0;
                    }
                    // RenderTexture.ConvertToEquirect on the reference backend
                    // uses implicit gradients and ignores the texture bias.
                    const lod=Math.min(maxMip,Math.max(0,Math.round(level*256)/256));
                    lods[i>>1]=linear?lod:Math.ceil(lod-.5);
                }
            }
            for(let i=0;i<w;i++){
                const level=lods[i>>1],key=strips?.[i>>1];
                color.r=color.g=color.b=color.a=0;
                if(!key)project(sx[i]*scale,y,sz[i]*scale,level,1);
                else{
                    const table=pattern(key),weight=4/table.length;
                    for(let k=0;k<table.length;k+=4){
                        const x=sx[i]*table[k]+sz[i]*table[k+1];
                        const z=sz[i]*table[k]-sx[i]*table[k+1];
                        const s=scale*table[k+2]-y*table[k+3];
                        project(x*s,y*table[k+2]+scale*table[k+3],z*s,level,weight);
                    }
                }
                if(fixed){
                    color.r=pack(color.r);color.g=pack(color.g);color.b=pack(color.b);color.a=pack(color.a);
                }
                put(j*w+i,color);
            }
        }
        store(dst,0,0,value,false);
    }
    return {imported,invalidate,copy,convert,generate,equirect,rgba,download,blit,clear,filter,levels};
}
