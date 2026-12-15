// Runtime-created Texture2D data. Preserve floating-point lookup maps on the
// CPU. The Lens procedural surface takes RGBA8 on the render thread at Apply.
function polyPixels(M,S){
    const pool=Object.create(null);
    const {clamp,color}=M;
    let next=0,used=0;
    function make(args){
        const [w,h,format=4]=args,size=w*h*4;
        const float=format===17||format===20;
        const bytes=size*(float?4:1);
        if(w<1||h<1||w>4096||h>4096||bytes+used>16777216)throw S.exception('Texture2D allocation exceeds the 16 MiB working set');
        if(![1,3,4,5,14,17,20].includes(format))throw S.exception('Unsupported procedural pixel format '+format);
        const id=':pixels:'+(++next);
        const t={$type:'Texture2D',id,name:'',width:w,height:h,format,wrap:0,filter:1,float,
            data:float?new Float32Array(size):new Uint8Array(size),bytes};
        used+=bytes;pool[id]=t;
        if(format===3)for(let i=3;i<size;i+=4)t.data[i]=255;
        return t;
    }
    function destroy(t){
        if(!t||pool[t.id]!==t)return;
        used-=t.bytes;t.$dead=true;t.data=null;t.encoded=null;t.snapshot=null;delete pool[t.id];
        if(S.adapter.upload)S.adapter.upload(t,null);
    }
    function index(z,n,wrap){
        if(wrap===1)return clamp(z,0,n-1);
        if(wrap===2||wrap===3){
            const i=((z%(2*n))+2*n)%(2*n);
            return i<n?i:2*n-i-1;
        }
        return (z%n+n)%n;
    }
    function read(t,x,y,raw){
        const i=(index(y,t.height,t.wrap)*t.width+index(x,t.width,t.wrap))*4,d=t.data;
        const k=t.float?1:1/255;
        if(raw)return color(...[0,1,2,3].map(j=>Math.round(clamp(d[i+j]*k)*255)));
        return color(d[i]*k,d[i+1]*k,d[i+2]*k,d[i+3]*k);
    }
    function write(t,i,c,raw){
        const d=t.data;
        if(!c)throw S.exception('Missing pixel');
        if(t.float){
            const k=raw?1/255:1;
            d[i]=c.r*k;d[i+1]=c.g*k;d[i+2]=c.b*k;d[i+3]=c.a*k;
        }else{
            const k=raw?1:255;
            d[i]=t.format===1?255:Math.round(clamp(c.r*k,0,255));
            d[i+1]=t.format===1?255:Math.round(clamp(c.g*k,0,255));
            d[i+2]=t.format===1?255:Math.round(clamp(c.b*k,0,255));
            d[i+3]=t.format===3?255:Math.round(clamp(c.a*k,0,255));
        }
    }
    function resize(t,args){
        const [w,h,format=t.format??4]=args;
        if(t.$dead||t.target||t.builtin||!(w>0&&h>0)||t.bytes&&!t.data)return 0;
        const prior=t.bytes||0;
        used-=prior;
        let next;
        try{next=make([w,h,format])}
        catch(e){used+=prior;if(e.managed)return 0;throw e}
        delete pool[next.id];
        if(S.adapter.upload&&prior)S.adapter.upload(t,null);
        const revision=(t.revision||0)+1;
        const old={id:t.id,name:t.name,filter:t.filter,wrap:t.wrap};
        Object.assign(t,next,old,{revision,sourceWidth:w,sourceHeight:h,snapshot:null,encoded:null});
        pool[t.id]=t;
        return 1;
    }
    function call(name,t,args){
        if(name==='.ctor')return make(args);
        if(name==='get_format')return t.format??4;
        if(name==='Reinitialize')return resize(t,args);
        if(!t.data)throw S.exception('Pixel access requires a readable runtime-created Texture2D');
        const [a,b,c,d,e,f]=args;
        if(name==='ReadPixels')return S.targets.read(t,a,b,c);
        if(name==='Apply'){
            if(S.adapter.upload||S.doc.targets){
                let rgba=t.data;
                if(t.float){
                    rgba=t.encoded||(t.encoded=new Uint8Array(t.data.length));
                    for(let i=0;i<rgba.length;i++)rgba[i]=Math.round(clamp(t.data[i])*255);
                }
                if(S.doc.targets)t.snapshot=rgba.slice();
                S.adapter.upload?.(t,rgba);
            }
            if(b){t.data=null;t.encoded=null}
            return;
        }
        if(name==='SetPixel'||name==='GetPixel'||name==='GetPixelBilinear'){
            if((name==='SetPixel'?d:c)||0)throw S.exception('Only mip level zero is accessible');
            if(name==='SetPixel'){
                if(a>=0&&b>=0&&a<t.width&&b<t.height)write(t,(b*t.width+a)*4,c,false);
                return;
            }
            if(name==='GetPixel')return read(t,a,b,false);
            const x=a*t.width,y=b*t.height,i=Math.floor(x),j=Math.floor(y);
            const line=row=>{
                const p=read(t,i,row,false),q=read(t,i+1,row,false);
                return ['r','g','b','a'].map(key=>M.mix(p[key],q[key],x-i));
            };
            const below=line(j),above=line(j+1);
            return color(...below.map((v,k)=>M.mix(v,above[k],y-j)));
        }
        const region=args.length>=4,x=region?a:0,y=region?b:0,w=region?c:t.width,h=region?d:t.height;
        const set=name.startsWith('Set'),raw=name.endsWith('32'),pixels=set?(region?e:a):[];
        if((region?(set?f:e):(set?b:a))||0)throw S.exception('Only mip level zero is accessible');
        if(x<0||y<0||w<0||h<0||x+w>t.width||y+h>t.height||set&&pixels.length<w*h)
            throw S.exception('Invalid pixel rectangle or buffer length');
        for(let row=0;row<h;row++)for(let col=0;col<w;col++){
            if(set)write(t,((row+y)*t.width+x+col)*4,pixels[row*w+col],raw);
            else pixels.push(read(t,col+x,row+y,raw));
        }
        return pixels;
    }
    return {pool,call,destroy};
}
