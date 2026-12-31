function polyDecode(def,decode,native,compact=false) {
    const bytes=decode(def.v),indices=decode(def.i);
    const count=(bytes.length-40)/14,mode=def.mode??0;
    const width=mode===0?3:mode===3?2:mode===4||mode===5?1:0;
    if(!Number.isInteger(count)||count<=0||count>65535||!width||indices.length%(width*2)!==0||!indices.length||mode===4&&indices.length<4)throw Error('Bad mesh record');
    const source=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:new Uint8Array(bytes).buffer;
    const output=new Float32Array(count*8);
    if(native) {
        if(!native.unpack(source,output.buffer))throw Error('Native decoder rejected mesh');
    } else {
        const view=new DataView(source);
        const bounds=[];
        for(let i=0;i<10;i++){
            const f=view.getFloat32(i*4,true);
            if(!Number.isFinite(f)||Math.abs(f)>1e8||(i>=5&&f<0))throw Error('Bad mesh bounds');
            bounds.push(f);
        }
        const u=(offset,c)=>bounds[c]+bounds[c+5]*(view.getUint16(offset,true)/65535);
        const n=offset=>Math.max(-1,view.getInt8(offset)/127);
        for(let i=0;i<count;i++){
            const p=40+i*14,k=i*8;
            output[k]=u(p,0);output[k+1]=u(p+2,1);output[k+2]=-u(p+4,2);
            output[k+3]=n(p+6);output[k+4]=n(p+7);output[k+5]=-n(p+8);
            output[k+6]=u(p+10,3);output[k+7]=u(p+12,4);
        }
    }
    // Static uploads can exceed hundreds of thousands of elements. Keep
    // their native element widths through validation and mesh assembly.
    const ix=compact?new Uint16Array(indices.length/2):new Array(indices.length/2);
    for(let i=0;i<indices.length;i+=2) {
        const j=indices[i]+256*indices[i+1];
        if(j>=count)throw Error('Index outside mesh');
        ix[i/2]=j;
    }
    const result={vertices:compact?output:Array.from(output),indices:ix};
    if(mode)result.mode=mode;
    if(def.uv1!==undefined){
        const data=decode(def.uv1);
        if(data.length!==8*count)throw Error('Bad secondary UV count');
        const view=new DataView(data.buffer,data.byteOffset,data.byteLength),uv=new Float32Array(count*2);
        for(let i=0;i<uv.length;i++){
            uv[i]=view.getFloat32(i*4,true);
            if(!Number.isFinite(uv[i])||Math.abs(uv[i])>1e8)throw Error('Bad secondary UV');
        }
        result.uv1=uv;
    }
    if(def.color32!==undefined){
        const colors=decode(def.color32);
        if(colors.length!==count*4)throw Error('Invalid mesh color stream');
        result.color32=colors;
    }
    if(def.tangent!==undefined){
        const data=decode(def.tangent);
        if(data.length!==count*4)throw Error('Invalid mesh tangent stream');
        const tangent=new Float32Array(data.length);
        const component=k=>Math.max(-1,(data[k]>127?data[k]-256:data[k])/127);
        for(let i=0;i<data.length;i+=4){
            const x=component(i),y=component(i+1),z=component(i+2),w=component(i+3);
            const length=Math.sqrt(x*x+y*y+z*z);
            if(length<.98||length>1.02||Math.abs(w)!==1)throw Error('Invalid mesh tangent basis');
            // Reflected positions reverse cross(N,T). Negate the sign as
            // well so the green channel bends the same way in both spaces.
            tangent[i]=x/length;tangent[i+1]=y/length;tangent[i+2]=-z/length;tangent[i+3]=-w;
        }
        result.tangent=tangent;
    }
    if(def.skin){
        const inverse=def.skin.inverse,raw=decode(def.skin.weights);
        if(!Array.isArray(inverse)||inverse.length<1||inverse.length>255||raw.length!==count*12||
            inverse.some(m=>!Array.isArray(m)||m.length!==16||m.some(x=>!Number.isFinite(x)||Math.abs(x)>1e8)))
            throw Error('Invalid inverse bind matrices or weights');
        const bones=compact?new Uint8Array(count*4):new Array(count*4);
        const weights=compact?new Float64Array(count*4):new Array(count*4);
        for(let i=0;i<raw.length;i+=12){
            let sum=0;
            for(let j=i;j<i+12;j+=3){
                const bone=raw[j],weight=raw[j+1]+256*raw[j+2];
                if(bone>=inverse.length)throw Error('Invalid joint index');
                bones[j/3]=bone;weights[j/3]=weight;sum+=weight;
            }
            if(Math.abs(65535-sum)>3)throw Error('Invalid skin weight sum');
            for(let j=i/3;j<i/3+4;j++)weights[j]/=sum;
        }
        if(def.skin.collapsed)for(const i of def.skin.collapsed){
            if(!Number.isInteger(i)||i<0||i>=count||bones[i*4]!==inverse.length-1||weights[i*4]!==1)
                throw Error('Invalid collapsed vertex');
            result.vertices[i*8]=result.vertices[i*8+1]=result.vertices[i*8+2]=0;
        }
        result.skin={inverse,bones,weights};
    }
    return result;
}

// Build an orthonormal basis from the original UVs when a mapped material
// is assigned at run time. The positions here already use the Lens Z axis.
// The derived bitangent therefore includes its reflection exactly once.
function polyTangents(data,indices,stride=8){
    const count=data.length/stride,axes=new Float32Array(count*6),out=new Float32Array(count*4);
    for(let f=0;f<indices.length;f+=3){
        const a=indices[f]*stride,b=indices[f+1]*stride,c=indices[f+2]*stride;
        const u=data[b+6]-data[a+6],v=data[b+7]-data[a+7],s=data[c+6]-data[a+6],t=data[c+7]-data[a+7];
        const det=u*t-s*v;
        if(Math.abs(det)<1e-12)continue;
        for(let k=0;k<3;k++){
            const p=data[b+k]-data[a+k],q=data[c+k]-data[a+k],x=(p*t-q*v)/det,y=(q*u-p*s)/det;
            for(let j=f;j<f+3;j++){
                const d=indices[j]*6+k;axes[d]+=x;axes[d+3]+=y;
            }
        }
    }
    for(let i=0;i<count;i++){
        const p=i*stride+3,d=i*6;
        let a=data[p],b=data[p+1],c=data[p+2],m=Math.sqrt(a*a+b*b+c*c);
        if(m>1e-8){a/=m;b/=m;c/=m}else{a=b=0;c=1}
        const along=a*axes[d]+b*axes[d+1]+c*axes[d+2];
        let x=axes[d]-a*along,y=axes[d+1]-b*along,z=axes[d+2]-c*along;
        m=Math.sqrt(x*x+y*y+z*z);
        if(!(m>1e-8)){
            if(Math.abs(b)<.95){x=c;y=0;z=-a}else{x=0;y=-c;z=b}
            m=Math.sqrt(x*x+y*y+z*z);
        }
        out[i*4]=x/m;out[i*4+1]=y/m;out[i*4+2]=z/m;
        const sign=(b*z-c*y)*axes[d+3]+(c*x-a*z)*axes[d+4]+(a*y-b*x)*axes[d+5];
        out[i*4+3]=sign>0?1:-1;
    }
    return out;
}
