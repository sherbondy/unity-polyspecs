function polyDecode(def,decode,native) {
    const bytes=decode(def.v),indices=decode(def.i);
    const count=(bytes.length-40)/14;
    if(!Number.isInteger(count)||count<=0||count>65535||indices.length%6!==0||!indices.length)throw Error('Bad mesh record');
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
    const ix=[];
    for(let i=0;i<indices.length;i+=2) {
        const j=indices[i]+256*indices[i+1];
        if(j>=count)throw Error('Index outside mesh');
        ix.push(j);
    }
    const result={vertices:Array.from(output),indices:ix};
    if(def.skin){
        const inverse=def.skin.inverse,raw=decode(def.skin.weights);
        if(!Array.isArray(inverse)||inverse.length<1||inverse.length>255||raw.length!==count*12||
            inverse.some(m=>!Array.isArray(m)||m.length!==16||m.some(x=>!Number.isFinite(x)||Math.abs(x)>1e8)))
            throw Error('Invalid inverse bind matrices or weights');
        const bones=[],weights=[];
        for(let i=0;i<raw.length;i+=12){
            let sum=0;
            for(let j=i;j<i+12;j+=3){
                const bone=raw[j],weight=raw[j+1]+256*raw[j+2];
                if(bone>=inverse.length)throw Error('Invalid joint index');
                bones.push(bone);weights.push(weight);sum+=weight;
            }
            if(Math.abs(65535-sum)>3)throw Error('Invalid skin weight sum');
            for(let j=weights.length-4;j<weights.length;j++)weights[j]/=sum;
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
