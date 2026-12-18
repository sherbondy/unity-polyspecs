// Read-only reconstruction of MeshCooker output. Do this once per asset,
// before the same topology and triangle checks used for a plain collider.
function polySurfaceArchive(row,doc,decode){
    function check(ok){if(!ok)throw Error('Invalid mesh collider archive')}
    check(row&&(typeof row.body==='string'||row.body instanceof Uint8Array)&&row.body.length<20000000);
    const bytes=decode(row.body);
    check(bytes.length>=20);
    const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const flags=header.getUint32(4,true),n=header.getUint32(8,true);
    const faces=header.getUint32(12,true),length=header.getUint32(16,true);
    check(header.getUint32(0,true)===0x31534d50&&flags<16&&n>=3&&n<=131072&&
        faces>=1&&faces<=131072&&length>=1&&length<=2*faces&&(!(flags&1)||faces<=2048));
    const wide=!!(flags&8),stride=(wide?12:6)+(flags&1?0:4);
    const xyz=n*12,uv=(flags&2?8*n:0)+(flags&4?8*n:0);
    const base=20+xyz+uv,offset=base+32*length;
    const shared=row.source!=null,prefix=shared?20:base;
    check(bytes.length===prefix+faces*stride);
    const out=new Uint8Array(offset+faces*stride);
    out.set(bytes.subarray(0,prefix));
    if(shared){
        const {source,skip}=row;
        check(!(flags&1)&&Number.isInteger(source)&&source>=0&&Number.isInteger(skip)&&skip>=0&&skip<=44*n&&skip%(4*n)===0);
        const mesh=doc.mutableMeshes?.[source];
        check(mesh&&mesh.n===n&&!(mesh.flags&2048)&&(typeof mesh.bytes==='string'||mesh.bytes instanceof Uint8Array));
        let raw=decode(mesh.bytes);
        if(mesh.basis!=null){
            check(typeof polyMeshResiduals==='function');
            raw=polyMeshResiduals(mesh,raw,doc.meshes?.[mesh.basis],decode);
        }
        check(xyz+skip+uv<=raw.length);
        out.set(raw.subarray(0,xyz),20);
        if(uv)out.set(raw.subarray(xyz+skip,xyz+skip+uv),20+xyz);
    }
    let p=prefix;
    for(let k=0;k<stride;k++)
        for(let i=offset+k;i<out.length;i+=stride)out[i]=bytes[p++];
    const view=new DataView(out.buffer);
    let index=0;
    function build(first,count){
        check(index<length);
        const pos=base+32*index++;
        if(count<=8){
            let x0=Infinity,y0=x0,z0=x0,x1=-x0,y1=x1,z1=x1;
            for(let i=first;i<first+count;i++){
                let a=offset+stride*i;
                for(let j=0;j<3;j++){
                    const id=wide?view.getUint32(a,true):view.getUint16(a,true);
                    check(id<n);
                    a+=wide?4:2;
                    const q=20+12*id;
                    const x=view.getFloat32(q,true),y=view.getFloat32(q+4,true),z=view.getFloat32(q+8,true);
                    if(x<x0)x0=x;if(x>x1)x1=x;
                    if(y<y0)y0=y;if(y>y1)y1=y;
                    if(z<z0)z0=z;if(z>z1)z1=z;
                }
            }
            view.setFloat32(pos,x0,true);view.setFloat32(pos+4,y0,true);view.setFloat32(pos+8,z0,true);
            view.setFloat32(pos+12,x1,true);view.setFloat32(pos+16,y1,true);view.setFloat32(pos+20,z1,true);
            view.setUint32(pos+24,first,true);view.setUint32(pos+28,count,true);
        }else{
            const half=count>>1;
            const left=build(first,half);
            view.setUint32(pos+24,index,true);
            const right=build(first+half,count-half);
            for(let i=0;i<24;i+=4){
                const a=view.getFloat32(left+i,true),b=view.getFloat32(right+i,true);
                view.setFloat32(pos+i,i<12?Math.min(a,b):Math.max(a,b),true);
            }
        }
        return pos;
    }
    build(0,faces);
    check(index===length);
    return out;
}
