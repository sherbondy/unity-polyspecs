// Appended only when a standalone scene has an approved origin. The Lens
// host exposes a buffered response without an AbortSignal. Cancellation
// detaches the ticket before any later callback can reach game code.
function polyLensRead(url,method,headers,limit,ticket,body,settings={}){
    const internet=require('LensStudio:InternetModule');
    const adapted=settings.adapter;
    const frameType='application/vnd.polyspecs.http-v1';
    const options={method,headers,redirect:'manual'};
    const unsupported=!/^(GET|POST|PUT|DELETE|PATCH)$/.test(method);
    const failed=()=>ticket.finish?.({error:!adapted&&unsupported?
        method+' needs the same-origin HTTP adapter on this Lens host':'Unable to complete HTTP request'});
    let destination=url;
    if(adapted){
        const meta=polyUtf8(JSON.stringify({v:1,path:settings.path,method,headers:Object.entries(headers),body:body!=null}));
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
            if(response.status!==200||response.url&&response.url!==destination||
               response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==frameType)
                return ticket.finish({error:'HTTP adapter rejected the request ('+response.status+')'});
            return response.bytes().then(frame=>{
                if(!ticket.finish)return;
                try{
                    const end=4+new DataView(frame.buffer,frame.byteOffset,frame.byteLength).getUint32(0,true);
                    if(end>frame.length)throw Error();
                    const meta=JSON.parse(settings.decode(frame.subarray(4,end)));
                    if(meta.v!==1||!Number.isInteger(meta.status)||typeof meta.statusText!=='string'||
                        !Array.isArray(meta.headers)||meta.headers.some(p=>!Array.isArray(p)||p.length!==2||
                        !p.every(v=>typeof v==='string'&&!/[\r\n\0]/.test(v))))throw Error();
                    const packet={url,status:meta.status,statusText:meta.statusText,headers:meta.headers};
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
        if(limit&&length>limit&&!field('content-encoding'))return ticket.finish({...packet,excess:true});
        ticket.report?.(length);
        return response.bytes().then(bytes=>{
            if(ticket.finish)ticket.finish(limit&&bytes.length>limit?{...packet,excess:true}:{...packet,bytes});
        },()=>ticket.finish?.({...packet,processing:'Could not read response bytes'}));
    }
    try{internet.fetch(destination,options).then(receive).catch(failed)}
    catch{failed()}
}
