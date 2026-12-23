// HTTP(S) game services and the Lens-local file namespaces. Resolve in
// the bridge so the Lens and the deterministic runner agree on every hop.
function polyWebValues(S,codec){
    const fail=msg=>{throw S.exception(msg)};
    const string=v=>typeof v==='string'?v:(v?.AbsoluteUri??v?.OriginalString);
    const uriType='System.Uri',encodingType='System.Text.Encoding';
    function escape(s,enc,spaces='+'){
        if(s==null||s==='')return s;
        if(enc===null)return null;
        const bytes=typeof s==='string'?codec.encode(s,enc):s;
        let out='';
        for(const b of bytes){
            const c=String.fromCharCode(b);
            out+=/[a-zA-Z0-9*()~_.-]/.test(c)?c:b===32?spaces:'%'+('0'+b.toString(16)).slice(-2);
        }
        return enc&&enc.webName?.startsWith('utf-')&&enc.webName!=='utf-8'?codec.decode(polyUtf8(out),enc):out;
    }
    function unescape(s,enc){
        if(s==null||!/[+%]/.test(s))return s;
        const bytes=codec.encode(s,enc),out=[];
        for(let i=0;i<bytes.length;i++){
            const b=bytes[i];
            if(b===37&&i+2<bytes.length){
                const c=String.fromCharCode(bytes[++i],bytes[++i]);
                out.push(/^[a-f\d]{2}$/i.test(c)?parseInt(c,16):63);
            }else out.push(b===43?32:b);
        }
        return codec.decode(out,enc);
    }
    const rawEscape=x=>encodeURIComponent(x).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    const pathEscape=x=>x.replace(/%(?![0-9A-Fa-f]{2})|[^\x21-\x7e]|["<>^{}|]/gu,rawEscape)
        .replace(/%([\da-fA-F]{2})/g,(z,h)=>{const c=String.fromCharCode(parseInt(h,16));return /[a-zA-Z0-9.~_-]/.test(c)?c:z});
    function normalize(path){
        const out=[];
        for(const part of path.split('/').slice(1)){
            if(part==='..')out.pop();
            else if(part!=='.')out.push(part);
        }
        if(/\/\.{1,2}$/.test(path))out.push('');
        return '/'+out.join('/');
    }
    function parse(value,base){
        let raw=string(value);
        if(typeof raw!=='string'||/[\x00-\x1f\x7f\\]/.test(raw))return null;
        if(!/^[a-z][a-z0-9+.-]*:/i.test(raw)&&base){
            if(raw.startsWith('//'))raw=base.Scheme+':'+raw;
            else if(raw.startsWith('/'))raw=base.origin+raw;
            else if(raw.startsWith('?'))raw=base.origin+base.AbsolutePath+raw;
            else if(!raw||raw.startsWith('#'))raw=base.origin+base.PathAndQuery+raw;
            else raw=base.origin+base.AbsolutePath.slice(0,base.AbsolutePath.lastIndexOf('/')+1)+raw;
        }
        if(/^file:/i.test(raw)){
            // A file URI has no remote authority. Never translate a host
            // name or a share to a local path.
            const match=/^file:(?:\/\/(?:localhost)?)?(\/[^?#]*)(\?[^#]*)?(#.*)?$/i.exec(raw);
            if(!match||match[1].startsWith('//'))return null;
            try{
                const AbsolutePath=normalize(pathEscape(match[1]));
                const Query=pathEscape(match[2]||''),Fragment=pathEscape(match[3]||'');
                const PathAndQuery=AbsolutePath+Query;
                return {$type:uriType,OriginalString:raw,AbsoluteUri:'file://'+PathAndQuery+Fragment,
                    AbsolutePath,PathAndQuery,Query,Fragment,Scheme:'file',Host:'',Port:-1,Authority:'',
                    origin:'file://',IsAbsoluteUri:1,IsDefaultPort:1,UserInfo:'',DnsSafeHost:'',IdnHost:'',IsLoopback:1,IsFile:1};
            }catch{return null}
        }
        const m=/^(https?):\/\/(\[[\da-f:]+\]|[a-z\d.-]+)(?::(\d{1,5}))?(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i.exec(raw);
        if(!m)return null;
        const Scheme=m[1].toLowerCase(),Host=m[2].toLowerCase(),std=Scheme==='https'?443:80,Port=m[3]?Number(m[3]):std;
        if(Port<1||Port>65535||Host.includes('..')||Host.startsWith('.')||Host.endsWith('.'))return null;
        const Authority=Host+(Port===std?'':':'+Port),origin=Scheme+'://'+Authority;
        let AbsolutePath,Query,Fragment;
        try{
            AbsolutePath=normalize(pathEscape(m[4]||'/'));
            Query=pathEscape(m[5]||'');Fragment=pathEscape(m[6]||'');
        }catch{return null}
        const PathAndQuery=AbsolutePath+Query,AbsoluteUri=origin+PathAndQuery+Fragment;
        const DnsSafeHost=Host.startsWith('[')?Host.slice(1,-1):Host;
        return {$type:uriType,OriginalString:raw,AbsoluteUri,AbsolutePath,Query,Fragment,Scheme,Host,Port,Authority,origin,
            PathAndQuery,IsAbsoluteUri:1,IsDefaultPort:+(Port===std),UserInfo:'',DnsSafeHost,IdnHost:DnsSafeHost,
            IsLoopback:+(Host==='localhost'||Host==='[::1]'||Host.startsWith('127.')),IsFile:0};
    }
    function canonical(value){
        if(value==null||value==='')return '';
        let url=string(value);
        if(typeof url!=='string')fail('Expected an HTTP or HTTPS URL');
        if(/^\/(?:data\/StreamingAssets|persistent|cache)\//.test(url))url='file://'+url;
        else if(url.startsWith('/'))url='https://localhost'+url;
        else if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(url))url='https://'+url;
        return parse(url)?.AbsoluteUri??url;
    }
    function makeUri(a,b){
        if(a?.$type===uriType)return parse(b,a);
        if(typeof a!=='string'||/[\x00-\x1f\x7f\\]/.test(a))return null;
        // Mono uses the internal kind 300 in HTTP header parsers.
        // A slash there denotes a relative path, even on macOS.
        if(b!==undefined&&b!==0&&b!==1&&b!==2&&b!==300)
            throw S.exception('Undefined URI kind','System.ArgumentException');
        if(a.startsWith('/')&&!a.startsWith('//')&&b!==2&&b!==300){
            const u=parse('file://'+a.replace(/[%?#]/g,rawEscape));
            if(u)u.OriginalString=a;
            return u;
        }
        const absolute=/^[a-z][a-z0-9+.-]*:/i.test(a);
        if(absolute&&b!==2)return parse(a);
        if(!absolute&&(b===2||b===0||b===300))return {$type:uriType,OriginalString:a,IsAbsoluteUri:0};
        return null;
    }
    // UriComponents is a bit mask. Isolated path, port, query and
    // fragment values omit the leading separator unless KeepDelimiter
    // is requested. A combined result always retains separators.
    function components(x,parts,format){
        if(parts<0&&parts!==-2147483648)
            throw S.exception('Invalid URI component combination','System.ArgumentOutOfRangeException');
        if(format<1||format>3)throw S.exception('Invalid URI format','System.ArgumentOutOfRangeException');
        const serialized=parts===-2147483648;
        let value='';
        if(x.IsAbsoluteUri){
            const flags=serialized?127:parts&511,join=!!(parts&0x40000000)||!!(flags&(flags-1));
            if(flags&1)value+=x.Scheme+(join?'://':'');
            if(flags&2&&x.UserInfo)value+=x.UserInfo+(join?'@':'');
            if(flags&260)value+=x.Host;
            if(x.Port>=0&&((flags&128)||((flags&8)&&!x.IsDefaultPort)))value+=(join?':':'')+x.Port;
            if(flags&16)value+=join?x.AbsolutePath:x.AbsolutePath.slice(1);
            if(flags&32)value+=join?x.Query:x.Query.slice(1);
            if(flags&64)value+=join?x.Fragment:x.Fragment.slice(1);
        }else{
            if(!serialized)throw S.exception('Relative URI has no components','System.InvalidOperationException');
            value=x.OriginalString;
        }
        // Decode complete UTF-8 scalars. Invalid byte sequences keep
        // their original escaping without damaging adjacent characters.
        return value.replace(/%[fF][0-4](?:%[89ab][\da-f]){3}|%e[\da-f](?:%[89ab][\da-f]){2}|%(?:c[2-9a-f]|d[\da-f])%[89ab][\da-f]|%[\da-f]{2}/ig,token=>{
            const byte=parseInt(token.slice(1),16);
            if(byte<128){
                if(":!'()*".includes(String.fromCharCode(byte)))return String.fromCharCode(byte);
                if(format===1)return [34,60,62,94,96,123,124,125].includes(byte)?token.toUpperCase():token;
                if(format===3&&(byte<32||byte===127||";/?:@&=+$,#%\\".includes(String.fromCharCode(byte))))return token;
                return String.fromCharCode(byte);
            }
            if(token.length>3)try{
                const c=decodeURIComponent(token);
                if(format===1)return token.toUpperCase();
                return format===3&&c.charCodeAt(0)<160?token:c;
            }catch{}
            return token;
        });
    }
    function uri(name,x,args){
        const [a,b,c]=args;
        switch(name){
            case '.ctor':{
                if(a==null)throw S.exception('Expected a URI','System.ArgumentNullException');
                const result=makeUri(a,b);
                if(!result)throw S.exception('Invalid HTTP(S) or file URI','System.UriFormatException');
                return result;
            }
            case 'TryCreate':{
                const found=makeUri(a,b);
                S.write(c,found);return +!!found;
            }
            case 'IsWellFormedUriString':return +(!!makeUri(a,b)&&!/[\x00-\x20]|%(?![a-f\d]{2})/i.test(a));
            case 'EscapeDataString':return rawEscape(a);
            case 'EscapeUriString':return pathEscape(a.replace(/%/g,'%25'));
            case 'UnescapeDataString':return a.replace(/(?:%[\da-f]{2})+/ig,t=>codec.decode(t.match(/[\da-f]{2}/ig).map(h=>parseInt(h,16))));
            case 'op_Equality':case 'op_Inequality':case 'Equals':{
                const l=name==='Equals'?x:a,r=name==='Equals'?a:b;
                const eq=l===r||l!=null&&r!=null&&string(l)?.split('#')[0]===string(r)?.split('#')[0];
                return +(name==='op_Inequality'?!eq:eq);
            }
            case 'ToString':return x.IsAbsoluteUri?string(x).replace(/(?:%[\da-f]{2})+/ig,t=>{
                try{return decodeURI(t)}catch{return t}
            }):x.OriginalString;
            case 'GetComponents':return components(x,a,b);
            case 'GetLeftPart':return [x.Scheme+'://',x.origin,x.origin+x.AbsolutePath,x.origin+x.PathAndQuery][a]??fail('Invalid URI part');
            case 'get_LocalPath':return uri('UnescapeDataString',null,[x.AbsolutePath]);
            case 'get_Segments':return x.AbsolutePath.match(/[^/]*\/|[^/]+$/g);
        }
        const key=name.slice(4);
        if(name.startsWith('get_')&&Object.prototype.hasOwnProperty.call(x,key))return x[key];
        fail('URI operation requires an absolute HTTP(S) URL');
    }
    const codes={'utf-8':65001,'us-ascii':20127,'iso-8859-1':28591,'utf-16':1200,'utf-16BE':1201,'utf-32':12000,'utf-32BE':12001};
    const preambles={'utf-8':[239,187,191],'utf-16':[255,254],'utf-16BE':[254,255],'utf-32':[255,254,0,0],'utf-32BE':[0,0,254,255]};
    const encodings=new Map();
    function encoding(value){
        const webName=codec.charset(value);
        if(!encodings.has(webName))encodings.set(webName,{$type:encodingType,webName});
        return encodings.get(webName);
    }
    function range(a,start,n){
        if(a==null||!Number.isInteger(start)||!Number.isInteger(n)||start<0||n<0||start+n>a.length)
            fail('Buffer range outside array');
        return a.slice(start,start+n);
    }
    // Array ranges, spans and the string overloads share the same codec.
    // Validate destinations before writing through a borrowed view.
    function base64Call(name,args){
        const [a,b,c,d,e,f]=args;
        const error=(type,msg)=>{throw S.exception(msg,'System.'+type)};
        const bad=()=>error('ArgumentOutOfRangeException','Invalid Base64 buffer range');
        function required(x){
            if(x==null)error('ArgumentNullException','Missing Base64 buffer');
            return x;
        }
        function options(x=0){
            if(x!==0&&x!==1)error('ArgumentException','Invalid Base64 formatting options');
            return x;
        }
        function slice(x,start,n){
            if(start<0||n<0||start>x.length-n)bad();
            return Array.prototype.slice.call(x,start,start+n);
        }
        const read=x=>x?.values&&typeof x.values!=='function'?slice(x.values,x.first,x.length):[];
        function text(buf){
            let s='';
            for(let i=0;i<buf.length;i+=1024)s+=String.fromCharCode(...buf.slice(i,i+1024));
            return s;
        }
        const store=(dst,first,data,chars)=>{
            for(let i=0;i<data.length;i++)S.put(dst,first+i,chars?data.charCodeAt(i):data[i]);
            return data.length;
        };
        switch(name){
            case 'ToBase64String':{
                required(a);
                const format=options(args.length===2?b:d);
                const src=args.length>2?slice(a,b,c):Array.isArray(a)||ArrayBuffer.isView(a)?a:read(a);
                return codec.base64(src,format);
            }
            case 'ToBase64CharArray':{
                required(a);required(d);
                const src=slice(a,b,c),format=options(f);
                const out=codec.base64(src,format);
                if(e<0||e>d.length-out.length)bad();
                return store(d,e,out,true);
            }
            case 'FromBase64CharArray':case 'FromBase64String':{
                required(a);
                const value=name==='FromBase64String'?a:text(slice(a,b,c));
                const data=Array.from(codec.binary(value));
                return S.boxes?S.boxes.tag(data,'System.Byte[]'):data;
            }
            case 'TryToBase64Chars':{
                const out=codec.base64(read(a),options(d));
                if(out.length>b.length){S.write(c,0);return 0}
                S.write(c,store(b.values,b.first,out,true));return 1;
            }
            case 'TryFromBase64Chars':case 'TryFromBase64String':{
                const value=name==='TryFromBase64Chars'?text(read(a)):required(a);
                const written=codec.tryBinary(value,b.values,b.first,b.length);
                S.write(c,Math.max(0,written));return +(written>=0);
            }
        }
        fail('Unsupported Base64 conversion '+name);
    }
    function convert(name,x,args,signature=''){
        if(name.includes('Base64'))return base64Call(name,args);
        const [a,b,c,d,e]=args;
        switch(name){
            case 'get_ASCII':case 'get_UTF8':case 'get_Unicode':case 'get_BigEndianUnicode':case 'get_UTF32':return encoding(name.slice(4));
            case 'get_Default':return encoding('utf-8');
            case 'GetEncoding':return encoding(a);
            case 'get_WebName':case 'get_BodyName':case 'get_HeaderName':return x.webName.toLowerCase();
            case 'get_CodePage':return codes[x.webName];
            case 'get_IsSingleByte':return +(x.webName==='us-ascii'||x.webName==='iso-8859-1');
            case 'GetPreamble':return (preambles[x.webName]||[]).slice();
        }
        const source=args.length>2?range(a,b,c):a;
        const text=typeof source==='string'?source:null;
        const output=name==='GetBytes'||name==='GetByteCount'?
            codec.encode(text??source.map(v=>String.fromCharCode(v)).join(''),x):
            codec.decode(source,x);
        if(name==='GetString')return output;
        if(name.endsWith('Count'))return output.length;
        let result=output;
        if(typeof output==='string'){
            result=[];
            for(let i=0;i<output.length;i++)result.push(output.charCodeAt(i));
        }
        if(args.length===5){
            if(d==null||e<0||e+result.length>d.length)fail('Destination buffer is too small');
            for(let i=0;i<result.length;i++)d[e+i]=result[i];
            return result.length;
        }
        return result;
    }
    return {parse,string,canonical,uri,convert,escape,unescape};
}
