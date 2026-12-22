// The Editor samples the installed public math.hash overload only when a
// program needs it. Rows consist of a bias followed by coefficients in field
// order. Each output is computed in Z/(2^32), including signed GetHashCode.
function polyNumericHashes(tables,N){
    const {build,layout,at,asWord}=N;
    const view=new DataView(new ArrayBuffer(8));
    // Use the same CLR default on NaN-canonicalizing double stores.
    view.setFloat64(0,(-NaN),true);
    const losesSign=view.getUint32(4,true)===0x7ff80000;
    function packed(n,kind){
        if(kind==='float')return asWord(n);
        if(kind==='double'){
            view.setFloat64(0,n,true);
            const lo=view.getUint32(0,true),hi=view.getUint32(4,true);
            return losesSign&&lo===0&&hi===0x7ff80000?0xfff80000:lo^hi;
        }
        return n|0;
    }
    return function hash(type,a,out,wide=false){
        const rows=tables[type+(wide?'Wide':'')];
        if(!rows)throw Error('Missing '+type+' hash data');
        const sum=rows[0].slice();
        let offset=1;
        function capture(value,kind){
            const d=layout(kind);
            for(let j=0;j<d.cols;j++)for(let i=0;i<d.rows;i++){
                const n=packed(at(value,i,j),d.kind),coeff=rows[offset++];
                for(let k=0;k<sum.length;k++)sum[k]+=Math.imul(n,coeff[k]);
            }
        }
        switch(type){
            case 'quaternion':capture(a.value,'float4');break;
            case 'RigidTransform':capture(a.rot.value,'float4');capture(a.pos,'float3');break;
            case 'AffineTransform':capture(a.rs,'float3x3');capture(a.t,'float3');break;
            default:capture(a,type);
        }
        if(offset!==rows.length)throw Error('Unexpected '+type+' hash layout');
        return build(out,i=>sum[i]);
    };
}
