// Lens supplies a clock and a texture for a downloaded movie. Read the
// MP4 track headers to recover sample counts, rates and pixel aspect. This
// walk is shallow and never expands a sample table into individual frames.
function polyMovieData(bytes) {
    if (!bytes || bytes.length < 8) return null;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let budget=32768;
    const u16=i=>view.getUint16(i),u32=i=>view.getUint32(i);
    const wide=i=>u32(i)*4294967296+u32(i+4);
    const tag=i=>String.fromCharCode(bytes[i],bytes[i+1],bytes[i+2],bytes[i+3]);
    function boxes(start,end,visit){
        for(let i=start;i+8<=end;){
            if(--budget<0)throw Error('Movie index is too large');
            const type=tag(i+4),small=u32(i),head=small===1?16:8;
            if(i+head>end)throw Error('Invalid header');
            const size=small===1?wide(i+8):small||end-i;
            if(size<head||size>end-i)throw Error('Invalid box size');
            visit(type,i+head,i+size);
            i+=size;
        }
    }
    let movie=null;
    const audio=[];
    function track(type,at,end){
        if(type!=='trak')return;
        let handler='',rate=0,ticks=0,frames=0,language='',entry=0,limit=0;
        function index(type,p,q){
            if(type==='stsd'&&q-p>=16){
                boxes(p+8,q,(codec,body,tail)=>{
                    if(!entry){entry=body;limit=tail}
                });
            }else if(type==='stsz'&&q-p>=12)frames=u32(p+8);
            else if(type==='stts'&&q-p>=8){
                const count=u32(p+4);
                if(count>(q-p-8)/8||count>262144)throw Error('Invalid timing table');
                let samples=0,duration=0;
                for(let i=p+8;i<p+8+8*count;i+=8){
                    samples+=u32(i);duration+=u32(i)*u32(i+4);
                }
                if(duration>0&&Number.isSafeInteger(duration)){frames=samples;ticks=duration}
            }
        }
        function media(type,p,q){
            if(type==='hdlr'&&q-p>=12)handler=tag(p+8);
            if(type==='mdhd'){
                const long=bytes[p]===1;
                const offset=p+(long?20:12);
                if(offset+(long?14:10)>q)return;
                rate=u32(offset);
                ticks=long?wide(offset+4):u32(offset+4);
                const packed=u16(offset+(long?12:8));
                const code=String.fromCharCode(96+((packed>>10)&31),96+((packed>>5)&31),96+(packed&31));
                if(/^[a-z]{3}$/.test(code))language=code;
            }
            if(type==='minf')boxes(p,q,(name,body,tail)=>{
                if(name==='stbl')boxes(body,tail,index);
            });
        }
        boxes(at,end,(name,p,q)=>{if(name==='mdia')boxes(p,q,media)});
        if(!entry)return;
        if(handler==='soun'&&limit-entry>=28&&audio.length<64)
            audio.push({channels:u16(entry+16),rate:u16(entry+24)||rate,language});
        if(movie||handler!=='vide'||limit-entry<78||!rate||!frames||!ticks)return;
        const width=u16(entry+24),height=u16(entry+26),length=ticks/rate;
        if(!width||!height||!Number.isSafeInteger(frames)||frames>4294967295||
           !Number.isSafeInteger(ticks)||length<=0||frames/length>1000)return;
        let numerator=1,denominator=1;
        boxes(entry+78,limit,(name,p,q)=>{
            if(name==='pasp'&&q-p>=8&&u32(p)&&u32(p+4)){
                numerator=u32(p);denominator=u32(p+4);
            }
        });
        movie={width,height,length,frameCount:frames,frameRate:frames/length,
            pixelAspectRatioNumerator:numerator,pixelAspectRatioDenominator:denominator,
            audio,embeddedAudio:true};
    }
    try{
        boxes(0,bytes.length,(name,p,q)=>{if(name==='moov')boxes(p,q,track)});
        return movie;
    }catch{return null}
}
