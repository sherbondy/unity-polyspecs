// Recover the exact bytes that Unity exposes before allocating the Mesh.
// A basis is a read-only drawing asset. Never read from an edited instance.
function polyMeshResiduals(source,bytes,draw,decode){
    const {n,layout,flags,parts,basis}=source;
    function check(ok){if(!ok)throw Error('Invalid editable mesh residuals')}
    check(Number.isInteger(n)&&n>0&&n<=262144&&typeof basis==='string'&&
        Number.isInteger(flags)&&flags>=0&&flags<4096&&Array.isArray(layout)&&
        Array.isArray(parts)&&parts.length<=1024);
    let count=0;
    for(const part of parts){
        check(Array.isArray(part)&&Number.isInteger(part[0])&&part[0]>=0);
        count+=part[0];
        check(count<=1572864);
    }
    const widths=[flags&2048?0:3,flags&1?3:0,flags&2?4:0,flags&4?4:0];
    for(let j=0;j<8;j++){
        if(!(flags&(8<<j))){widths.push(0);continue}
        const size=layout.find(d=>d[0]===4+j)?.[2];
        check(Number.isInteger(size)&&size>=1&&size<=4);
        widths.push(Math.max(2,size));
    }
    const length=n*widths.reduce((x,y)=>x+y,0)+count;
    let vertices,indices;
    if(basis){
        check(draw&&(typeof draw.v==='string'||draw.v instanceof Uint8Array)&&
            (typeof draw.i==='string'||draw.i instanceof Uint8Array)&&n<=65535);
        const v=decode(draw.v),ix=decode(draw.i);
        check(v.length===40+14*n&&ix.length===2*count);
        vertices=new DataView(v.buffer,v.byteOffset,v.byteLength);
        indices=new DataView(ix.buffer,ix.byteOffset,ix.byteLength);
    }
    const output=new Uint8Array(length*4);
    const raw=new DataView(output.buffer);
    const tmp=new Float32Array(1),bits=new Uint32Array(tmp.buffer);
    let p=0,start=0;
    widths.push(1);
    for(let ch=0;ch<widths.length;ch++){
        const width=widths[ch],rows=ch===12?count:n;
        for(let axis=0;axis<width;axis++){
            const mask=bytes[p++];
            check(mask>=0&&mask<16);
            const offsets=[];
            for(let k=0;k<4;k++){
                const present=mask&(1<<k);
                offsets.push(present?p:-1);
                if(present)p+=rows;
            }
            check(p<=bytes.length);
            const [a,b,c,d]=offsets;
            const xyz=ch===0,uv=ch===4&&axis<2,vector=vertices&&(xyz||uv);
            const slot=xyz?axis:3+axis;
            const lo=vector?vertices.getFloat32(4*slot,true):0;
            const range=vector?vertices.getFloat32(20+4*slot,true):0;
            const offset=40+(xyz?0:10)+2*axis;
            let last=0;
            for(let i=0;i<rows;i++){
                const folded=(a<0?0:bytes[a+i])|(b<0?0:bytes[b+i]<<8)|
                    (c<0?0:bytes[c+i]<<16)|(d<0?0:bytes[d+i]<<24);
                const error=(folded>>>1)^-(folded&1);
                if(vector){
                    tmp[0]=lo+range*(vertices.getUint16(offset+14*i,true)/65536);
                    last=bits[0];
                }else if(vertices&&ch===1){
                    tmp[0]=vertices.getInt8(46+axis+14*i)/127;
                    last=bits[0];
                }else if(vertices&&ch===12)last=indices.getUint16(2*i,true);
                last=(last+error)>>>0;
                raw.setUint32(4*(start+width*i+axis),last,true);
            }
        }
        start+=width*rows;
    }
    check(start===length&&p===bytes.length);
    return output;
}
