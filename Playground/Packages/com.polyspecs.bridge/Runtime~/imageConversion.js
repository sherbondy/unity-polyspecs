// Conversion and compression are optional. Unity's rendered image may have
// been scaled for the Lens, so always encode the original CPU mip.
function polyImageConversion(M,S) {
    const {fmt,views}=S.pixels;
    const {clamp}=M;
    const PNG=1,JPG=2,TGA=3,EXR=4,BLOCKS=5,working=16777216,fileLimit=20971520;
    let legacy=false;
    const fail=(message,type='UnityException')=>{throw S.exception(message,type)};
    function convert(kind,w,h,channels,stride,option,input){
        if(!S.adapter.images)fail('ImageConversion needs the native image module','System.PlatformNotSupportedException');
        const header=new Int32Array([kind,w,h,channels,stride,option,input.length,0]);
        const bytes=S.adapter.images(header,input);
        if(!bytes)return null;
        if(header[6]!==bytes.byteLength||bytes.byteLength<1||bytes.byteLength>fileLimit)
            fail('Unexpected image codec result');
        return {bytes,header};
    }
    function source(array,layout,graphics,width,height,pitch){
        if(!array)fail('Missing source array','System.ArgumentNullException');
        const [format,sRGB]=fmt.formatOf(graphics);
        if(fmt.compressed(format))fail('Encoded input must be an uncompressed GraphicsFormat');
        const t=fmt.plan(width,height,format,1,sRGB);
        const row=width*t.stride,step=pitch||row;
        if(!Number.isInteger(step)||step<row||t.bytes>working)
            fail('Invalid row stride or image dimensions','System.ArgumentException');
        const required=(height-1)*step+row;
        if(!Number.isSafeInteger(required)||required>working)
            fail('Pixel input exceeds 16 MiB','System.ArgumentException');
        if(!layout){
            const tag=S.boxes?.name(array);
            layout=S.doc.types?.$storage?.[tag];
            if(!layout&&tag)layout=S.doc.types?.$storage?.[tag.replace(/\[[,*]+\]$/,'[]')];
        }
        if(!layout)fail('ImageConversion requires an array of blittable elements','System.ArgumentException');
        const data=new Uint8Array(required);
        views.write({data},{offset:0,length:required},layout,array,0);
        if(row!==step){
            for(let y=1;y<height;y++)data.copyWithin(y*row,y*step,y*step+row);
        }
        t.data=data.subarray(0,t.bytes);
        t.view=new DataView(data.buffer,0,t.bytes);
        return t;
    }

    function packed(t,kind,m=0,bc=0){
        const level=t.levels[m],w=level.width,h=level.height,f=t.format,n=w*h;
        if(fmt.compressed(f))fail('Cannot encode a block-compressed texture');
        const red=f===63||f===9||f===15||f===18;
        const alpha=[1,2,4,5,13,14,17,20,74,78,82].includes(f);
        const channels=kind===BLOCKS?(bc===26?1:bc===27?2:4):red?1:alpha&&kind!==JPG?4:3;
        const stride=kind===EXR?4:kind===PNG&&f===9?2:1;
        if(n*channels*stride>working)fail('Conversion exceeds 16 MiB','System.OutOfMemoryException');
        let bytes;
        if([3,4,9,18,20,62,63,73,74].includes(f)&&t.stride===channels*stride&&
            (stride===1?[3,4,62,63].includes(f):stride===2?[9,73,74].includes(f):f===18||f===20)){
            bytes=t.data.subarray(level.offset,level.offset+level.length);
        }else{
            const data=stride===4?new Float32Array(n*channels):stride===2?new Uint16Array(n*channels):new Uint8Array(n*channels);
            const encode=stride===4?x=>x:stride===2?x=>Math.round(clamp(x)*65535):fmt.q8;
            for(let i=0,j=0;i<n;i++){
                const p=fmt.read(t,level,i);
                data[j++]=encode(p.r);
                if(channels>=2)data[j++]=encode(p.g);
                if(channels>=3)data[j++]=encode(p.b);
                if(channels===4)data[j++]=encode(p.a);
            }
            bytes=new Uint8Array(data.buffer);
        }
        return {w,h,channels,stride,bytes};
    }

    function compress(t,to,quality){
        const first=t.levels[0],plan=fmt.plan(first.width,first.height,to,t.mipmapCount,t.sRGB);
        const data=new Uint8Array(plan.bytes);
        for(let m=0;m<plan.levels.length;m++){
            const {w,h,channels,stride,bytes}=packed(t,BLOCKS,m,to);
            const result=convert(BLOCKS,w,h,channels,stride,to|(quality?256:0),bytes);
            const level=plan.levels[m];
            if(!result||result.bytes.length!==level.length)fail('Texture block compression failed');
            data.set(result.bytes,level.offset);
        }
        return Object.assign(plan,{data});
    }

    function load(t,source,discard=false){
        if(!t||t.$dead||t.target||t.builtin)return 0;
        // A failed Unity load replaces the texture too. Retaining the
        // previous pixels would leave stale UI and borrowed arrays alive.
        discard=!!discard||!S.pixels.readable(t);
        const broken=()=>{
            const plan=fmt.plan(8,8,3,1,t.sRGB!==false);
            const data=new Uint8Array(plan.bytes).fill(255);
            // Red question mark, bottom scanline first.
            const glyph=[24,24,0,24,48,102,102,60];
            for(let y=0;y<8;y++)for(let x=0;x<8;x++)
                if(glyph[y]&(1<<x))data.fill(0,(y*8+x)*3+1,(y*8+x)*3+3);
            S.pixels.install(t,plan,data,discard);
            return 0;
        };
        if(!source?.length||source.length>fileLimit)return broken();
        // ReadOnlySpan<byte> can address a PNG inside a larger packet.
        // Decoding its owner would also pass prefix and suffix bytes.
        const dataBytes=source.$type==='System.ReadOnlySpan`1'
            ?new Uint8Array(source.values.slice(source.first,source.first+source.length))
            :new Uint8Array(source);
        const result=convert(0,0,0,0,0,+legacy,dataBytes);
        if(!result)return broken();
        const {header,bytes}=result,[,w,h,channels,stride,,,kind]=header;
        const format=kind===JPG?3:kind===EXR?20:5;
        if(w>4096||h>4096||w<1||h<1||bytes.length!==w*h*channels*stride||
            bytes.length>working||![PNG,JPG,EXR].includes(kind))return broken();
        const dxt=kind!==EXR&&(t.format===10||t.format===12);
        if(dxt&&(w%4||h%4))return broken();
        const plan=fmt.plan(w,h,format,t.mipmapCount>1?-1:1,t.sRGB!==false);
        if(plan.bytes>working||plan.levels[0].length!==bytes.length)return broken();
        const data=plan.bytes===bytes.length?bytes:new Uint8Array(plan.bytes);
        if(bytes!==data)data.set(bytes);
        const temp=Object.assign(plan,{data,view:new DataView(data.buffer,data.byteOffset,data.byteLength)});
        S.pixels.buildMips(temp);
        const next=dxt?compress(temp,12,false):temp;
        S.pixels.install(t,next,next.data,discard);
        return 1;
    }

    function call(name,args,layout){
        if(name==='get_EnableLegacyPngGammaRuntimeLoadBehavior')return +legacy;
        if(name==='set_EnableLegacyPngGammaRuntimeLoadBehavior'){legacy=!!args[0];return}
        if(name==='LoadImage')return load(...args);
        const array=name.includes('ArrayTo'),native=name.startsWith('EncodeNativeArray');
        const kind=name.endsWith('PNG')?PNG:name.endsWith('JPG')?JPG:name.endsWith('TGA')?TGA:name.endsWith('EXR')?EXR:0;
        if(!kind)fail('Unknown ImageConversion method '+name);
        const t=array?source(args[0],layout,args[1],args[2],args[3],args[4]):S.pixels.prepare(args[0]);
        const option=args[array?5:1]??(kind===JPG?75:0);
        const {w,h,channels,stride,bytes}=packed(t,kind);
        const result=convert(kind,w,h,channels,stride,option,bytes);
        if(!result)fail('Could not encode the supplied image');
        if(native){
            const handle=S.buffers.borrow(result.bytes,1);
            handle.block.allocator=4;
            handle.owns=true;
            return handle;
        }
        return Array.from(result.bytes);
    }
    function shrink(t,quality){
        if(fmt.compressed(t.format))return;
        S.pixels.prepare(t);
        // Unity's Compress ignores unaligned base levels. Small and odd
        // mip levels inside a valid chain still need padded 4x4 blocks.
        if(t.levels[0].width%4||t.levels[0].height%4)return;
        const format=t.format===63?26:t.format===62?27:
            [1,2,4,5,13,14,17,20,74,78,82].includes(t.format)?12:10;
        const result=compress(t,format,quality);
        S.pixels.install(t,result,result.data,false);
    }
    return {call,shrink,compress};
}
