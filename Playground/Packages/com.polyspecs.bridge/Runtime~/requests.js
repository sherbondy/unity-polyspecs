// Unity callbacks always run on the frame thread. A promise can only enqueue a
// bounded result. No network capability exists unless a host supplies it.
function polyRequests(S){
    const requestType='Networking.UnityWebRequest',bufferType='Networking.DownloadHandlerBuffer';
    const maxBytes=1000000,maxActive=8;
    const completed=[],pending=new Set(),origins=new Set(S.doc.webOrigins);
    const fail=msg=>{throw S.exception(msg)};
    const bad='Request must use an enabled HTTPS origin';
    const utf8=bytes=>{
        if(typeof TextDecoder==='function')return new TextDecoder().decode(bytes);
        // The headless runner does not provide Lens Studio's TextDecoder.
        let out='';
        for(let i=0;i<bytes.length;){
            const b=bytes[i++];
            if(b<128){out+=String.fromCharCode(b);continue}
            const count=b>=194&&b<224?1:b>=224&&b<240?2:b>=240&&b<245?3:0;
            let n=b&(63>>count),valid=count>0;
            for(let j=0;j<count;j++){
                const t=bytes[i];
                if((t&192)!==128||!j&&(b===224&&t<160||b===237&&t>=160||b===240&&t<144||b===244&&t>=144)){
                    valid=false;break;
                }
                i++;n=n*64+(t&63);
            }
            if(valid&&n===0xfeff&&i===3)continue;
            out+=String.fromCodePoint(valid?n:0xfffd);
        }
        return out;
    };
    function escape(value){
        if(value==null)return null;
        return encodeURIComponent(value).replace(/[!']/g,c=>'%'+c.charCodeAt(0).toString(16))
            .replace(/%20/g,'+').replace(/%[0-9A-F]{2}/g,c=>c.toLowerCase());
    }
    function unescape(value){
        if(value==null)return null;
        return value.replace(/\+/g,' ').replace(/(?:%[0-9a-fA-F]{2})+/g,
            run=>utf8(Uint8Array.from(run.match(/[a-f0-9]{2}/ig),v=>parseInt(v,16))));
    }
    function buffer(){
        return {$type:bufferType,isDone:0,bytes:null,text:null,error:null,disposed:false};
    }
    function create(url='',method='GET',download=null,upload=null){
        if(upload)fail('Upload handlers require a separate Lens adapter');
        return {$type:requestType,url,method:method.toUpperCase(),downloadHandler:download,disposeDownloadHandlerOnDispose:1,
            timeout:0,headers:new Map(),response:null,downloadProgress:-1,responseCode:0,downloadedBytes:0,error:null,
            result:0,isDone:0,isModifiable:1,disposed:false};
    }
    function allowed(url){
        if(typeof url!=='string'||url.length>8192||/[\x00-\x20\x7f\\]/.test(url))return false;
        const match=/^https:\/\/([A-Za-z0-9.-]+)(?::443)?(?:[/?#]|$)/i.exec(url);
        return !!match&&origins.has('https://'+match[1].toLowerCase());
    }
    function header(r,key,value){
        if(!/^[\w.-]{1,100}$/.test(key)||typeof value!=='string'||/[\r\n\0]/.test(value)||value.length>4096)
            fail('Invalid request header');
        key=key.toLowerCase();
        if(/^(?:connection|content-length|host|cookie|origin|referer|transfer-encoding|upgrade|via|user-agent|x-http-method-override|authorization|proxy-.*|sec-.*)$/.test(key))
            fail('This header is unavailable to a standalone Lens');
        if(r.headers.size>=32&&!r.headers.has(key))fail('Too many request headers');
        r.headers.set(key,value);
    }
    function settle(r,result,error){
        if(r.isDone)return;
        r.result=result;r.isDone=1;r.downloadProgress=1;r.error=error;
        if(r.downloadHandler&&!r.downloadHandler.disposed){
            r.downloadHandler.isDone=1;
            if(result===4)r.downloadHandler.error=error;
        }
        r.operation.progress=1;r.operation.isDone=1;
        r.ticket.finish=null;r.ticket.packet=null;
    }
    function cancel(r,why){
        if(!r.operation||r.isDone)return;
        // Detach first so even a synchronous cancellation callback is ignored.
        settle(r,2,why);
        if(r.cancel){const stop=r.cancel;r.cancel=null;try{stop()}catch{}}
    }
    function dispose(x){
        if(x.disposed)return;
        if(x.$type===requestType){
            cancel(x,'Request aborted');
            if(x.disposeDownloadHandlerOnDispose&&x.downloadHandler)dispose(x.downloadHandler);
            x.headers.clear();x.response=null;
        }else x.bytes=x.text=null;
        x.disposed=true;
    }
    function send(r){
        if(!r.isModifiable)fail('Request already sent');
        const op={$type:requestType+'AsyncOperation',webRequest:r,isDone:0,progress:0,priority:0,allowSceneActivation:1};
        if(pending.size>=maxActive)fail('At most eight web operations can be pending');
        const ticket=r.ticket={packet:null,finish:packet=>{if(!ticket.packet)ticket.packet=packet}};
        r.isModifiable=0;r.operation=op;r.downloadProgress=0;r.started=S.time.realtimeSinceStartup;
        pending.add(r);
        if(r.method!=='GET')ticket.finish({error:'Only GET is supported'});
        else if(!allowed(r.url))ticket.finish({error:bad});
        else if(!S.adapter.webRead)ticket.finish({error:'No InternetModule in this host'});
        else try{
            const headers=Object.create(null);
            for(const [k,v] of r.headers)headers[k]=v;
            r.cancel=S.adapter.webRead(r.url.split('#')[0],r.method,headers,maxBytes,ticket);
        }catch{ticket.finish({error:'Unable to start HTTPS request'})}
        return op;
    }
    function resolve(r,p){
        const code=p.status;
        if(p.url&&!allowed(p.url))return settle(r,2,bad);
        if(p.error)return settle(r,2,p.error);
        if(!Number.isInteger(code)||code<100||code>599)return settle(r,2,'Invalid HTTP response');
        if(code>=300&&code<400&&code!==304)return settle(r,2,'Redirects are disabled');
        r.responseCode=code;
        r.response=new Map();
        for(const [k,v] of p.headers||[])if(!/^set-cookie2?$/i.test(k))
            r.response.set(k.toLowerCase(),String(v));
        const size=p.bytes?.length||0;
        r.downloadedBytes=size;
        if(p.excess||size>maxBytes)return settle(r,4,'Response exceeds 1 MB');
        if(r.downloadHandler){
            if(r.downloadHandler.disposed)return settle(r,4,'Download handler disposed');
            r.downloadHandler.text=null;
            r.downloadHandler.bytes=size?new Uint8Array(p.bytes):null;
        }
        if(code>=400)return settle(r,3,'HTTP/1.1 '+code+(p.statusText?' '+p.statusText:''));
        settle(r,1,null);
    }
    function tick(){
        if(!pending.size)return;
        for(const r of Array.from(pending)){
            if(!r.isDone){
                if(r.ticket.packet)resolve(r,r.ticket.packet);
                else if(r.timeout&&S.time.realtimeSinceStartup-r.started>=r.timeout)cancel(r,'Request timeout');
            }
            if(!r.isDone)continue;
            pending.delete(r);
            r.cancel=null;
            completed.push(r.operation);
        }
    }
    // In Unity 6.2 a waiting coroutine resumes before the registered
    // completion delegate on the same frame.
    function notify(){
        while(completed.length){
            const op=completed.shift(),fn=op.completed;
            op.completed=null;
            S.broadcast(fn,[op]);
        }
    }
    function close(){
        completed.length=0;
        for(const r of pending){r.operation.completed=null;dispose(r)}
        pending.clear();
    }
    function readText(x){
        return x.text??(x.text=x.bytes?utf8(x.bytes):'');
    }
    function call(type,name,x,args){
        const [a,b,c,d]=args,k=name.slice(4);
        if(name==='Dispose')return dispose(x);
        if(x?.disposed)fail('Web request or download handler is disposed');
        if(type===requestType+'AsyncOperation')return x.webRequest;
        if(type==='Networking.DownloadHandler'||type===bufferType){
            if(name==='.ctor')return buffer();
            if(name==='GetContent'){
                if(!a?.isDone||!a.downloadHandler||a.downloadHandler.disposed||a.result===3)
                    fail('A completed request with a live buffer is required');
                return readText(a.downloadHandler);
            }
            if(name==='get_data')return x.bytes?Array.from(x.bytes):null;
            if(name==='get_text')return readText(x);
            return x[k];
        }
        if(x&&!x.isModifiable&&(name.startsWith('set_')||name==='SetRequestHeader'))fail('Request already sent');
        switch(name){
            case '.ctor':return create(a,b,c,d);
            case 'Get':return create(a,'GET',buffer());
            case 'EscapeURL':return escape(a);
            case 'UnEscapeURL':return unescape(a);
            case 'SendWebRequest':return send(x);
            case 'Abort':return cancel(x,'Request aborted');
            case 'SetRequestHeader':return header(x,a,b);
            case 'GetRequestHeader':return x.headers.get(a.toLowerCase())??null;
            case 'GetResponseHeader':return x.response?.get(a.toLowerCase())??null;
            case 'GetResponseHeaders':{
                if(!x.response?.size)return null;
                const type='System.Collections.Generic.Dictionary'+String.fromCharCode(96)+'2';
                const result=S.collections.call(type,'.ctor',null,[]);
                for(const [key,value] of x.response)S.collections.call(type,'Add',result,[key,value]);
                return result;
            }
            case 'get_isNetworkError':return +(x.result===2);
            case 'get_isHttpError':return +(x.result===3);
            case 'set_method':x.method=a.toUpperCase();return;
            case 'set_timeout':x.timeout=Math.max(0,a|0);return;
            case 'set_downloadHandler':
                if(a&&(a.$type!==bufferType||a.disposed))fail('Expected a live DownloadHandlerBuffer');
                x.downloadHandler=a;return;
            case 'set_url':x.url=a;return;
            case 'set_disposeDownloadHandlerOnDispose':x[k]=+!!a;return;
        }
        if(name.startsWith('get_'))return x[k];
        fail('Unsupported web operation');
    }
    function matches(obj,type){
        return obj.$type===bufferType&&(type==='Networking.DownloadHandler'||type==='System.IDisposable')||
            obj.$type===requestType&&type==='System.IDisposable'||
            obj.$type===requestType+'AsyncOperation'&&type==='AsyncOperation';
    }
    return {call,tick,notify,close,dispose,matches};
}
