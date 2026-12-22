// Appended only when a standalone scene has an approved origin. The Lens
// host exposes a buffered response without an AbortSignal. Cancellation
// detaches the ticket before any later callback can reach game code.
function polyLensRead(url,method,headers,limit,ticket,body,settings={}){
    const internet=require('LensStudio:InternetModule');
    const adapted=settings.adapter,version=settings.httpVersion;
    if(version&&!adapted)return ticket.finish?.({error:'This Lens connection cannot enforce HTTP/'+version});
    const frameType='application/vnd.polyspecs.http-v1';
    const options={method,headers,redirect:'manual'};
    const unsupported=!/^(GET|POST|PUT|DELETE|PATCH)$/.test(method);
    const failed=()=>ticket.finish?.({error:!adapted&&unsupported?
        method+' needs the same-origin HTTP adapter on this Lens host':'Unable to complete HTTP request'});
    let destination=url;
    if(adapted){
        const meta=polyUtf8(JSON.stringify({v:version?2:1,httpVersion:version,path:settings.path,method,
            headers:Object.entries(headers),body:body!=null}));
        const frame=new Uint8Array(4+meta.length+(body?.length||0));
        new DataView(frame.buffer).setUint32(0,meta.length,true);frame.set(meta,4);
        if(body)frame.set(body,4+meta.length);
        destination=settings.origin+'/.well-known/polyspecs/http';
        options.headers={'Content-Type':frameType,'Accept':frameType};
        options.method='POST';options.body=frame;
        // A redirect of the endpoint itself is a deployment error.
        options.redirect='error';
    }else if(body!=null)options.body=body;
    function receive(response){
        if(!ticket.finish)return;
        if(adapted){
            if(version&&response.status===505)
                return ticket.finish({error:'HTTP/'+version+' unavailable on the connection to the game server'});
            if(response.status!==200||response.url&&response.url!==destination||
               response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==frameType)
                return ticket.finish({error:'HTTP adapter rejected the request ('+response.status+')'});
            return response.bytes().then(frame=>{
                if(!ticket.finish)return;
                try{
                    const end=4+new DataView(frame.buffer,frame.byteOffset,frame.byteLength).getUint32(0,true);
                    if(end>frame.length)throw Error();
                    const meta=JSON.parse(settings.decode(frame.subarray(4,end)));
                    const prohibitedTrailer=/^(?:content-(?:type|encoding|range|length)|cache-control|pragma|location|age|expires|vary|retry-after|date|host|expect|via|warning|te|trailer|transfer-encoding|keep-alive|connection|upgrade|cookie2?|set-cookie2?|authorization|www-authenticate|authentication-info|proxy-.*|sec-.*)$/i;
                    const valid=(pair,trailer)=>Array.isArray(pair)&&pair.length===2&&
                        typeof pair[0]==='string'&&/^[!#$%&'*+.^_|\x60~0-9a-zA-Z-]+$/.test(pair[0])&&
                        (!trailer||!prohibitedTrailer.test(pair[0]))&&typeof pair[1]==='string'&&
                        !/[\0-\x08\x0a-\x1f\x7f]/.test(pair[1]);
                    if(meta.v!==(version?2:1)||meta.httpVersion!==version||
                        !Number.isInteger(meta.status)||meta.status<200||meta.status>599||
                        typeof meta.statusText!=='string'||/[\r\n\0]/.test(meta.statusText)||
                        !Array.isArray(meta.headers)||!meta.headers.every(p=>valid(p,false)))throw Error();
                    const trailers=meta.trailers;
                    if(trailers!==undefined&&(!Array.isArray(trailers)||!trailers.every(p=>valid(p,true))||
                        trailers.length&&(version==='1.0'||method==='HEAD'||[204,205,304].includes(meta.status))))
                        throw Error();
                    const packet={url,httpVersion:meta.httpVersion,status:meta.status,statusText:meta.statusText,headers:meta.headers,trailers};
                    if(limit&&frame.length-end>limit)packet.excess=true;
                    else packet.bytes=frame.subarray(end);
                    ticket.finish(packet);
                }catch{ticket.finish?.({error:'Invalid HTTP adapter response'})}
            });
        }
        // Some Lens hosts throw from statusText on valid status codes
        // (including 422). The numeric status and body remain available.
        let statusText='';
        try{statusText=response.statusText||''}catch{}
        const packet={url:response.url,status:response.status,statusText,headers:Array.from(response.headers.entries())};
        const field=key=>packet.headers.find(entry=>entry[0].toLowerCase()===key)?.[1];
        const length=Number(field('content-length'));
        if(method==='HEAD'||packet.status===204||packet.status===304)return ticket.finish(packet);
        if(field('content-encoding'))packet.fetchBody=true;
        else if(limit&&length>limit)return ticket.finish({...packet,excess:true});
        ticket.report?.(length);
        return response.bytes().then(bytes=>{
            if(ticket.finish)ticket.finish(limit&&bytes.length>limit?{...packet,excess:true}:{...packet,bytes});
        },()=>ticket.finish?.({...packet,processing:'Could not read response bytes'}));
    }
    try{internet.fetch(destination,options).then(receive).catch(failed)}
    catch{failed()}
}
