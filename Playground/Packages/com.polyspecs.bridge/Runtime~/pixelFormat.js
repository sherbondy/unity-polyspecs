// CPU texture layout, in Unity's bottom-left origin and little-endian
// element order. Display conversion to RGBA8 happens only on upload.
function polyPixelFormat(M,S){
    const {color,clamp,half,unhalf}=M;
    const fail=message=>{throw S.exception(message)};
    // Bytes per pixel (or 4 by 4 block), linear/sRGB GraphicsFormat.
    const formats={1:[1,54],2:[2,67],3:[3,7,3],4:[4,8,4],5:[4,88,87],7:[2,69],9:[2,21],
        10:[8,97,96],12:[16,101,100],13:[2,66],14:[4,59,57],15:[2,45],16:[4,46],
        17:[8,48],18:[4,49],19:[8,50],20:[16,52],22:[4,73],26:[8,102],27:[16,104],
        62:[2,6,2],63:[1,5,1],72:[4,22],73:[6,23],74:[8,24],
        75:[1,9],76:[2,10],77:[3,11],78:[4,12],79:[2,25],80:[4,26],81:[6,27],82:[8,28]};
    const compressed=f=>f===10||f===12||f===26||f===27;
    const formatOf=(g)=>{
        for(const key in formats){
            const [,linear,srgb]=formats[key];
            if(g===linear||g===srgb&&g!==undefined)return [+key,g===srgb];
        }
        fail('Unsupported texture GraphicsFormat '+g);
    };
    function plan(w,h,f,levels,sRGB=true){
        if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096)
            fail('Texture2D allocation requires positive dimensions up to 4096');
        const fmt=formats[f];
        if(!fmt)fail('Unsupported procedural pixel format '+f);
        const [stride,linear,srgb]=fmt;
        const full=Math.floor(Math.log2(Math.max(w,h)))+1;
        const count=levels===-1?full:levels;
        if(!Number.isInteger(count)||count<1||count>full)fail('Invalid mip level count '+levels);
        const levelsInfo=[];
        let size=0;
        for(let i=0;i<count;i++){
            const width=Math.max(1,w>>i),height=Math.max(1,h>>i);
            const length=stride*(compressed(f)?Math.ceil(width/4)*Math.ceil(height/4):width*height);
            levelsInfo.push({width,height,length,offset:size});
            size+=length;
        }
        return {stride,format:f,bytes:size,levels:levelsInfo,mipmapCount:count,sRGB:!!sRGB,
            graphicsFormat:sRGB&&srgb!==undefined?srgb:linear,float:f>=15&&f<=20||f===22};
    }
    const q8=x=>Math.round(Math.fround(clamp(x)*255));
    const q16=x=>Math.round(Math.fround(clamp(x)*65535));
    const rgb565=x=>color((x>>11)/31,((x>>5)&63)/63,(x&31)/31,1);
    function block(t,level,i){
        const bytes=t.data,view=t.view,f=t.format;
        const x=i%level.width,y=Math.floor(i/level.width)%level.height;
        const z=Math.floor(i/(level.width*level.height));
        const at=level.offset+(((y>>2)+z*Math.ceil(level.height/4))*Math.ceil(level.width/4)+(x>>2))*t.stride;
        const p=((y&3)<<2)+(x&3);
        function alpha(idx){
            const a=bytes[idx],b=bytes[idx+1],pos=p*3,k=idx+2+(pos>>3);
            const z=((bytes[k]|bytes[k+1]<<8)>>(pos&7))&7;
            if(z<=1)return (z?b:a)/255;
            if(a>b)return ((8-z)*a+(z-1)*b)/(7*255);
            return z>=6?z-6:((6-z)*a+(z-1)*b)/(5*255);
        }
        if(f===26||f===27)return color(alpha(at),f===26?1:alpha(at+8),1,1);
        const base=at+(f===12?8:0),a=view.getUint16(base,true),b=view.getUint16(base+2,true);
        const c=rgb565(a),d=rgb565(b),k=(view.getUint32(base+4,true)>>>(p*2))&3;
        if(k===3&&f===10&&a<=b)return color(0,0,0,0);
        const u=k<2?k:f===10&&a<=b?.5:(k-1)/3;
        return color(M.mix(c.r,d.r,u),M.mix(c.g,d.g,u),M.mix(c.b,d.b,u),f===12?alpha(at):1);
    }
    function read(t,l,i){
        const f=t.format,b=t.data,d=t.view,o=l.offset+i*t.stride;
        const word=()=>d.getUint16(o,true);
        switch(f){
            case 1:return color(1,1,1,b[o]/255);
            case 2:{const v=word();return color((v>>8&15)/15,(v>>4&15)/15,(v&15)/15,(v>>12)/15)}
            case 3:case 4:return color(b[o]/255,b[o+1]/255,b[o+2]/255,f===3?1:b[o+3]/255);
            case 5:return color(b[o+1]/255,b[o+2]/255,b[o+3]/255,b[o]/255);
            case 7:return rgb565(word());
            case 9:return color(word()/65535,1,1,1);
            case 10:case 12:case 26:case 27:return block(t,l,i);
            case 13:{const v=word();return color((v>>12)/15,(v>>8&15)/15,(v>>4&15)/15,(v&15)/15)}
            case 14:return color(b[o+2]/255,b[o+1]/255,b[o]/255,b[o+3]/255);
            case 15:case 16:case 17:
                return color(unhalf(word()),f>15?unhalf(d.getUint16(o+2,true)):1,
                    f>16?unhalf(d.getUint16(o+4,true)):1,f>16?unhalf(d.getUint16(o+6,true)):1);
            case 18:case 19:case 20:
                return color(d.getFloat32(o,true),f>18?d.getFloat32(o+4,true):1,
                    f>19?d.getFloat32(o+8,true):1,f>19?d.getFloat32(o+12,true):1);
            case 22:{
                const v=d.getUint32(o,true),k=2**((v>>>27)-24);
                return color((v&511)*k,((v>>>9)&511)*k,((v>>>18)&511)*k,1);
            }
            case 62:case 63:return color(b[o]/255,f===62?b[o+1]/255:1,1,1);
            case 72:case 73:case 74:
                return color(word()/65535,d.getUint16(o+2,true)/65535,
                    f>72?d.getUint16(o+4,true)/65535:1,f>73?d.getUint16(o+6,true)/65535:1);
            default:{
                const n=(f-75)%4+1;
                const v=i=>i>=n?1:Math.max(-1,f<79?d.getInt8(o+i)/127:d.getInt16(o+i*2,true)/32767);
                return color(v(0),v(1),v(2),v(3));
            }
        }
    }
    function write(t,l,i,r,g,b,a,rendered=false){
        const f=t.format,bytes=t.data,d=t.view,o=l.offset+i*t.stride;
        const word=v=>d.setUint16(o,v,true);
        const q4=x=>Math.round(Math.fround(clamp(x)*15));
        switch(f){
            case 1:bytes[o]=q8(a);return;
            case 2:return word(q4(a)<<12|q4(r)<<8|q4(g)<<4|q4(b));
            case 3:case 4:bytes[o]=q8(r);bytes[o+1]=q8(g);bytes[o+2]=q8(b);if(f===4)bytes[o+3]=q8(a);return;
            case 5:bytes[o]=q8(a);bytes[o+1]=q8(r);bytes[o+2]=q8(g);bytes[o+3]=q8(b);return;
            case 7:return word(Math.round(Math.fround(clamp(r)*31))<<11|Math.round(Math.fround(clamp(g)*63))<<5|Math.round(Math.fround(clamp(b)*31)));
            case 9:return word(q16(r));
            case 10:case 12:case 26:case 27:fail('Write block-compressed texture data using raw pixel blocks');break;
            case 13:return word(q4(r)<<12|q4(g)<<8|q4(b)<<4|q4(a));
            case 14:bytes[o]=q8(b);bytes[o+1]=q8(g);bytes[o+2]=q8(r);bytes[o+3]=q8(a);return;
            case 15:case 16:case 17:
                word(half(r,false,rendered));
                if(f>15)d.setUint16(o+2,half(g,false,rendered),true);
                if(f>16){d.setUint16(o+4,half(b,false,rendered),true);d.setUint16(o+6,half(a,false,rendered),true)}
                return;
            case 18:case 19:case 20:
                d.setFloat32(o,r,true);
                if(f>18)d.setFloat32(o+4,g,true);
                if(f>19){d.setFloat32(o+8,b,true);d.setFloat32(o+12,a,true)}
                return;
            case 22:{
                const c=[r,g,b].map(x=>clamp(x,0,65408)),max=Math.max(...c);
                let exp=Math.max(0,16+Math.floor(Math.log2(max))),k=2**(24-exp);
                if(Math.round(max*k)>511&&exp<31){exp++;k*=.5}
                d.setUint32(o,exp<<27|Math.round(c[2]*k)<<18|Math.round(c[1]*k)<<9|Math.round(c[0]*k),true);
                return;
            }
            case 62:case 63:bytes[o]=q8(r);if(f===62)bytes[o+1]=q8(g);return;
            case 72:case 73:case 74:
                word(q16(r));d.setUint16(o+2,q16(g),true);
                if(f>72)d.setUint16(o+4,q16(b),true);
                if(f>73)d.setUint16(o+6,q16(a),true);
                return;
            default:{
                const n=(f-75)%4+1;
                const values=[r,g,b,a];
                for(let j=0;j<n;j++){
                    const v=clamp(values[j],-1,1);
                    if(f<79)d.setInt8(o+j,Math.round(v*127));
                    else d.setInt16(o+2*j,Math.round(v*32767),true);
                }
            }
        }
    }
    function supports(id,graphics=false,writable=false){
        if(!Number.isInteger(id))return false;
        if(!graphics)return !!formats[id]&&!(writable&&compressed(id));
        return Object.keys(formats).some(k=>{
            const [,linear,srgb]=formats[k];
            return (id===linear||id===srgb)&&!(writable&&compressed(+k));
        });
    }
    // A render target can move between a shader, a CPU texture transfer
    // and a readback. All three use the same storage IDs and element sizes.
    const graphics={4:14,8:1,57:14,59:1,52:2,48:3,49:4,50:5,46:6,45:7,5:8,6:9,41:10,44:11,37:12,40:13,21:15,22:16,24:17};
    const texture=[0,4,20,17,18,19,16,15,63,62,0,0,0,0,4,9,72,74];
    const strides=[0,4,16,8,4,8,4,2,1,2,4,16,4,16,4,2,4,8];
    function resource(bytes,id){
        return {data:bytes,stride:strides[id],format:texture[id],view:new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
    }
    function readTarget(src,t,sx,sy,x,y,w,h){
        if(!src.computePixels||!texture[src.computeId])return false;
        const obj=resource(src.computePixels,src.computeId),l={offset:0,width:src.width,height:src.height};
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
            const c=read(obj,l,(sy+j)*src.width+sx+i);
            write(t,t.levels[0],(y+j)*t.levels[0].width+x+i,c.r,c.g,c.b,c.a);
        }
        return true;
    }
    const address=(x,n,mode)=>{
        if(mode===0)return (x%n+n)%n;
        if(mode===2){
            const j=(x%(n*2)+2*n)%(2*n);
            return j<n?j:n*2-1-j;
        }
        return clamp(mode===3&&x<0?-x-1:x,0,n-1);
    };
    return {read,write,plan,formatOf,compressed,q8,supports,unhalf,half,address,
        readTarget,storage:{graphics,texture,strides,resource}};
}
