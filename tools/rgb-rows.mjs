// The 96 × 64 or 64 × 64 color target often has identical scanlines. The first
// 128 hex digits index 64 rows, bottom first. Each subsequent row is
// a sequence of (count, red, green, blue) bytes. Reject malformed data.
export function unpackRGB(data,width=96){
    if(width!==96&&width!==64)throw Error('Invalid target width');
    if(typeof data!=='string'||data.length>50000||!/^[a-f0-9|]+$/.test(data))
        throw Error('Invalid pixel recording');
    const [order,...lines]=data.split('|');
    if(order.length!==128||!lines.length||lines.length>64)throw Error('Invalid row table');
    const rows=lines.map(line=>{
        if(!line.length||line.length%8!==0||line.length>width*8)throw Error('Invalid scanline');
        const row=new Uint8Array(width*3);
        let offset=0;
        for(let j=0;j<line.length;j+=8){
            const count=parseInt(line.slice(j,j+2),16),rgb=parseInt(line.slice(j+2,j+8),16);
            if(!count||offset+count*3>row.length)throw Error('Invalid run');
            for(let n=0;n<count;n++){
                row[offset++]=rgb>>16;
                row[offset++]=rgb>>8;
                row[offset++]=rgb;
            }
        }
        if(offset!==row.length)throw Error('Incomplete row');
        return row;
    });
    const bytes=new Uint8Array(width*64*3);
    const used=new Set();
    for(let i=0;i<64;i++){
        const index=parseInt(order.slice(i*2,i*2+2),16);
        if(index>=rows.length)throw Error('Unknown scanline');
        used.add(index);
        bytes.set(rows[index],i*width*3);
    }
    if(used.size!==rows.length)throw Error('Unexpected scanline');
    return bytes;
}
