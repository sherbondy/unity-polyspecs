// Only appended to approved standalone builds that send web requests.
// InternetModule has no cancellation handle. Aborting detaches the operation
// immediately and all subsequent platform results are discarded.
function polyLensRead(url,method,headers,limit,ticket){
    const internet=require('LensStudio:InternetModule');
    const options={method,headers,redirect:'error'};
    internet.fetch(url,options).then(response=>{
        if(!ticket.finish)return;
        const packet={url:response.url,status:response.status,statusText:response.statusText,headers:response.headers.entries()};
        if(Number(response.headers.get('content-length'))>limit)
            ticket.finish({...packet,excess:true});
        else return response.bytes().then(bytes=>{
            if(ticket.finish)ticket.finish(bytes.length>limit?{...packet,excess:true}:{...packet,bytes});
        });
    }).catch(()=>{if(ticket.finish)ticket.finish({error:'HTTPS request failed'})});
}
