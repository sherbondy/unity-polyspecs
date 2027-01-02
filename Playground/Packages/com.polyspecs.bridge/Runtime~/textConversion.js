// The CLR APIs expose UTF-16 code units. Encoder and Decoder retain a
// partial surrogate or byte sequence across calls, including short reads
// made through user Stream subclasses. Counts never commit converter state.
function polyTextConversion(S){
    const codec=polyByteText(S),cache=new Map();
    const pages={
        'utf-8':[65001,'Unicode (UTF-8)',[239,187,191]],
        'utf-16':[1200,'Unicode',[255,254]],
        'utf-16BE':[1201,'Unicode (Big-Endian)',[254,255]],
        'utf-32':[12000,'Unicode (UTF-32)',[255,254,0,0]],
        'utf-32BE':[12001,'Unicode (UTF-32 Big-Endian)',[0,0,254,255]],
        'us-ascii':[20127,'US-ASCII',[]],
        'iso-8859-1':[28591,'28591',[]]
    };
    const ns='System.Text.',arg='ArgumentException',nil='ArgumentNullException',range='ArgumentOutOfRangeException';
    function fail(type,text){throw S.exception(text,'System.'+type)}
    function required(value){if(value==null)fail(nil,'Missing text or buffer');return value}
    function bound(n){if(!Number.isSafeInteger(n)||n<0||n>2147483647)fail(range,'Invalid count');return n}
    const defaults=new Map();
    const fit=new Map();
    const pairs=S.doc.latin1BestFit||'';
    for(let i=0;i<pairs.length;i+=2)fit.set(pairs.charCodeAt(i),pairs.charCodeAt(i+1));
    function fallback(encoder,strict=false,replace='?',shared=false,best=false){
        const side=encoder?'Encoder':'Decoder';
        const type=best?'Internal'+side+'BestFitFallback':side+(strict?'Exception':'Replacement')+'Fallback';
        if(shared&&defaults.has(type))return defaults.get(type);
        if(!strict)for(const c of required(replace)){
            if(c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff)
                fail(arg,'Invalid replacement string');
        }
        const result={$type:ns+type,$codec:true,strict:!!strict,best,replace:strict?'':replace};
        if(shared)defaults.set(type,result);
        return result;
    }
    function policyHash(p){
        if(p.strict)return p.$type===ns+'EncoderExceptionFallback'?654:879;
        return p.best?28591:S.boxes.hash(p.replace);
    }
    const same=(a,b)=>a.$type===b?.$type&&a.replace===b.replace;
    function create(key,bom=true,strict=false,tag='Encoding'){
        const webName=codec.charset(required(key)),small=pages[webName][0]===20127||pages[webName][0]===28591;
        if(tag==='Encoding')tag=webName.startsWith('utf-16')?'UnicodeEncoding':webName.startsWith('utf-32')?'UTF32Encoding':
            webName==='utf-8'?'UTF8Encoding':webName==='us-ascii'?'ASCIIEncoding':'Latin1Encoding';
        const best=webName==='iso-8859-1',replacement=small?'?':'\ufffd';
        return {$type:ns+tag,$codec:true,webName,bom:!!bom,readOnly:true,
            encode:fallback(true,strict,replacement,small,best),decode:fallback(false,strict,replacement,small,best)};
    }
    function cached(key){
        const charset=codec.charset(required(key));
        if(!cache.has(charset))cache.set(charset,create(charset));
        return cache.get(charset);
    }
    const tag=(a,bytes)=>S.boxes.tag(a,bytes?'System.Byte[]':'System.Char[]');
    function asString(values){
        let s='';
        for(let i=0;i<values.length;i+=2048)s+=String.fromCharCode(...values.slice(i,i+2048));
        return s;
    }
    function interval(x,from,n){
        required(x);bound(from);bound(n);
        if(from>x.length-n)fail(range,'Input range exceeds the source');
        const source=x.values&&x.$struct?x.values:x,start=from+(x.$struct?x.first:0);
        if(n>16777216)fail('OutOfMemoryException','Conversion exceeds 16 MiB');
        return typeof source==='string'?Array.from({length:n},(_,i)=>source.charCodeAt(start+i)):
            Array.from(source.slice(start,start+n));
    }
    function pointer(p,n,chars){
        if(!p)fail(nil,'Missing storage address');
        const data=S.pointers.bytes(p,bound(n)*(chars?2:1));
        return Array.from(chars?new Uint16Array(data.buffer):data);
    }
    function save(target,mode,from,bytes,out){
        if(mode==='pointer'){
            if(!target)fail(nil,'Missing destination');
            const raw=bytes?Uint8Array.from(out):new Uint8Array(Uint16Array.from(out).buffer);
            S.pointers.transfer(target,raw,true);return;
        }
        required(target);bound(from);
        if(from>target.length-out.length)fail(arg,'Destination buffer is too short');
        const data=mode==='span'?target.values:target,pos=mode==='span'?target.first:from;
        for(let i=0;i<out.length;i++)data[pos+i]=out[i];
    }
    const high=n=>n>=0xd800&&n<=0xdbff,low=n=>n>=0xdc00&&n<=0xdfff;
    function run(enc,encoding,raw,pending,flush,max,policy){
        const kind=enc.webName,be=kind.endsWith('BE'),utf8=kind==='utf-8',
            wide=kind.startsWith('utf-32'),single=kind==='us-ascii'||kind==='iso-8859-1';
        const src=pending.length?pending.concat(raw):raw,out=[];
        const word=i=>be?(src[i]<<8|src[i+1]):(src[i+1]<<8|src[i]);
        function w(n){if(be)out.push(n>>8&255,n&255);else out.push(n&255,n>>8&255)}
        function emit(n){
            if(!encoding){
                if(n<=65535)out.push(n);
                else out.push(0xd800+((n-65536)>>10),0xdc00+(n&1023));
            }else if(single)out.push(n);
            else if(utf8){
                if(n<128)out.push(n);
                else if(n<2048)out.push(192|n>>6,128|n&63);
                else if(n<65536)out.push(224|n>>12,128|n>>6&63,128|n&63);
                else out.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|n&63);
            }else if(wide){w(be?n>>16:n);w(be?n:n>>16)}
            else if(n<=65535)w(n);
            else{w(0xd800+((n-65536)>>10));w(0xdc00+(n&1023))}
        }
        function invalid(){
            if(policy.strict)fail(encoding?'Text.EncoderFallbackException':'Text.DecoderFallbackException','Invalid '+kind+' sequence');
            for(const ch of policy.replace){
                const n=ch.codePointAt(0);
                if(encoding&&single&&n>(kind==='us-ascii'?127:255))fail(arg,'Recursive replacement fallback');
                emit(n);
            }
        }
        let i=0,hold=[];
        while(i<src.length){
            const before=out.length,start=i;
            let n=src[i++],bad=false;
            if(single){
                if(encoding&&policy.best&&n>255)n=fit.get(n)??63;
                bad=n>(kind==='us-ascii'?127:255);
            }else if(encoding){
                if(high(n)){
                    if(i===src.length&&!flush){hold=src.slice(start);i=src.length;break}
                    if(low(src[i]))n=65536+((n-0xd800)<<10)+(src[i++]-0xdc00);
                    else bad=true;
                }else bad=low(n);
            }else if(utf8){
                if(n>=128){
                    const n0=n,left=n>=194&&n<=223?1:n>=224&&n<=239?2:n>=240&&n<=244?3:0;
                    n&=63>>left;bad=!left;
                    for(let j=0;j<left;j++){
                        if(i===src.length&&!flush){hold=src.slice(start);break}
                        const next=src[i];
                        if((next&192)!==128){bad=true;break}
                        i++;
                        if(!j&&(n0===224&&next<160||n0===237&&next>=160||n0===240&&next<144||n0===244&&next>=144)){bad=true;break}
                        n=n*64+(next&63);
                    }
                    if(hold.length)break;
                }
            }else{
                i=start;
                if(src.length-i<(wide?4:2)){
                    if(!flush){hold=src.slice(start);i=src.length;break}
                    i=src.length;bad=true;
                }else{
                    n=word(i);i+=2;
                    if(wide){
                        const r=word(i);i+=2;
                        n=be?n*65536+r:r*65536+n;
                        bad=n>0x10ffff||high(n)||low(n);
                    }else if(high(n)){
                        if(i+2>src.length&&!flush){hold=src.slice(start);i=src.length;break}
                        if(i+2<=src.length&&low(word(i))){n=65536+((n-0xd800)<<10)+word(i)-0xdc00;i+=2}
                        else bad=true;
                    }else bad=low(n);
                }
            }
            if(bad)invalid();else emit(n);
            if(out.length>max){
                out.length=before;i=start;
                if(i<pending.length)hold=pending.slice(i);
                break;
            }
            if(out.length>16777216)fail('OutOfMemoryException','Conversion exceeds 16 MiB');
        }
        return {out,used:Math.max(0,i-pending.length),hold};
    }
    function transform(type,op,x,args,mode){
        const streaming=!!x.encoding,enc=x.encoding||x;
        const writing=streaming?x.encoder:op==='GetBytes'||op==='GetByteCount';
        const policy=streaming?x.fallback:writing?enc.encode:enc.decode;
        const count=op.endsWith('Count'),convert=op==='Convert';
        const [a,b,c,d,e,f,g]=args;
        let input,dst,at=0,cap=Infinity,flush=!streaming;
        if(mode==='pointer'){
            input=pointer(a,b,writing);
            if(!count&&op!=='GetString'){dst=c;cap=bound(d)}
            if(streaming)flush=count?c:e;
        }else if(mode==='span'){
            input=interval(a,0,required(a).length);
            if(!count&&op!=='GetString'){dst=required(b);cap=dst.length}
            if(streaming)flush=count?b:c;
        }else{
            input=args.length>=3?interval(a,b,c):interval(a,0,required(a).length);
            if(args.length>=5){
                dst=required(d);at=bound(e);
                if(at>dst.length)fail(range,'Invalid destination index');
                cap=convert?bound(f):dst.length-at;
                if(cap>dst.length-at)fail(range,'Invalid destination capacity');
            }
            if(streaming)flush=count?d:convert?g:f;
        }
        const {out,used,hold}=run(enc,writing,input,x.pending||[],!!flush,cap,policy);
        if(count)return out.length;
        if(used<input.length&&(!convert||(!used&&!out.length)))fail(arg,'Destination buffer is too short');
        if(op==='GetString')return asString(out);
        if(dst===undefined)return tag(out,writing);
        save(dst,mode,at,writing,out);
        if(streaming)x.pending=hold;
        if(convert){
            const refs=args.slice(-3);
            S.write(refs[0],used);S.write(refs[1],out.length);
            S.write(refs[2],+(used===input.length&&(!flush||!hold.length)));return;
        }
        return out.length;
    }
    function select(type,op,x,args,mode){
        const [a,b,c,d,e]=args;
        if(type.endsWith('Fallback')){
            if(op==='get_DefaultString')return x.replace;
            if(op==='get_MaxCharCount')return x.replace.length;
            return fallback(type.startsWith('Encoder'),op==='get_ExceptionFallback'||type.endsWith('ExceptionFallback'),
                a,op==='get_ExceptionFallback'||op==='get_ReplacementFallback');
        }
        if(op==='.ctor'){
            const key=type==='UTF8Encoding'?'utf-8':type==='ASCIIEncoding'?'us-ascii':
                (type==='UTF32Encoding'?'utf-32':'utf-16')+(a?'BE':'');
            const bom=type==='UTF8Encoding'?!!a:(b??true),strict=type==='UTF8Encoding'?b:c;
            const result=create(key,bom,strict,type);
            if(x)Object.assign(x,result,{$type:x.$type||result.$type});
            return result;
        }
        if(type==='Encoder'||type==='Decoder'||type.endsWith('NLS')){
            switch(op){
                case 'Reset':x.pending=[];return;
                case 'get_HasState':return +(x.pending.length>0);
                case 'get_Fallback':return x.fallback;
                case 'set_Fallback':x.fallback=required(a);return;
                default:return transform(type,op,x,args,mode);
            }
        }
        switch(op){
            case 'get_ASCII':case 'get_UTF8':case 'get_Unicode':case 'get_BigEndianUnicode':case 'get_UTF32':return cached(op.slice(4));
            case 'get_Default':return cached('utf-8');
            case 'GetEncoding':{
                const enc=cached(a===0?'utf-8':a);
                if(args.length===1)return enc;
                return {...enc,encode:required(b),decode:required(c),readOnly:false};
            }
            case 'Convert':{
                const bytes=interval(c,d??0,e??required(c).length);
                const chars=run(required(a),false,bytes,[],true,Infinity,a.decode).out;
                return tag(run(required(b),true,chars,[],true,Infinity,b.encode).out,true);
            }
        }
        if(!x)S.nullCall();
        const key=x.webName,[page,label,header]=pages[key],small=page===20127||page===28591;
        const pre=()=>tag(x.bom?header.slice():[],true);
        switch(op){
            case 'get_WebName':case 'get_BodyName':case 'get_HeaderName':return key;
            case 'get_CodePage':return page;
            case 'get_WindowsCodePage':return small?1252:1200;
            case 'get_EncodingName':return label;
            case 'get_IsSingleByte':return +small;
            case 'get_IsBrowserDisplay':return +(page===65001||page===28591);
            case 'get_IsBrowserSave':return +(page===65001||page===28591||page===1200);
            case 'get_IsMailNewsDisplay':case 'get_IsMailNewsSave':return +(small||page===65001);
            case 'get_IsReadOnly':return +x.readOnly;
            case 'IsAlwaysNormalized':return +(page===28591&&(a??1)===1);
            case 'GetPreamble':return pre();
            case 'get_Preamble':{
                const values=pre();
                return {$type:'System.ReadOnlySpan`1',$struct:true,values,first:0,length:values.length};
            }
            case 'GetHashCode':{
                const enc=policyHash(x.encode),dec=policyHash(x.decode);
                const bits=small?0:key==='utf-8'?+x.bom:(x.bom?4:0)+(key.endsWith('BE')?8:0);
                return (page+enc+dec+bits)|0;
            }
            case 'Clone':return {...x,readOnly:false};
            case 'get_EncoderFallback':return x.encode;
            case 'get_DecoderFallback':return x.decode;
            case 'set_EncoderFallback':case 'set_DecoderFallback':
                if(x.readOnly)fail('InvalidOperationException','Encoding is read-only');
                x[op==='set_EncoderFallback'?'encode':'decode']=required(a);
                return;
            case 'Equals':return +(a?.$codec&&key===a.webName&&!!x.bom===!!a.bom&&same(x.encode,a.encode)&&same(x.decode,a.decode)||false);
            case 'GetEncoder':case 'GetDecoder':{
                const encoder=op==='GetEncoder';
                return {$type:ns+op.slice(3),encoding:x,encoder,pending:[],fallback:encoder?x.encode:x.decode};
            }
            case 'GetMaxByteCount':{
                const n=(bound(a)+1)*Math.max(1,x.encode.replace.length);
                return bound(n*(small?1:key==='utf-8'?3:key.startsWith('utf-32')?4:2));
            }
            case 'GetMaxCharCount':{
                bound(a);
                const n=small?a:key==='utf-8'?a+1:key.startsWith('utf-32')?Math.floor(a/2)+2:Math.ceil(a/2)+1;
                const size=x.decode.replace.length;
                return bound(key.startsWith('utf-32')?Math.floor(n*Math.max(2,size)/2):n*Math.max(1,size));
            }
            default:return transform(type,op,x,args,mode);
        }
    }
    // The compiler emits Object.GetHashCode and Object.Equals for
    // virtual calls, including the generic equality comparer path.
    // The sbyte* constructor counts bytes. Only the single-argument
    // overload terminates on NUL. Keep the requested decoder's fallback.
    select.readString=(p,start=0,count,encoding)=>{
        bound(start);
        if(count!==undefined&&bound(count)===0)return '';
        if(!p){
            if(count===undefined)return '';
            fail(nil,'String data is null');
        }
        p=S.pointers.add(p,start);
        if(count===undefined)count=S.pointers.terminated(p,1);
        return select('Encoding','GetString',encoding??cached('utf-8'),[p,count],'pointer');
    };
    select.hash=x=>x.webName?select('Encoding','GetHashCode',x,[]):policyHash(x);
    select.equal=(x,y)=>x.webName?!!select('Encoding','Equals',x,[y]):same(x,y);
    return select;
}
