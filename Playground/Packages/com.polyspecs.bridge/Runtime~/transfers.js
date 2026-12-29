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
    function base(t,f,empty=false){
        const item=part(t,f),w=item.width,h=item.height;
        if(w>1024||h>1024||item.volumeDepth>1)fail('A transfer requires a color surface up to 1024 per edge');
        const format=item.graphicsFormat===21?9:item.graphicsFormat===5?63:4;
        if(empty)return plane(w,h,format,format===4&&item.sRGB);
        if(item.computePixels){
            const info=S.compute.images.layout(item.computeId);
            if(!info.format)fail('Cannot filter integer compute output');
            return plane(w,h,info.format,item.sRGB,item.computePixels);
        }
        let data;
        if(format===4)data=rt.data(item);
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
            const format=item.graphicsFormat===21?9:item.graphicsFormat===5?63:4;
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
    function sampler(src,l,point=false,raw=false){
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
        return (u,v)=>{
            out.r=out.g=out.b=out.a=0;
            const x=Math.min(w-1,Math.max(0,u*w-.5)),y=Math.min(h-1,Math.max(0,v*h-.5));
            if(point)add(Math.floor(y+.5)*w+Math.floor(x+.5),1);
            else{
                const i=Math.floor(x),j=Math.floor(y),p=i+w*j,dx=x-i,dy=y-j;
                add(p,(1-dx)*(1-dy));add(p+1,dx*(1-dy));
                add(p+w,(1-dx)*dy);add(p+w+1,dx*dy);
            }
            return out;
        };
    }
    function writer(dst,l,raw=false){
        const rgb=!raw&&S.doc.targets?.linear&&dst.sRGB?M.linearToGamma:x=>x;
        return (i,c)=>fmt.write(dst,l,i,rgb(c.r),rgb(c.g),rgb(c.b),c.a);
    }
    function stretch(src,a,dst,b,point=false){
        const pixel=sampler(src,a,point),put=writer(dst,b);
        for(let y=0,k=0;y<b.height;y++){
            const v=(y+.5)/b.height;
            for(let x=0;x<b.width;x++)put(k++,pixel((x+.5)/b.width,v));
        }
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
        // Longitude converges at the poles. Use the angular distance
        // between adjacent texel centres and the cube's major axis over
        // a fragment quad. Both rows of a quad share its mip decision.
        const h=last-first,maxMip=levels(cube)-1,linear=cube.filter===2;
        const across=Math.sin(Math.PI/dst.width),up=Math.sin(.5*Math.PI/h);
        const faces=[];
        function sample(face,level,u,v){
            const slot=level*6+face;
            if(!faces[slot]){
                const src=surface(cube,level,face);
                faces[slot]=sampler(src,src.levels[0],cube.filter===0);
            }
            return faces[slot](u,v);
        }
        const value=surface(dst,0,0,true,eye===2);
        const put=writer(value,value.levels[0]),w=value.width;
        const columns=w+(w&1),sx=new Float64Array(columns),sz=new Float64Array(columns);
        const longitude=new Float64Array(columns),lods=new Float64Array(columns>>1);
        for(let i=0;i<columns;i++){
            const angle=Math.fround(((i+.5)/w-.5)*Math.PI*2);
            // Use the same single-precision basis on both sides of
            // a face diagonal before breaking a tie by major axis.
            sx[i]=Math.fround(Math.sin(angle));sz[i]=Math.fround(Math.cos(angle));
            longitude[i]=Math.max(Math.abs(sx[i]),Math.abs(sz[i]));
        }
        // Cube faces use the same basis as smoothing, capture and IBL.
        // Row 0 is the bottom row in script-visible texture storage.
        for(let j=first;j<last;j++){
            const angle=((j-first+.5)/(last-first)-.5)*Math.PI;
            const scale=Math.fround(Math.cos(angle)),y=Math.fround(Math.sin(angle)),ay=Math.abs(y);
            if(maxMip&&!((j-first)&1)){
                const next=angle+Math.PI/h,ny=Math.abs(Math.sin(next)),nc=Math.abs(Math.cos(next));
                const footprint=cube.width*Math.max(across*scale,up);
                for(let i=0;i<w;i+=2){
                    const a=Math.min(longitude[i],longitude[i+1]);
                    const major=Math.min(Math.max(ay,scale*a),Math.max(ny,nc*a));
                    const lod=Math.min(maxMip,Math.max(0,Math.log2(footprint/major)+(cube.mipMapBias||0)));
                    lods[i>>1]=linear?lod:Math.round(lod);
                }
            }
            for(let i=0;i<w;i++){
                const x=sx[i]*scale,z=sz[i]*scale,ax=Math.abs(x),az=Math.abs(z);
                let face,u,v;
                if(ax>=ay&&ax>=az){face=x>0?0:1;u=-z/x;v=-y/ax}
                else if(ay>=az){face=y>0?2:3;u=x/ay;v=z/y}
                else{face=z>0?4:5;u=x/z;v=-y/az}
                const level=maxMip?lods[i>>1]:0,mip=Math.floor(level),mix=level-mip;
                u=Math.fround((u+1)*.5);v=Math.fround((v+1)*.5);
                const c=sample(face,mip,u,v);
                if(mix){
                    const d=sample(face,mip+1,u,v);
                    c.r+=(d.r-c.r)*mix;c.g+=(d.g-c.g)*mix;
                    c.b+=(d.b-c.b)*mix;c.a+=(d.a-c.a)*mix;
                }
                put(j*w+i,c);
            }
        }
        store(dst,0,0,value,false);
    }
    return {imported,invalidate,copy,convert,generate,equirect,rgba,download};
}
