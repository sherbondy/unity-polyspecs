// Optional Fetch API handler. Mount at endpointPath on your own HTTPS
// origin. Supply the same authentication and route handling as the game.
// This module never calls fetch, resolves DNS or follows a Location header.
export const endpointPath='/.well-known/polyspecs/http';
export const frameType='application/vnd.polyspecs.http-v1';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const excluded=/^(?:connection|content-length|transfer-encoding|te|trailer|host|upgrade|keep-alive|expect|proxy-.*|sec-.*|forwarded|x-forwarded-.*|x-real-ip|origin|referer|via)$/i;
const verb=/^[!#$%&'*+.^_|~0-9A-Z-]+$/;
const deny=(status=400)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
async function read(stream,limit){
    if(!stream)return new Uint8Array(0);
    const reader=stream.getReader(),chunks=[];
    let total=0;
    try{
        for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            total+=value.byteLength;
            if(limit&&total>limit){await reader.cancel();return null}
            chunks.push(value);
        }
    }finally{reader.releaseLock()}
    if(chunks.length===1)return chunks[0];
    const bytes=new Uint8Array(total);
    let pos=0;
    for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.byteLength}
    return bytes;
}
function pack(meta,bytes){
    const info=encoder.encode(JSON.stringify(meta)),frame=new Uint8Array(4+info.length+bytes.length);
    new DataView(frame.buffer).setUint32(0,info.length,true);
    frame.set(info,4);frame.set(bytes,4+info.length);
    return new Response(frame,{headers:{'Content-Type':frameType,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
function sameRoute(path){
    if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//')||/[\0-\x20\\#\x7f]/.test(path))return false;
    return true;
}
// The server supplies the actual connection protocol. Never infer it
// from a header or ask a handler to replay a request after a mismatch.
const protocols=new Set(['1.0','1.1','2.0']);
const prohibitedTrailer=/^(?:content-(?:type|encoding|range|length)|cache-control|pragma|location|age|expires|vary|retry-after|date|host|expect|via|warning|te|trailer|transfer-encoding|keep-alive|connection|upgrade|cookie2?|set-cookie2?|authorization|www-authenticate|authentication-info|proxy-.*|sec-.*)$/i;
function readTrailers(values){
    if(values==null)return [];
    if(typeof values!=='object')throw new TypeError('Expected a field collection');
    const fields=values[Symbol.iterator]?values:Object.entries(values);
    const pairs=[];
    for(const pair of fields){
        if(!Array.isArray(pair)||pair.length!==2)throw new TypeError('Expected a trailer pair');
        const [key,value]=pair;
        if(typeof key!=='string'||!/^[!#$%&'*+.^_|\x60~0-9a-zA-Z-]+$/.test(key)||prohibitedTrailer.test(key)||
           typeof value!=='string'||/[^\t\x20-\x7e\x80-\xff]/.test(value))throw new TypeError('Invalid response trailer');
        pairs.push([key,value.replace(/^[ \t]+|[ \t]+$/g,'')]);
    }
    return pairs;
}
// dispatch receives an untrusted game request. Authorize it like every
// public API call. Never use request headers as trusted proxy metadata.
export function createPolySpecsEndpoint({origin,dispatch,methods,allowHttp=false,maxRequestBytes=0,maxResponseBytes=0,
                                         connectionVersion,responseTrailers}){
    const host=new URL(origin);
    if(host.origin!==origin||host.protocol!=='https:'&&!(allowHttp&&host.protocol==='http:'))
        throw new TypeError('Use a canonical HTTPS origin, without a trailing slash');
    if(typeof dispatch!=='function')throw new TypeError('Provide a game API route handler');
    if(![maxRequestBytes,maxResponseBytes].every(n=>Number.isSafeInteger(n)&&n>=0))
        throw new TypeError('Byte limits must be nonnegative integers');
    if([connectionVersion,responseTrailers].some(f=>f!==undefined&&typeof f!=='function'))
        throw new TypeError('Connection version and response trailers must be supplied by callbacks');
    const enabled=methods?new Set(methods.map(s=>s.toUpperCase())):null;
    return async function handle(envelope){
        if(envelope.method!=='POST'||envelope.url!==origin+endpointPath||
           envelope.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==frameType)return deny(400);
        let request,version;
        try{
            const frame=await read(envelope.body,maxRequestBytes);
            if(!frame)return deny(413);
            if(frame.length<4)return deny();
            const end=4+new DataView(frame.buffer,frame.byteOffset,frame.byteLength).getUint32(0,true);
            if(end>frame.length)return deny();
            const {v,path,method,headers,body,httpVersion}=JSON.parse(decoder.decode(frame.subarray(4,end)));
            // Version 2 is mandatory for a protocol constraint so an older
            // endpoint will reject the envelope before invoking a game route.
            if(v===1?httpVersion!==undefined:v!==2||!protocols.has(httpVersion))return deny();
            version=httpVersion;
            if(!sameRoute(path)||typeof method!=='string'||!verb.test(method)||typeof body!=='boolean'||
               !Array.isArray(headers)||!body&&frame.length!==end||body&&(method==='GET'||method==='HEAD'))return deny();
            if(/^(?:CONNECT|TRACE|TRACK)$/.test(method)||enabled&&!enabled.has(method))return deny(405);
            const url=new URL(path,host);
            if(url.origin!==origin||url.username||url.password||url.pathname===endpointPath||url.pathname.startsWith('//'))return deny();
            const safe=new Headers();
            for(const pair of headers){
                if(!Array.isArray(pair)||pair.length!==2||!pair.every(x=>typeof x==='string')||
                   excluded.test(pair[0])||/[\r\n\0]/.test(pair[1]))return deny();
                safe.append(...pair);
            }
            request=new Request(url,{method,headers:safe,body:body?frame.subarray(end):undefined,
                redirect:'manual',signal:envelope.signal,credentials:'omit'});
        }catch{return deny()}
        if(version!==undefined){
            let actual;
            try{actual=await connectionVersion?.(envelope)}catch{return deny(502)}
            if(actual!==version)return deny(505);
        }
        if(envelope.signal?.aborted)return deny(408);
        const result=await dispatch(request);
        if(!(result instanceof Response)||result.redirected||result.status<200||result.url&&new URL(result.url).origin!==origin)
            return deny(502);
        const headers=[];
        for(const [key,value] of result.headers)
            if(!/^(?:connection|transfer-encoding|keep-alive|upgrade|set-cookie2?|proxy-.*)$/i.test(key))headers.push([key,value]);
        const cookies=result.headers.getSetCookie?.()??(result.headers.has('set-cookie')?[result.headers.get('set-cookie')]:[]);
        for(const cookie of cookies)headers.push(['set-cookie',cookie]);
        const head=request.method==='HEAD';
        if(head&&result.body)await result.body.cancel();
        const bytes=await read(head?null:result.body,maxResponseBytes);
        if(!bytes)return deny(413);
        const meta={v:version?2:1,status:result.status,statusText:result.statusText,headers};
        if(version)meta.httpVersion=version;
        if(responseTrailers&&!head&&![204,205,304].includes(result.status)&&version!=='1.0'){
            // Producers can finalize fields while the last chunk is read.
            // Preserve repeated fields and never merge them with headers.
            if(envelope.signal?.aborted)return deny(408);
            let pairs;
            try{pairs=readTrailers(await responseTrailers(result,request))}catch{return deny(502)}
            if(pairs.length)meta.trailers=pairs;
        }
        return pack(meta,bytes);
    };
}
