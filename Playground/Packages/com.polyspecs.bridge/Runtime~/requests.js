// Unity callbacks and state changes run on the frame thread. Each transport
// hop owns a cancellable ticket. Retiring it also detaches stale callbacks
// after redirects, cancellation, a timeout or unloading the scene.
function polyRequests(S){
    const requestType='Networking.UnityWebRequest',operationType=requestType+'AsyncOperation';
    const codec=polyByteText(S),urls=polyWebValues(S,codec),forms=polyWebForms(S,codec,urls),handlers=polyWebHandlers(S,codec);
    const completed=[],pending=new Set(),origins=new Set(S.doc.webOrigins),adapters=new Set(S.doc.webAdapterOrigins);
    const maxBytes=Math.max(0,S.doc.webResponseBytes||0);
    const fail=(msg,type='InvalidOperationException')=>{throw S.exception(msg,'System.'+type)};
    const bad='Request must use an enabled HTTPS origin or an explicit private HTTP origin';
    const token=/^[!#$%&'*+.^_|\x60~0-9a-zA-Z-]+$/;
    const controlled=/^(?:host|connection|content-length|transfer-encoding|keep-alive|upgrade|trailer|te|expect|proxy-.*|sec-.*)$/i;
    const safeAcross=/^(?:accept|accept-language|accept-encoding|cache-control|content-language|content-type|if-modified-since|range)$/;
    const redirects=[301,302,303,307,308];
    const allowed=u=>u&&origins.has(u.origin)&&(u.Scheme==='https'||S.doc.allowInsecureWeb);
    const protocols=[undefined,'1.0','1.1','2.0'];
    function setVersion(r,value){
        if(!r.isModifiable)fail('Request already sent');
        // Unity stores the raw enum integer, including unknown values.
        r.httpForcedVersion=value|0;
        return 0;
    }
    const cookies=new Map();
    function remember(u,value){
        // Scope game cookies to the authorized origin, even for Domain
        // cookies. Never mix them with the user's browser or other Lenses.
        const [entry,...params]=value.split(';'),eq=entry.indexOf('=');
        if(eq<1||!token.test(entry.slice(0,eq).trim())||/[\r\n\0]/.test(value))return;
        const item={name:entry.slice(0,eq).trim(),value:entry.slice(eq+1).trim(),expires:Infinity,
            path:u.AbsolutePath.slice(0,u.AbsolutePath.lastIndexOf('/'))||'/',secure:false};
        let maxAge;
        for(const raw of params){
            const [key,...parts]=raw.trim().split('='),arg=parts.join('=');
            switch(key.toLowerCase()){
                case 'secure':item.secure=true;break;
                case 'domain':{
                    const domain=arg.toLowerCase().replace(/^\./,'');
                    if(domain!==u.Host&&!u.Host.endsWith('.'+domain))return;
                    break;
                }
                case 'path':if(arg.startsWith('/'))item.path=arg;break;
                case 'max-age':if(/^-?\d+$/.test(arg))maxAge=+arg;break;
                case 'expires':if(Number.isFinite(Date.parse(arg)))item.expires=Date.parse(arg);break;
            }
        }
        if(item.secure&&u.Scheme!=='https')return;
        if(maxAge!=null)item.expires=Date.now()+1000*maxAge;
        if(!cookies.has(u.origin))cookies.set(u.origin,new Map());
        const jar=cookies.get(u.origin),key=item.name+'\n'+item.path;
        if(item.expires<=Date.now())jar.delete(key);else jar.set(key,item);
    }
    function cookieHeader(u){
        const list=[];
        for(const [key,c] of cookies.get(u.origin)||[]){
            if(c.expires<=Date.now()){cookies.get(u.origin).delete(key);continue}
            if(c.secure&&u.Scheme!=='https')continue;
            if(u.AbsolutePath===c.path||u.AbsolutePath.startsWith(c.path.endsWith('/')?c.path:c.path+'/'))list.push(c);
        }
        return list.sort((a,b)=>b.path.length-a.path.length).map(c=>c.name+'='+c.value).join('; ');
    }
    function verb(name){
        if(typeof name!=='string'||!token.test(name))fail('Expected a nonempty HTTP method token');
        return name.toUpperCase();
    }
    function header(r,key,value){
        if(!key||typeof value!=='string')fail('Invalid request header','ArgumentException');
        if(typeof key!=='string'||!token.test(key)||/[^\x20-\x7e]/.test(value))fail('Invalid request header');
        const field=key.toLowerCase();
        // Unity's HttpClient handler enumerates each parsed header value
        // separately. Direct UnityWebRequest.SetRequestHeader replaces it.
        if(r.httpHeaders){
            if(field==='content-length'&&/^\d+$/.test(value)){
                r.expectedLength=Number(value);
                return;
            }
            if(field==='host'&&value.toLowerCase()===urls.parse(r.url)?.Authority)return;
            if(r.headers.has(field)){
                const separator=field==='user-agent'?' ':field==='cookie'?'; ':', ';
                value=r.headers.get(field)+separator+value;
            }
        }
        if(controlled.test(key))fail('The transport owns this HTTP header');
        r.headers.set(field,value);
    }
    function create(url='',method='GET',download=null,upload=null){
        if(download&&(!download.$download||download.disposed)||upload&&(!upload.$upload||upload.disposed))
            fail('Expected live web request handlers');
        return {$type:requestType,url:urls.canonical(url),method:verb(method),downloadHandler:download,uploadHandler:upload,
            certificateHandler:null,disposeDownloadHandlerOnDispose:1,disposeUploadHandlerOnDispose:1,disposeCertificateHandlerOnDispose:1,
            timeout:0,redirectLimit:32,chunkedTransfer:0,useHttpContinue:1,headers:new Map(),response:null,trailers:null,httpForcedVersion:0,
            downloadProgress:-1,uploadProgress:-1,responseCode:0,downloadedBytes:0,uploadedBytes:0,error:null,
            result:0,isDone:0,isModifiable:1,disposed:false};
    }
    function retire(r){
        if(!r.ticket)return;
        r.ticket.finish=null;r.ticket.packet=null;r.ticket.report=null;
    }
    function ticket(r){
        retire(r);
        // A transport can hold the function itself past Abort or a redirect.
        // Never attach a late response buffer to a retired operation.
        const t=r.ticket={packet:null,reported:false,report:n=>{if(t.report){t.reported=true;t.length=n}},
            finish:packet=>{if(t.finish&&!t.packet)t.packet=packet||{error:'Empty transport response'}}};
        return t;
    }
    function settle(r,result,error){
        if(r.isDone)return;
        if(r.client)http.release(r);
        r.result=result;r.isDone=1;r.downloadProgress=r.uploadProgress=1;r.error=error;
        if(r.downloadHandler&&!r.downloadHandler.disposed){
            // A terminal request can have no complete payload. Remote
            // protocol errors can still supply an HTTP response body.
            // Scripts receive CompleteContent separately from isDone.
            const h=r.downloadHandler;
            if(!h.scripted&&(result===1||result===3&&!r.hop?.uri?.IsFile))h.isDone=1;
            if(result===4)r.downloadHandler.error=error;
        }
        r.operation.progress=1;r.operation.isDone=1;
        r.hop=r.chunk=null;
        retire(r);
    }
    // Abort immediately retires the transport. Unity publishes the
    // canceled result through the player loop, so code which unsubscribes,
    // awaits or disposes on completion sees one consistent transition.
    let advancing=null;
    function interrupt(r){
        if(r.interrupted)return;
        r.interrupted=true;
        // A queued request may need this origin before our own update.
        if(r.client)http.release(r);
        retire(r);
        if(r.cancel){const stop=r.cancel;r.cancel=null;try{stop()}catch{}}
        handlers.abort(r.downloadHandler);
    }
    function cancel(r,why){
        if(!r.operation||r.isDone)return;
        settle(r,2,why);
        interrupt(r);
    }
    function abort(r){
        if(!r.operation||r.isDone||r.interrupted)return;
        // A managed download callback runs inside this very update and
        // may not access any more handler data after cancellation.
        if(advancing===r)return cancel(r,'Request aborted');
        interrupt(r);
    }
    function dispose(x){
        if(!x)return;
        // Unity calls DisposeHandlers before checking the request pointer.
        // A retained handler can be opted back in on a later Dispose.
        if(x.$type!==requestType&&!x.$request){if(!x.disposed)handlers.dispose(x);return}
        if(x.disposeDownloadHandlerOnDispose)dispose(x.downloadHandler);
        if(x.disposeUploadHandlerOnDispose)dispose(x.uploadHandler);
        destroy(x);
    }
    function destroy(x){
        if(!x||x.disposed)return;
        cancel(x,'Request aborted');
        x.headers.clear();x.response=x.trailers=null;x.disposed=true;
    }
    function dispatch(r){
        const t=ticket(r),{uri,method,body,headers}=r.hop;
        if(S.bundles&&!r.redirects&&method==='GET'&&!headers.has('range')&&
            (uri?.IsFile||allowed(uri))&&r.downloadHandler?.kind===S.bundles.handler){
            if(uri.IsFile)S.storage.fileKey(decodeURIComponent(uri.AbsolutePath));
            const bytes=S.bundles.cached(r.downloadHandler);
            if(bytes)return t.finish({url:uri.AbsoluteUri,status:200,bytes,fromCache:true});
        }
        if(uri?.IsFile){
            if(!S.storage||r.redirects)return t.finish({error:bad});
            if(method!=='GET')return t.finish({error:'Invalid HTTP Method'});
            let path;
            try{
                path=decodeURIComponent(uri.AbsolutePath);
                S.storage.fileKey(path);
            }catch{return t.finish({error:'Invalid game file URL'})}
            handlers.begin(r.downloadHandler);
            if(!S.storage.file('Exists',[path]))return t.finish({url:uri.AbsoluteUri,status:404});
            const bytes=S.storage.bytes(path);
            return t.finish({url:uri.AbsoluteUri,status:200,bytes});
        }
        if(!token.test(method))return t.finish({error:'Invalid HTTP Method'});
        if(!allowed(uri))return t.finish({error:bad});
        if(!S.adapter.webRead)return t.finish({error:'No InternetModule in this host'});
        if(r.client&&!http.acquire(r,uri.origin))return;
        const adapter=adapters.has(uri.origin),httpVersion=protocols[r.httpForcedVersion];
        // Snap does not expose protocol selection. Do not silently send a
        // constrained write to a destination that cannot check the wire.
        if(r.httpForcedVersion&&!httpVersion)return t.finish({error:'Unsupported HTTP version'});
        if(httpVersion&&!adapter)return t.finish({error:'HTTP/'+httpVersion+' requires a version-aware same-origin endpoint'});
        const values=Object.create(null);
        for(const [k,v] of headers)values[k]=v;
        if(r.client)http.negotiate(r.client,values);
        if(values.cookie==null){
            const cookie=r.client?http.cookie(r.client,uri):cookieHeader(uri);
            if(cookie)values.cookie=cookie;
        }
        if(adapter&&Object.keys(values).some(k=>/^(?:forwarded|x-forwarded-.*|x-real-ip|origin|referer|via)$/i.test(k)))
            return t.finish({error:'The server owns proxy metadata on adapter requests'});
        if(body!=null&&(method==='HEAD'||method==='GET'))
            return t.finish({error:method+' with a body is unavailable through Fetch'});
        if(adapter&&uri.AbsolutePath==='/.well-known/polyspecs/http')
            return t.finish({error:'The HTTP adapter endpoint is reserved'});
        if(r.redirects===0)handlers.begin(r.downloadHandler);
        try{
            r.cancel=S.adapter.webRead(uri.origin+uri.PathAndQuery,method,values,maxBytes,t,body,
                {adapter,httpVersion,origin:uri.origin,path:uri.PathAndQuery,decode:codec.decode,limit:r.redirectLimit,
                    useHttpContinue:r.useHttpContinue,chunkedTransfer:r.chunkedTransfer});
        }catch{t.finish({error:'Unable to start HTTP request'})}
    }
    const http=S.doc.httpClient?polyHttpTransport(S,handlers,fail):null;
    function send(r){
        if(!r.isModifiable)fail('Request already sent');
        const op={$type:operationType,webRequest:r,isDone:0,progress:0,priority:0,allowSceneActivation:1};
        r.isModifiable=0;r.operation=op;r.downloadProgress=r.uploadProgress=0;r.started=S.time.realtimeSinceStartup;
        r.redirects=0;r.phase='http';pending.add(r);
        if(r.uploadHandler?.pipe&&!r.uploadHandler.closed)r.phase='upload';
        else start(r);
        return op;
    }
    function start(r){
        r.phase='http';
        try{
            const uri=urls.parse(r.url),headers=new Map(r.headers),body=handlers.payload(r.uploadHandler);
            if(r.expectedLength!=null&&r.expectedLength!==(body?.length||0))
                fail('HTTP content length differs from the buffered upload');
            if(r.uploadHandler&&!headers.has('content-type'))headers.set('content-type',r.uploadHandler.contentType||'application/octet-stream');
            r.hop={uri,method:r.method,body,headers};
            dispatch(r);
        }catch(err){
            if(!S.catchable(err))throw err;
            ticket(r).finish({error:err.message});
        }
    }
    function redirect(r,code,location){
        const hop=r.hop;
        // The fragment belongs to the request URI, never to the wire path.
        // Keep the old fragment unless the next Location provides one.
        if(r.client&&hop.uri.Fragment&&!location.includes('#'))location+=hop.uri.Fragment;
        const next=urls.parse(location,hop.uri);
        if(!allowed(next)||hop.uri.Scheme==='https'&&next.Scheme!=='https')return settle(r,2,bad);
        if(r.redirectLimit>=0&&r.redirects>=r.redirectLimit)return settle(r,2,'Redirect limit exceeded');
        if(next.origin!==hop.uri.origin)
            for(const k of Array.from(hop.headers.keys()))if(!safeAcross.test(k))hop.headers.delete(k);
        if(r.client){
            http.release(r);
            hop.headers.delete('authorization');
            // Unity 6.7's managed handler rewrites POST only. PUT and
            // PATCH replay the original content even on a 303 response.
            const switchToGet=code<=303&&hop.method==='POST';
            http.redirected(r,next,switchToGet,next.origin!==hop.uri.origin);
            if(switchToGet){
                hop.method='GET';hop.body=null;
                for(const k of Array.from(hop.headers.keys()))if(k.startsWith('content-'))hop.headers.delete(k);
            }
        }else{
            // UnityWebRequest keeps the upload only on 307.
            if((code===302||code===303)&&(hop.method==='POST'||hop.method==='PUT'))hop.method='GET';
            if(code!==307)hop.body=null;
        }
        r.redirects++;hop.uri=next;r.url=next.AbsoluteUri;
        r.response=r.trailers=null;r.responseCode=0;
        dispatch(r);
    }
    const reasons={400:'Bad Request',401:'Unauthorized',402:'Payment Required',403:'Forbidden',404:'Not Found',
        405:'Method Not Allowed',406:'Not Acceptable',407:'Proxy Authentication Required',408:'Request Timeout',
        409:'Conflict',410:'Gone',411:'Length Required',412:'Precondition Failed',413:'Payload Too Large',
        414:'URI Too Long',415:'Unsupported Media Type',416:'Range Not Satisfiable',417:'Expectation Failed',
        421:'Misdirected Request',422:'Unprocessable Entity',423:'Locked',424:'Failed Dependency',425:'Too Early',
        426:'Upgrade Required',428:'Precondition Required',429:'Too Many Requests',431:'Request Header Fields Too Large',
        451:'Unavailable For Legal Reasons',500:'Internal Server Error',501:'Not Implemented',502:'Bad Gateway',
        503:'Service Unavailable',504:'Gateway Timeout',505:'HTTP Version Not Supported',507:'Insufficient Storage',
        508:'Loop Detected',511:'Network Authentication Required'};
    function done(r){
        if(r.responseCode>=400)return settle(r,3,'HTTP/1.1 '+r.responseCode+(r.statusText?' '+r.statusText:''));
        settle(r,1,null);
    }
    function resolve(r,p){
        r.cancel=null;
        retire(r);
        if(p.error)return settle(r,2,p.error);
        if(p.processing)return settle(r,4,p.processing);
        const h=r.downloadHandler;
        if(r.phase==='texture'){handlers.image(h,p);return done(r)}
        if(r.phase==='audio'){
            if(h.disposed||!p.clip)return settle(r,4,'Audio data could not be decoded');
            h.audioClip=p.clip;
            if(S.doc.webMute)h.audioClip.asset=null;
            return done(r);
        }
        const code=p.status;
        if(!Number.isInteger(code)||code<100||code>599)return settle(r,2,'Invalid HTTP response');
        if(r.httpForcedVersion&&!r.hop.uri.IsFile&&!p.fromCache&&p.httpVersion!==protocols[r.httpForcedVersion])
            return settle(r,2,'The connection did not confirm the requested HTTP version');
        const final=p.url?urls.parse(p.url):r.hop.uri;
        if(r.hop.uri.IsFile){
            if(!final?.IsFile||final.AbsoluteUri!==r.hop.uri.AbsoluteUri)return settle(r,2,bad);
        }else if(!allowed(final)||r.hop.uri.Scheme==='https'&&final.Scheme!=='https')return settle(r,2,bad);
        if(final.origin+final.PathAndQuery!==r.hop.uri.origin+r.hop.uri.PathAndQuery){
            if(r.redirectLimit===0)return settle(r,2,'Redirect limit exceeded');
            r.url=final.AbsoluteUri;r.hop.uri=final;
        }
        r.uploadedBytes=r.hop.body?.length||0;
        r.uploadProgress=1;
        if(r.uploadHandler)r.uploadHandler.progress=1;
        if(r.client&&http.large(r.client,p.headers))return settle(r,2,'Response headers exceed the client limit');
        r.responseVersion=protocols.includes(p.httpVersion)?p.httpVersion:null;
        r.responseCode=code;r.statusText=p.statusText||reasons[code]||'';
        r.response=new Map();
        for(const [name,value] of p.headers||[]){
            const key=String(name).toLowerCase();
            if(key==='set-cookie'){
                if(r.client)http.remember(r.client,final,String(value));
                else remember(final,String(value));
            }
            const old=r.response.get(key);
            r.response.set(key,old==null?String(value):old+', '+value);
        }
        // A managed client returns the last response once its budget is
        // spent. UnityWebRequest reports a redirect-limit error instead.
        const follow=r.client?r.client.AllowAutoRedirect&&r.redirects<r.redirectLimit&&
            (code===300||redirects.includes(code)):redirects.includes(code);
        if(follow&&r.response.has('location'))return redirect(r,code,r.response.get('location'));
        const empty=r.hop.method==='HEAD'||code===204||code===304;
        let bytes=empty||!p.bytes?new Uint8Array(0):new Uint8Array(p.bytes);
        r.downloadedBytes=bytes.length;
        if(p.excess||maxBytes&&bytes.length>maxBytes)return settle(r,4,'Response exceeds the configured byte limit');
        if(r.client&&!empty&&r.client.AutomaticDecompression){
            try{bytes=http.decode(r.client,r.response,bytes,maxBytes,!!p.fetchBody)}
            catch(error){
                if(!S.catchable(error))throw error;
                return settle(r,4,error.message||'Cannot decode the HTTP response');
            }
        }
        if(p.trailers?.length){
            r.trailers=new Map();
            for(const [name,value] of p.trailers){
                const key=name.toLowerCase(),prior=r.trailers.get(key);
                // Unity joins repeated trailer fields with a bare comma.
                // Preserve the original key spelling for dictionary enumeration.
                if(prior)prior[1]+=','+value;
                else r.trailers.set(key,[name,value]);
            }
        }
        handlers.receive(h,bytes,r.response);
        if(h?.pipe)http.dataReady(h);
        if(code<400&&S.bundles&&h?.kind===S.bundles.handler){
            S.bundles.receive(h,bytes,p.fromCache);
            return done(r);
        }
        if(h?.scripted){
            r.phase='script';
            if(!handlers.scriptChunk(r))return;
        }
        if(code<400&&h&&(h.kind===handlers.textureType||h.kind===handlers.clipType)){
            const image=h.kind===handlers.textureType,decode=image?S.adapter.webImage:S.adapter.webAudio;
            if(!decode)return settle(r,4,image?'Image decoder unavailable':'Audio decoder unavailable');
            r.phase=image?'texture':'audio';
            const voices=S.doc.voices;
            r.cancel=decode(bytes,ticket(r),h.audioType,r.response.get('content-type'),r.url,image?undefined:{
                output:voices?.output,read:voices?.sampleAccess,effects:voices?.effects,muted:S.doc.webMute,
                stream:h.streamAudio,compressed:h.compressed
            });
            return;
        }
        done(r);
    }
    function tick(){
        if(!pending.size)return;
        for(const r of Array.from(pending)){
            if(!r.isDone)try{
                advancing=r;
                if(r.interrupted)settle(r,2,'Request aborted');
                else if(r.timeout&&S.time.realtimeSinceStartup-r.started>=r.timeout)cancel(r,'Request timeout');
                else if(r.phase==='queued')dispatch(r);
                else if(r.phase==='upload'){
                    if(r.uploadHandler.disposed)cancel(r,'Upload stream disposed');
                    else if(r.uploadHandler.closed)start(r);
                }
                else if(r.phase==='script'){if(handlers.scriptChunk(r))done(r)}
                else if(r.ticket.packet)resolve(r,r.ticket.packet);
                else if(r.ticket.reported){
                    r.uploadProgress=1;
                    r.uploadedBytes=r.hop.body?.length||0;
                }
            }catch(e){
                if(!S.catchable(e))throw e;
                settle(r,4,e.message);
            }finally{advancing=null}
            if(!r.isDone)continue;
            pending.delete(r);
            r.cancel=null;completed.push(r.operation);
        }
    }
    function notify(){
        // Unity resumes waiting coroutines before completion delegates.
        while(completed.length){
            const op=completed.shift(),fn=op.completed;
            op.completed=null;
            S.broadcast(fn,[op]);
        }
    }
    function close(){
        completed.length=0;
        for(const r of pending){r.operation.completed=null;dispose(r)}
        pending.clear();cookies.clear();
    }
    // Unity's public wrappers and validation run as managed methods. Keep
    // host work limited to the request state and native transfer boundary.
    let nextHandle=0;
    const methods=['GET','POST','PUT','HEAD'];
    function clearCookies(host,path){
        if(!host){cookies.clear();return;}
        for(const [origin,jar] of cookies){
            if(urls.parse(origin)?.Host!==host)continue;
            if(!path){cookies.delete(origin);continue;}
            for(const [key,c] of jar)if(c.path===path)jar.delete(key);
            if(!jar.size)cookies.delete(origin);
        }
    }
    function redirectLimit(r,value){
        if(!r.isModifiable)fail('Request already sent');
        if(value>128)throw S.exception('Cannot set a redirect limit higher than 128 redirects','System.ArgumentException');
        r.redirectLimit=Math.max(-1,value|0);
    }
    function boundary(name,x,args){
        const [a,b]=args;
        if(x?.disposed)fail('Web request is disposed','NullReferenceException');
        switch(name){
            case 'Create':return ++nextHandle;
            case 'InternalSetDefaults':{
                const type=x.$type;
                Object.assign(x,create(),{$type:type,$request:true});
                return;
            }
            case 'BeginWebRequest':return send(x);
            case 'get_responseVersionString':return x.responseVersion??null;
            case 'set_profilerSource':x.profilerSource=a;return;
            case 'GetMethod':{
                const n=methods.indexOf(x.method);
                return n===-1?methods.length:n;
            }
            case 'GetCustomMethod':return x.method;
            case 'SetMethod':x.method=methods[a];return 0;
            case 'SetCustomMethod':x.method=a;return 0;
            case 'GetUrl':return x.url;
            case 'SetUrl':x.url=a;return 0;
            case 'SetRedirectLimitFromScripting':return redirectLimit(x,a);
            case 'GetRedirectLimit':return x.redirectLimit;
            case 'GetChunked':return x.chunkedTransfer;
            case 'SetChunked':x.chunkedTransfer=+!!a;return 0;
            case 'get_use100Continue':return x.useHttpContinue;
            case 'set_use100Continue':x.useHttpContinue=+!!a;return;
            case 'SetTimeoutMsec':
                if(a<0)fail('Invalid timeout');
                x.timeout=a/1000;return 0;
            case 'GetTimeoutMsec':return Math.round(x.timeout*1000);
            case 'GetHttpForcedVersion':return x.httpForcedVersion;
            case 'SetHttpForcedVersion':return setVersion(x,a);
            case 'GetResponseTrailerKeys':return x.trailers?Array.from(x.trailers.values(),p=>p[0]):null;
            case 'GetResponseHeaderKeys':return x.response?Array.from(x.response.keys()):null;
            case 'InternalSetRequestHeader':header(x,a,b);return 0;
            case 'ClearCookieCache':return clearCookies(a,b);
            case 'SetDownloadHandler':case 'SetUploadHandler':case 'SetCertificateHandler':{
                // Enforce the same ownership rules on both factory-created
                // requests and handlers assigned later through a base class.
                const member=name[3].toLowerCase()+name.slice(4);
                call(requestType,'set_'+member,x,args);return 0;
            }
            case 'GetDownloadProgress':return x.downloadProgress;
            case 'GetUploadProgress':return x.uploadProgress;
            case 'IsExecuting':return +!!(x.operation&&!x.isDone);
            case 'GetWebErrorString':return 'Web request failed ('+a+')';
        }
        fail('Unsupported native web operation '+name);
    }
    function call(type,name,x,args,param,signature){
        const [a,b,c,d]=args,k=name.slice(4);
        if(type==='System.Uri'||x?.$type==='System.Uri'&&type==='System.Object')return urls.uri(name,x,args);
        if(type==='System.Text.Encoding'||type==='System.Convert')return urls.convert(name,x,args,signature);
        if(type==='WWWForm'||type.includes('MultipartForm'))return forms.call(type,name,x,args,signature);
        if(name==='Dispose')return dispose(x);
        if(x?.disposed&&(x.$type===requestType||x.$request)){
            // These are managed fields. Other request members marshal the
            // released pointer and Unity raises NullReferenceException.
            if(!/^(?:[gs]et_dispose(?:Download|Upload|Certificate)HandlerOnDispose|get_(?:download|upload|certificate)Handler)$/.test(name))
                fail('Web request is disposed','NullReferenceException');
        }
        if(type===operationType){
            if(name==='.ctor')return {$type:operationType,webRequest:null,isDone:0,progress:0,priority:0,allowSceneActivation:1};
            return x.webRequest;
        }
        if(type==='Networking.UnityWebRequestTexture'){
            const option=typeof b==='object'?b:!b;
            return create(a,'GET',handlers.download(handlers.textureType,[option]));
        }
        if(type==='Networking.UnityWebRequestMultimedia')return create(a,'GET',handlers.download(handlers.clipType,args));
        if(type!==requestType)return handlers.call(type,name,x,args,param);
        if(x&&!x.isModifiable&&(name.startsWith('set_')&&!name.startsWith('set_dispose')||name==='SetRequestHeader'))
            fail('Request already sent');
        switch(name){
            case '.ctor':{
                const request=create(a,b,c,d);
                if(x)return Object.assign(x,request,{$type:x.$type,$request:true});
                return request;
            }
            case 'Get':return create(a,'GET',handlers.download());
            case 'Head':return create(a,'HEAD');
            case 'Delete':return create(a,'DELETE');
            case 'Put':return create(a,'PUT',handlers.download(),handlers.upload(typeof b==='string'?polyUtf8(b):b));
            case 'Post':case 'PostWwwForm':{
                const fields=forms.post(args,signature);
                const r=create(a,'POST',handlers.download(),fields.data?.length?handlers.upload(fields.data,fields.contentType):null);
                if(fields.header!=null)header(r,'Content-Type',fields.header);
                return r;
            }
            case 'GenerateBoundary':return forms.boundary();
            case 'SerializeSimpleForm':return forms.simple(a);
            case 'SerializeFormSections':return forms.multipart(a,b);
            case 'EscapeURL':return urls.escape(a,b);
            case 'UnEscapeURL':return urls.unescape(a,b);
            case 'ClearCookieCache':{
                const uri=a?urls.parse(a):null;
                return clearCookies(uri?.Host,uri?.AbsolutePath==='/'?null:uri?.AbsolutePath);
            }
            case 'Send':case 'SendWebRequest':return send(x);
            case 'Abort':return abort(x);
            case 'SetRequestHeader':return header(x,a,b);
            case 'GetRequestHeader':return x.headers.get(a?.toLowerCase())??null;
            case 'GetResponseHeader':return x.response?.get(a?.toLowerCase())??null;
            case 'set_httpForcedVersion':setVersion(x,a);return;
            case 'GetResponseTrailer':return x.trailers?.get(a?.toLowerCase())?.[1]??null;
            case 'GetResponseTrailers':return x.trailers?.size?forms.dict(x.trailers.values(),true):null;
            case 'GetResponseHeaders':return x.response?.size?forms.dict(x.response,true):null;
            case 'get_isNetworkError':return +(x.result===2);
            case 'get_isHttpError':return +(x.result===3);
            case 'get_isError':return +(x.result>=2);
            case 'set_certificateHandler':
                if(a!=null)throw S.exception('Lens does not expose peer certificates or custom trust callbacks','System.NotSupportedException');
                x.certificateHandler=null;return;
            case 'set_method':x.method=verb(a);return;
            case 'set_timeout':x.timeout=Math.max(0,a|0);return;
            case 'set_redirectLimit':return redirectLimit(x,a);
            case 'set_downloadHandler':case 'set_uploadHandler':
                if(a&&(a.disposed||!(k==='downloadHandler'?a.$download:a.$upload)))fail('Expected a live '+k);
                x[k]=a;return;
            case 'set_url':x.url=urls.canonical(a);return;
            case 'get_uri':return urls.parse(x.url)??fail('Expected an absolute URL');
            case 'set_uri':
                if(!a?.IsAbsoluteUri)fail('Expected an absolute URI');
                x.url=a.AbsoluteUri;return;
            case 'set_disposeDownloadHandlerOnDispose':case 'set_disposeUploadHandlerOnDispose':case 'set_disposeCertificateHandlerOnDispose':
            case 'set_chunkedTransfer':case 'set_useHttpContinue':x[k]=+!!a;return;
        }
        if(name.startsWith('get_')&&Object.prototype.hasOwnProperty.call(x,k))return x[k];
        fail('Unsupported web operation '+name);
    }
    function matches(obj,type){
        return obj.$download&&(type==='Networking.DownloadHandler'||type==='System.IDisposable')||
            obj.$upload&&(type==='Networking.UploadHandler'||type==='System.IDisposable')||
            (obj.$type===requestType||obj.$request)&&(type==='System.IDisposable'||type===requestType)||
            obj.$type===operationType&&type==='AsyncOperation'||
            (obj.$type==='Networking.MultipartFormDataSection'||obj.$type==='Networking.MultipartFormFileSection')&&type==='Networking.IMultipartFormSection';
    }
    function movie(url){
        const request=create(url,'GET',handlers.download());
        request.timeout=30;
        send(request);
        return request;
    }
    return {call,boundary,http,tick,notify,close,dispose,destroy,download:handlers.download,checked:handlers.checked,releaseData:handlers.releaseData,matches,movie};
}
