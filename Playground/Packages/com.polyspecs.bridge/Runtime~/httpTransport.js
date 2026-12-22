// A Lens owns its HTTP transport. HttpClient, parameter validation,
// managed handlers, headers, content and continuations keep their original IL.
// Options live on a handler, never on a global or "current request" slot.
function polyHttpTransport(S,handlers,fail){
    const owners=new WeakMap();
    function init(x,inner,createJar,readCookie,writeCookie,messageSlots){
        const p=x.$http={inner,messageSlots,messages:new WeakMap(),createJar,readCookie,writeCookie,used:false,dead:false,counts:new Map(),
            AllowAutoRedirect:1,MaxAutomaticRedirections:50,UseCookies:1,CookieContainer:null,
            SupportsRedirectConfiguration:1,SupportsProxy:0,SupportsAutomaticDecompression:1,
            UseProxy:0,UseDefaultCredentials:0,PreAuthenticate:0,MaxConnectionsPerServer:2147483647,
            MaxResponseHeadersLength:64,MaxRequestContentBufferSize:0,AutomaticDecompression:0,
            Proxy:null,DefaultProxyCredentials:null,Credentials:null,ClientCertificateOptions:0};
        owners.set(inner,p);
    }
    function jar(p){return p.CookieContainer??=p.createJar()}
    function property(key,args){
        const p=args[0].$http;
        if(args.length===1)return key==='CookieContainer'?jar(p):p[key];
        if(p.dead)fail('HTTP handler disposed','ObjectDisposedException');
        if(p.used)fail('An HTTP request has already started');
        const value=args[1];
        switch(key){
            case 'MaxResponseHeadersLength':case 'MaxAutomaticRedirections':case 'MaxConnectionsPerServer':
                if(value<1)fail('Expected a positive limit','ArgumentOutOfRangeException');
                break;
            case 'MaxRequestContentBufferSize':
                if(S.i64.value(value)<0||S.i64.value(value)>2147483647)
                    fail('HTTP content buffer limit outside 0..2147483647','ArgumentOutOfRangeException');
                // Unity 6.7's handler validates this legacy property and
                // always reads it back as zero, including after assignment.
                return;
            case 'AutomaticDecompression':
                if(value&~3)fail('Unknown compression scheme','ArgumentOutOfRangeException');
                break;
            case 'CookieContainer':
                if(!value)fail('Expected a cookie container','ArgumentNullException');
                break;
            case 'UseCookies':case 'AllowAutoRedirect':break;
            default:
                if(value)fail('The host transport cannot set '+key,'PlatformNotSupportedException');
        }
        p[key]=value;
    }
    function send([x,message,token],id){
        const p=x.$http;
        if(p.dead)fail('HTTP handler disposed','ObjectDisposedException');
        p.used=true;
        if(message)p.messages.set(S.run(p.messageSlots[0],[message]),message);
        return S.run(id,[p.inner,message,token]);
    }
    function dispose([x,disposing],id){
        const p=x.$http;
        if(!p||p.dead)return;
        p.dead=true;S.run(id,[p.inner,disposing]);
    }
    function configure(inner,r,headers){
        r.httpHeaders=true;
        const p=owners.get(inner);
        if(!p)return;
        r.client=p;
        const request=p.messages.get(headers);
        if(request){
            r.message=request;
            r.messageHeaders=headers;
            p.messages.delete(headers);
        }
        r.redirectLimit=p.AllowAutoRedirect?p.MaxAutomaticRedirections:0;
    }
    function redirected(r,uri,switchToGet,changed){
        if(!r.message)return;
        const [,setUri,setMethod,get,setContent,remove]=r.client.messageSlots;
        S.run(setUri,[r.message,uri]);
        S.run(remove,[r.messageHeaders,'Authorization']);
        if(changed)S.run(remove,[r.messageHeaders,'Host']);
        if(switchToGet){
            S.run(setMethod,[r.message,S.run(get,[])]);
            S.run(setContent,[r.message,null]);
        }
    }
    function acquire(r,origin){
        const p=r.client;
        const count=p.counts.get(origin)||0;
        if(count>=p.MaxConnectionsPerServer){r.phase='queued';return false}
        r.phase='http';
        p.counts.set(origin,count+1);
        r.activeOrigin=origin;
        return true;
    }
    function release(r){
        if(!r.activeOrigin)return;
        const counts=r.client.counts,n=counts.get(r.activeOrigin)-1;
        if(n)counts.set(r.activeOrigin,n);
        else counts.delete(r.activeOrigin);
        r.activeOrigin=null;
    }
    function cookie(p,uri){
        return p.UseCookies&&p.CookieContainer?S.run(p.readCookie,[p.CookieContainer,uri]):'';
    }
    function remember(p,uri,value){
        if(!p.UseCookies)return;
        try{S.run(p.writeCookie,[jar(p),uri,value])}
        catch(error){
            if(!S.catches(error,'System.Net.CookieException'))throw error;
        }
    }
    // Merge the caller's quality values, including an explicit q=0.
    // A redirect builds a fresh header object for every hop.
    function negotiate(p,headers){
        const mask=p.AutomaticDecompression;
        if(!mask)return;
        const key='accept-encoding',prior=headers[key]||'';
        const current=prior.split(',').map(row=>row.split(';',1)[0].trim().toLowerCase());
        const fields=prior?[prior]:[];
        if(mask&1&&!current.includes('gzip'))fields.push('gzip');
        if(mask&2&&!current.includes('deflate'))fields.push('deflate');
        if(fields.length)headers[key]=fields.join(', ');
    }
    let library;
    function decompress(bytes,bits,limit){
        const lib=library??=polyCompressionLibrary(),z=new lib.ZStream();
        if(lib.inflateInit2(z,bits)!==0)fail('Could not open a compressed HTTP response','IO.IOException');
        const chunks=[];
        let size=0;
        try{
            z.input=bytes;z.next_in=0;z.avail_in=bytes.length;
            for(;;){
                S.step();
                const n=limit?Math.min(16384,limit-size+1):16384;
                const piece=z.output=new Uint8Array(n);
                z.next_out=0;z.avail_out=n;
                const before=z.avail_in;
                const state=lib.inflate(z,0);
                size+=z.next_out;
                if(limit&&size>limit)fail('Response exceeds the configured byte limit','IO.IOException');
                if(z.next_out)chunks.push(piece.subarray(0,z.next_out));
                if(state===1)break;
                if(state!==0||!z.next_out&&z.avail_in===before)
                    fail('Invalid or incomplete compressed HTTP response','IO.InvalidDataException');
            }
        }finally{lib.inflateEnd(z)}
        if(chunks.length===1)return chunks[0];
        const decoded=new Uint8Array(size);
        let offset=0;
        for(const part of chunks){decoded.set(part,offset);offset+=part.length}
        return decoded;
    }
    // Decode the last content coding only. The adapter preserves the wire
    // bytes of the inner response. A direct Fetch host can deliver an
    // already-decoded body with the original HTTP headers.
    function decode(p,headers,bytes,limit,host){
        const key='content-encoding',label=headers.get(key),mask=p.AutomaticDecompression;
        if(!label||!mask)return bytes;
        const codings=label.split(',').map(s=>s.trim());
        const coding=codings[codings.length-1].toLowerCase();
        const gzip=coding==='gzip'&&!!(mask&1);
        if(!gzip&&!(coding==='deflate'&&mask&2))return bytes;
        let data=bytes;
        if(bytes.length&&!(host&&gzip&&(bytes[0]!==31||bytes[1]!==139))){
            const zlib=bytes.length>=2&&(bytes[0]&15)===8&&(bytes[0]>>4)<=7&&((bytes[0]<<8|bytes[1])%31)===0;
            if(!host||gzip||zlib)data=decompress(bytes,gzip?31:zlib?15:-15,limit);
        }
        codings.pop();
        if(codings.length)headers.set(key,codings.join(', '));
        else headers.delete(key);
        headers.delete('content-length');
        return data;
    }
    function large(p,headers){
        // Account for a colon, separating space and CRLF per header.
        let size=2;
        for(const [k,v] of headers||[]){
            size+=k.length+v.length+4;
            if(size>p.MaxResponseHeadersLength*1024)return true;
        }
        return false;
    }
    // UnityHttpMessageHandler owns the managed Content, stream and task
    // lifetimes. The host accepts one contiguous upload and returns a
    // buffered response. Only make headers visible once reads can proceed.
    function pipe(type,name,x,args){
        const upload=type==='Networking.UploadHandlerStream';
        const [a]=args;
        if(name==='.ctor'){
            const h=upload?handlers.upload(null,'',false,type):handlers.download(type);
            h.pipe=true;h.position=0;h.closed=false;
            if(upload)h.parts=[];
            return h;
        }
        if(!x||x.disposed)fail('HTTP stream was disposed','ObjectDisposedException');
        if(name==='Close'){
            if(x.closed)return;
            x.closed=true;
            if(upload){
                const data=x.parts.length===1?x.parts[0]:new Uint8Array(x.position);
                if(x.parts.length>1){
                    let offset=0;
                    for(const part of x.parts){data.set(part,offset);offset+=part.length}
                }
                x.bytes=data;x.parts=null;
            }
            return;
        }
        if(x.closed)fail('HTTP stream was closed','ObjectDisposedException');
        if(upload&&name==='WriteData'){
            const data=S.spans(a.$type,'ToArray',a,[],'System.Byte');
            if(data.length){x.parts.push(new Uint8Array(data));x.position+=data.length}
            return;
        }
        if(!upload&&name==='ReadData'){
            const n=Math.min(a.length,(x.bytes?.length||0)-x.position);
            if(n<=0)return 0;
            const src=S.spans(a.$type,'.ctor',null,[Array.from(x.bytes.subarray(x.position,x.position+n))],'System.Byte');
            S.spans(a.$type,'CopyTo',src,[a],'System.Byte');
            x.position+=n;
            return n;
        }
        if(!upload&&name==='add_headersCompleted'){
            if(x.headersReady)S.broadcast(a,[]);
            else (x.waitHeaders??=[]).push(a);
            return;
        }
        fail('Unsupported HTTP stream operation '+name);
    }
    function dataReady(h){
        if(!h?.pipe||h.headersReady)return;
        h.headersReady=true;
        const waiting=h.waitHeaders;
        h.waitHeaders=null;
        if(waiting)for(const callback of waiting)S.broadcast(callback,[]);
    }
    return {init,send,dispose,configure,property,redirected,acquire,release,remember,cookie,large,pipe,dataReady,negotiate,decode};
}
