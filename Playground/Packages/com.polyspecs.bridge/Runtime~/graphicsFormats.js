// Build-time format facts describe Unity's storage rules. Capability
// questions describe what the current Lens renderer can actually allocate.
function polyGraphicsFormats(M,S){
    const data=S.doc.graphicsFormats;
    const arg=message=>{throw S.exception(message,'System.ArgumentException')};
    const unsupported=message=>{throw S.exception(message,'System.NotSupportedException')};
    function get(table,name,id){
        const t=data[table],column=t?.keys.indexOf(name)??-1;
        const value=t?.[id]?.[column];
        if(value==null)arg('Unsupported '+table+' '+id+' for '+name);
        return value;
    }
    const graphic=(name,id)=>get('GraphicsFormat',name,id);
    const srgb=(table,id,mode)=>get(table,(mode===2||!mode&&data.linear)?'srgb':'linear',id);
    function depth(bits,stencil){
        if(bits<0||bits>32||stencil<0||stencil>8)arg('Invalid depth or stencil size');
        const row=data.depths.find(v=>v[0]>=bits);
        return row[stencil===undefined?1:stencil?3:2];
    }
    function mip(name,args,sig){
        const index=sig.findIndex(s=>s==='TextureFormat'||s==='GraphicsFormat');
        let [w,h,d]=args;
        if(index===2)d=1;
        const table=sig[index],id=args[index],read=key=>get(table,key,id);
        const x=read('GetBlockWidth'),y=read('GetBlockHeight'),bytes=read('GetBlockSize');
        const minimum=read('IsPVRTCFormat')?2:1;
        if(w<1||h<1||d<1||!x||!y||!bytes)return 0;
        let levels=name==='ComputeMipmapSize'?1:args[index+1];
        if(levels===-1)levels=1+Math.floor(Math.log2(Math.max(w,h,d)));
        if(!Number.isInteger(levels)||levels<0||levels>32)arg('Invalid mip count');
        let size=0;
        while(levels-->0){
            size+=Math.max(minimum,Math.ceil(w/x))*Math.max(minimum,Math.ceil(h/y))*d*bytes;
            w=Math.max(w>>>1,1);h=Math.max(h>>>1,1);d=Math.max(d>>>1,1);
        }
        return size>>>0;
    }
    function utility(name,args,signature){
        const [a,b]=args,parts=signature.split('/');
        if(name==='.ctor')return {$type:'Experimental.Rendering.GraphicsFormatUtility'};
        if(name.startsWith('ComputeMip'))return mip(name,args,parts);
        if(name==='GetGraphicsFormat')return parts[1]==='Boolean'?
            get(parts[0],b?'srgb':'linear',a):srgb(parts[0],a,b);
        if(name==='GetDepthStencilFormat')return depth(a,b);
        return get(parts[0],name,a);
    }
    function color(d,g){
        d.graphicsFormat=g;
        d.sRGB=!!graphic('IsSRGBFormat',g);
        d.colorFormat=g?graphic('GetRenderTextureFormat',g):d.shadowSamplingMode===2?1:3;
    }
    function attachDepth(d,g){
        d.depthStencilFormat=g;
        d.depthBufferBits=graphic('GetDepthBits',g);
    }
    function setColor(d,format,mode){
        if(format===1||format===3){
            d.shadowSamplingMode=format===3?0:2;
            color(d,0);
            attachDepth(d,depth(d.depthBufferBits||16,format===3?0:undefined));
        }else color(d,srgb('RenderTextureFormat',format,mode));
    }
    function describe(d,args,sig,isTexture,temp){
        if(!sig||typeof args[0]==='object')return d;
        const params=sig.split('/'),g=params.indexOf('GraphicsFormat'),r=params.indexOf('RenderTextureFormat');
        const query=(key,def)=>{const k=params.indexOf(key);return k<0?def:args[k]};
        if(g>=0)color(d,args[g]);
        else if(r>=0)setColor(d,args[r],query('RenderTextureReadWrite',isTexture?0:1));
        else if(params.includes('DefaultFormat'))color(d,data.defaults[query('DefaultFormat',0)]);
        else if(!isTexture)color(d,data.defaultColor);
        else setColor(d,7,0);
        const extra=params[3]==='GraphicsFormat'&&g===2;
        if(extra)attachDepth(d,args[3]);
        else{
            let bits=args[isTexture?2:3]??0;
            if(!d.graphicsFormat&&!bits)bits=16;
            attachDepth(d,depth(bits,d.shadowSamplingMode===0?0:undefined));
        }
        d.mipCount=!temp&&params[4]==='Int32'?args[4]:-1;
        if(temp){
            d.msaaSamples=args[g===3?4:5]||1;
            d.useDynamicScale=!!query('Boolean',false);
            d.memoryless=query('RenderTextureMemoryless',0);
            d.vrUsage=query('VRTextureUsage',0);
        }
        return d;
    }
    const supportedTexture=typeof polyPixelFormat==='function'?polyPixelFormat(M,S).supports:()=>false;
    const renderable=g=>[4,8,57,59].includes(g);
    function supports(g,flags){
        if(!(g>0)||!data.GraphicsFormat?.[g])return false;
        if(!flags)return true;
        const render=renderable(g);
        const sampled=render||supportedTexture(g,true);
        let mask=sampled?3:0;
        if(render)mask|=16|32|512;
        if(S.compute?.images.supports(g)&&S.compute.supported())mask|=1024;
        if(sampled)mask|=64;
        if(supportedTexture(g,true,true))mask|=128|256;
        return (mask&flags)===flags;
    }
    function system(name,args,sig){
        const [fmt,usage]=args;
        if(name==='GetTiledRenderTargetStorageSize'){
            if(![1,2,4,8].includes(usage))return 0;
            return renderable(fmt)?graphic('GetBlockSize',fmt)*usage:0;
        }
        if(name==='GetGraphicsFormat')return data.defaults[fmt]??0;
        if(name==='SupportsTextureFormat')return +supportedTexture(fmt,false);
        if(name==='SupportsRandomWriteOnRenderTextureFormat')
            return +!!(S.compute?.supported()&&S.compute.images.supports(get('RenderTextureFormat','linear',fmt)));
        if(name==='SupportsRenderTextureFormat'||name==='SupportsBlendingOnRenderTextureFormat')
            return +renderable(data.RenderTextureFormat?.[fmt]?.[data.RenderTextureFormat.keys.indexOf('linear')]);
        const mask=sig.endsWith('/FormatUsage')?1<<usage:usage;
        if(name==='IsFormatSupported')return +supports(fmt,mask);
        if(name==='GetCompatibleFormat'){
            if(supports(fmt,mask))return fmt;
            if(!data.GraphicsFormat[fmt]||graphic('IsDepthFormat',fmt)||graphic('IsStencilFormat',fmt))return 0;
            const fallback=graphic('IsSRGBFormat',fmt)?4:8;
            return supports(fallback,mask)?fallback:0;
        }
        unsupported('Unknown system format query '+name);
    }
    return {utility,system,describe,attachDepth,color,setColor,graphic,depth};
}
