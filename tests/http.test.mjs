import test from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {polyScene,runtimeSource} from '../tools/runtime.mjs';
import {createPolySpecsEndpoint,frameType,endpointPath} from '../Playground/Packages/com.polyspecs.bridge/Tools~/http-adapter.mjs';

const origin='https://play.example.test:8443',other='https://save.example.test';
const url=origin+'/a/save',api='Networking.UnityWebRequest',raw='Networking.UploadHandlerRaw';
const decoder=new TextDecoder();
const response=(status=200,headers=[],bytes=[])=>({status,headers,bytes:new Uint8Array(bytes)});
const redirect=(code,path)=>response(code,[['Location',path]]);
const lens=internet=>new Script(runtimeSource+'\npolyLensRead').runInNewContext({
    require:key=>{assert.equal(key,'LensStudio:InternetModule');return internet}
});
function app(doc={},host={},program=[]){
    const hops=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[],webOrigins:[origin,other],
        scenes:[{index:0,name:'Client',path:'Assets/Client.unity'}],storage:{},buffers:true,pixels:true,...doc},program,{
        webRead(url,method,headers,limit,ticket,body,options){
            const h={url,method,headers,limit,ticket,body,options};
            hops.push(h);return ()=>{h.aborted=true};
        },...host
    });
    const call=(o,name,...args)=>s.call(typeof o==='string'?o:o.$type,name,typeof o==='string'?null:o,args);
    const request=(name,...args)=>call(api,name,...args);
    const send=r=>call(r,'SendWebRequest');
    const finish=(packet,dt=1/60)=>{hops.at(-1).ticket.finish(packet);s.tick(dt)};
    return {s,hops,call,request,send,finish};
}
async function flush(s,r){
    for(let i=0;i<30&&!r.isDone;i++){
        await new Promise(resolve=>setImmediate(resolve));s.tick(.002);
    }
    assert.equal(r.isDone,1,'completion did not arrive');
}
function asFetch(fetch){
    return lens({fetch:async(url,options)=>{
        const r=await fetch(new Request(url,options));
        return {status:r.status,statusText:r.statusText,headers:r.headers,url,
            bytes:async()=>new Uint8Array(await r.arrayBuffer())};
    }});
}

test('observed Unity 6.2 method, payload, status and limit behavior for 35 redirect combinations',()=>{
    for(const code of [301,302,303,307,308])for(const method of ['GET','HEAD','OPTIONS','POST','PUT','PATCH','DELETE']){
        const {request,call,send,hops,finish}=app();
        const hasBody=['POST','PUT','PATCH','DELETE'].includes(method);
        const upload=hasBody?call(raw,'.ctor',[0,4,255]):null;
        const r=request('.ctor',url,method,null,upload);
        call(r,'SetRequestHeader','X-Lab','sample');
        send(r);
        const first=hops[0].ticket;
        finish(redirect(code,'../scores?round=2#link'));
        assert.equal(first.finish,null);
        assert.equal(r.isDone,0);
        assert.equal(hops.length,2);
        const second=hops[1];
        assert.equal(second.url,origin+'/scores?round=2');
        const switched=[302,303].includes(code)&&['POST','PUT'].includes(method);
        assert.equal(second.method,switched?'GET':method);
        assert.equal(second.headers['x-lab'],'sample');
        const sent=hasBody&&code===307;
        assert.deepEqual(Array.from(second.body||[]),sent?[0,4,255]:[]);
        finish(response(200,[],[2]));
        assert.equal(r.result,1);assert.equal(r.uploadedBytes,sent?3:0);
        assert.equal(r.downloadedBytes,method==='HEAD'?0:1);
    }
});
test('redirect limit, last status, query-only Location, cancellation and unscaled timeout span all hops',()=>{
    for(const n of [-15,-1,0,1,2]){
        const {request,send,finish,hops,call}=app();
        const r=request('Get',url+'?hello');
        call(r,'set_redirectLimit',n);send(r);
        finish(redirect(307,'?next=1'));
        if(n!==0){
            assert.equal(hops[1].url,url+'?next=1');
            finish(redirect(308,'/last'));
        }
        if(n===0||n===1){
            assert.equal(r.result,2);assert.equal(r.responseCode,n?308:307);assert.match(r.error,/limit/);
        }else{finish(response(204));assert.equal(r.result,1)}
    }
    for(const timeout of [false,true]){
        const {request,send,finish,hops,call,s}=app();
        const r=request('Get',url);call(r,'set_timeout',1);send(r);
        s.time.timeScale=0;finish(redirect(307,'/next'),.85);
        if(!timeout)call(r,'Abort');
        s.tick(.21);
        assert.equal(hops[0].ticket.finish,null);assert.equal(hops[1].ticket.finish,null);
        assert(hops[1].aborted);assert.equal(r.result,2);assert.equal(r.error,timeout?'Request timeout':'Request aborted');
    }
});
test('redirects reject unapproved destinations and downgrades and omit private headers on origin changes',()=>{
    for(const path of ['//elsewhere.test/x','//play.example.test:8443@else.test/s','file:///a','http://save.example.test/',
        '/x\r\nbad','//play.example.test:8443\\@else.test','//play.example.test%2e:8443/x','//[::1]/']){
        const {request,send,finish,hops}=app({webOrigins:[origin,other,'http://save.example.test'],allowInsecureWeb:true});
        const r=request('Get',url);send(r);finish(redirect(307,path));
        assert.equal(r.result,2,path);assert.equal(hops.length,1);
    }
    const {request,send,finish,hops,call}=app({webAdapterOrigins:[other]});
    const r=request('Get',url);
    for(const k of ['Authorization','Cookie','X-Customer-Token','Accept'])call(r,'SetRequestHeader',k,'fixture');
    send(r);finish(redirect(302,'//save.example.test/a'));
    assert.deepEqual(Object.keys(hops[1].headers),['accept']);
    assert.equal(hops[1].options.adapter,true);assert.equal(hops[1].options.path,'/a');
});
test('origin-scoped cookie lifetime and case-insensitive response header map',()=>{
    const {request,send,finish,call,hops,s}=app();
    const r=request('Get',url);send(r);
    finish(response(200,[['Set-Cookie','id=1; Secure; Path=/a'],['Set-Cookie','other=2; Domain=elsewhere.test'],
        ['X-GAME','a'],['x-game','b']]));
    assert.equal(call(r,'GetResponseHeader','X-Game'),'a, b');
    const dict=call(r,'GetResponseHeaders');
    const dictType='System.Collections.Generic.Dictionary'+String.fromCharCode(96)+'2';
    assert.equal(s.call(dictType,'get_Item',dict,['X-GAME']),'a, b');
    assert.equal(s.call(dictType,'ContainsKey',dict,['x-game']),1);
    function check(dest,expected,headers=[]){
        const q=request('Get',dest);send(q);
        assert.equal(hops.at(-1).headers.cookie,expected);finish(response(200,headers));
    }
    check(origin+'/ab',undefined);check(other+'/a',undefined);
    check(url,'id=1',[['Set-Cookie','id=gone; Path=/a; Max-Age=0']]);
    check(url,undefined,[['Set-Cookie','s=3; Path=/']]);
    check(url,'s=3');
    request('ClearCookieCache',call('System.Uri','.ctor',origin));
    check(url,undefined);
});
test('URLs, encodings, non-ASCII form details and byte-for-byte multipart wire signatures',()=>{
    const {request,call,s}=app();
    const link=call('System.Uri','.ctor',call('System.Uri','.ctor',url),'../雪?q=1 2#hi');
    assert.equal(link.AbsoluteUri,origin+'/%E9%9B%AA?q=1%202#hi');
    assert.equal(call(link,'ToString'),origin+'/雪?q=1 2#hi');
    assert.equal(call('System.Uri','EscapeDataString',"a b+c!"),'a%20b%2Bc%21');
    const word='a b+雪 🌱';
    for(const name of ['UTF8','Unicode','BigEndianUnicode','UTF32']){
        const enc=call('System.Text.Encoding','get_'+name),bytes=call(enc,'GetBytes',word);
        assert.equal(call(enc,'GetString',bytes),word);
        const out=new Array(bytes.length+1).fill(0);
        assert.equal(call(enc,'GetBytes',word,0,word.length,out,1),bytes.length);
        assert.equal(call(enc,'GetString',out,1,bytes.length),word);
        assert.equal(call(enc,'GetByteCount',word),bytes.length);
        assert.throws(()=>call(enc,'GetString',out,2,bytes.length),/range/);
    }
    const latin=call('System.Text.Encoding','GetEncoding',28591);
    assert.equal(request('EscapeURL','café',latin),'caf%e9');
    assert.equal(request('UnEscapeURL','caf%e9',latin),'café');
    assert.equal(request('UnEscapeURL','a%zz+%%2b'),'a? ?b');
    assert.equal(request('PostWwwForm',url,'x+y=🛟').uploadHandler.contentType,'application/x-www-form-urlencoded');
    const b=call('System.Text.Encoding','get_ASCII');
    const fields=[call('Networking.MultipartFormDataSection','.ctor','name','a b'),
        call('Networking.MultipartFormFileSection','.ctor','upload',[5,6,7],'x.bin','application/custom')];
    const boundary=call(b,'GetBytes','qxyzABC123');
    const expected='\r\n--qxyzABC123\r\nContent-Disposition: form-data; name="name"\r\nContent-Type: text/plain; encoding=utf-8\r\n\r\na b\r\n--qxyzABC123\r\nContent-Disposition: form-data; name="upload"; filename="x.bin"\r\nContent-Type: application/custom\r\n\r\n\x05\x06\x07\r\n--qxyzABC123--\r\n';
    const data=request('SerializeFormSections',fields,boundary);
    assert.equal(decoder.decode(new Uint8Array(data)),expected);
    assert.equal(request('SerializeFormSections',[],boundary),null);
    assert.throws(()=>call('Networking.MultipartFormFileSection','.ctor',[]),/body data/);
    const r=request('Post',url,fields,boundary);
    assert.deepEqual(call(r.uploadHandler,'get_data'),data);
    assert.equal(r.uploadHandler.contentType,'multipart/form-data; boundary=qxyzABC123');
    const generated=request('GenerateBoundary');
    assert.match(call(b,'GetString',generated),/^[a-zA-Z0-9]{40}$/);
    const f=call('WWWForm','.ctor');
    call(f,'AddField','text','星');call(f,'AddBinaryData','ink',[5,6,7]);
    const legacy=request('Post',url,f),type=call(legacy,'GetRequestHeader','content-type');
    const mark=type.split('"')[1];
    assert.equal(decoder.decode(legacy.uploadHandler.bytes),'\r\n--'+mark+'\r\nContent-Type: text/plain; charset="utf-8"\r\nContent-disposition: form-data; name="text"\r\n\r\n星\r\n--'+mark+'\r\nContent-Type: application/octet-stream\r\nContent-disposition: form-data; name="ink"; filename="ink.dat"\r\n\r\n\x05\x06\x07\r\n--'+mark+'--\r\n');
    assert.equal(s.as(fields[0],'Networking.IMultipartFormSection'),fields[0]);
});
test('native handler ownership, file append, removal on abort and persistent binary storage',()=>{
    const {s,call,request,send,hops,finish}=app();
    const managed=[1,2,3],copy=call(raw,'.ctor',managed);
    managed[0]=7;assert.equal(call(copy,'get_data')[0],1);
    const array='Unity.Collections.NativeArray'+String.fromCharCode(96)+'1';
    const view=s.buffers.borrow([1,8,255],1);
    assert.throws(()=>call(raw,'.ctor',view,1),/ownership/);
    const h=call(raw,'.ctor',view,0);
    assert.equal(call(h,'get_data'),null,'borrowed native arrays have no owned data');
    assert.equal(call(h,'get_progress'),0);
    const r=request('.ctor',url,'POST',call('Networking.DownloadHandlerBuffer','.ctor'),h);
    view.block.data[0]=44;send(r);
    assert.deepEqual(Array.from(hops[0].body),[44,8,255]);finish(response(200,[],[10,20,30]));
    assert.equal(call(h,'get_progress'),1);
    const v=call(r.downloadHandler,'get_nativeData');
    assert.equal(s.buffers.call(v.$type,'get_Item',v,[1]),20);
    assert.throws(()=>s.buffers.put(v,0,8),/read-only/);
    s.release(r);assert.equal(view.block.live,true);
    assert.throws(()=>s.buffers.call(array,'get_Item',v,[1]),/disposed/);
    const name='/persistent/cache/download.bin',file=(method,...args)=>s.storage.file(method,[name,...args]);
    file('WriteAllBytes',[0,5,254,255]);
    const upload=call('Networking.UploadHandlerFile','.ctor',name);
    const save=call('Networking.DownloadHandlerFile','.ctor',name,1);
    const q=request('.ctor',url,'PUT',save,upload);
    send(q);assert.deepEqual(Array.from(hops.at(-1).body),[0,5,254,255]);
    finish(response(200,[],[9,0]));assert.deepEqual(Array.from(file('ReadAllBytes')),[0,5,254,255,9,0]);
    for(const field of ['get_data','get_nativeData','get_text'])
        assert.throws(()=>call(save,field),e=>e.$type==='System.NotSupportedException',field);
    const a=call('Networking.DownloadHandlerFile','.ctor',name);
    call(a,'set_removeFileOnAbort',1);
    const canceled=request('.ctor',url,'GET',a,null);
    send(canceled);call(canceled,'Abort');assert.equal(file('Exists'),0);
    assert.throws(()=>call('Networking.UploadHandlerFile','.ctor','/cache/../x'),/Invalid/);
    for(const value of ['hello','雪\0','\x1ePolySpecs.Bytes:bGFi']){
        file('WriteAllText',value);assert.equal(file('ReadAllText'),value);
        assert.equal(decoder.decode(new Uint8Array(file('ReadAllBytes'))),value);
    }
});
test('Fetch provider handles Web errors with a throwing statusText property and exact raw body',async()=>{
    const values=[];
    const webRead=lens({fetch:async(url,o)=>{
        values.push(o);
        return {status:422,get statusText(){throw Error('HostFunction: key not found')},url,
            headers:new Headers({'X-Lab':'yes'}),bytes:async()=>new Uint8Array([65,0,255])};
    }});
    const {s,request,call,send}=app({},{webRead});
    const r=request('Put',url,[0,1,255]);send(r);await flush(s,r);
    assert.equal(r.result,3);assert.equal(r.responseCode,422);assert.match(r.error,/422/);
    assert.deepEqual(Array.from(call(r.downloadHandler,'get_data')),[65,0,255]);
    assert.deepEqual(Array.from(values[0].body),[0,1,255]);
    assert.equal(values[0].method,'PUT');
    assert.equal(values[0].redirect,'manual');
});
test('optional same-origin adapter translates HEAD, OPTIONS and arbitrary game verbs without changing bytes',async()=>{
    const visits=[];
    const endpoint=createPolySpecsEndpoint({origin,dispatch:async r=>{
        const bytes=Array.from(new Uint8Array(await r.arrayBuffer()));
        visits.push([r.method,new URL(r.url).pathname,r.headers.get('x-lab'),bytes]);
        const headers={'X-Saved':'yes','Content-Length':String(bytes.length)};
        return new Response(r.method==='HEAD'?null:new Uint8Array(bytes),{headers,status:201});
    }});
    const {s,request,call,send}=app({webAdapterOrigins:[origin]},{webRead:asFetch(endpoint)});
    for(const method of ['HEAD','OPTIONS','PATCH','PROPFIND','MERGE']){
        const body=method==='HEAD'?null:[0,1,2,255];
        const r=request('.ctor',url,method,call('Networking.DownloadHandlerBuffer','.ctor'),body?call(raw,'.ctor',body):null);
        call(r,'SetRequestHeader','X-Lab','example');send(r);await flush(s,r);
        assert.equal(r.result,1);assert.equal(r.responseCode,201);assert.equal(call(r,'GetResponseHeader','x-saved'),'yes');
        assert.deepEqual(visits.at(-1),[method,'/a/save','example',body||[]]);
        if(body)assert.deepEqual(Array.from(call(r.downloadHandler,'get_data')),body);
    }
});
test('adapter never dispatches absolute targets, forged proxy metadata, nested endpoints or malformed frames',async()=>{
    let calls=0;
    const endpoint=createPolySpecsEndpoint({origin,dispatch:async()=>{calls++;return new Response('no')}});
    const valid={v:1,path:'/ok',headers:[],method:'GET',body:false};
    const invoke=(data,path=origin+endpointPath)=>endpoint(new Request(path,{method:'POST',
        headers:{'Content-Type':frameType},body:data}));
    function frame(fields){
        const text=Buffer.from(JSON.stringify({...valid,...fields}));
        const size=Buffer.alloc(4);size.writeUInt32LE(text.length);
        return Buffer.concat([size,text]);
    }
    for(const path of ['https://else.test','//else.test/','/\\else.test','/a/..'+endpointPath,endpointPath,'/x#frag','/foo\r\nX: bar'])
        assert.equal((await invoke(frame({path}))).status,400);
    for(const key of ['Host','Transfer-Encoding','X-Forwarded-For','X-Real-IP','Sec-Fetch-Site','Proxy-Authorization'])
        assert.equal((await invoke(frame({headers:[[key,'foo']]}))).status,400);
    for(const value of [Buffer.from([0,1,2]),Buffer.from([255,255,255,255]),frame({body:true}),frame({v:2}),frame({headers:[1]})])
        assert.equal((await invoke(value)).status,400);
    for(const verb of ['CONNECT','TRACE','TRACK'])assert.equal((await invoke(frame({method:verb}))).status,405);
    assert.equal((await invoke(frame({}),other+endpointPath)).status,400);
    assert.equal(calls,0);
    assert.throws(()=>createPolySpecsEndpoint({origin:'http://example.test',dispatch:()=>{}}),/HTTPS/);
});
test('no implicit retry or write after an adapter failure, corrupt frame, cancellation or budget violation',async()=>{
    const errors=[
        async()=>new Response(null,{status:503}),
        async()=>new Response(new Uint8Array([0,1,2]),{headers:{'content-type':frameType}}),
        createPolySpecsEndpoint({origin,dispatch:async()=>new Response(new Uint8Array(200))})
    ];
    for(const respond of errors){
        let visits=0;
        const {s,request,send}=app({webAdapterOrigins:[origin],webResponseBytes:15},
            {webRead:asFetch(envelope=>{visits++;return respond(envelope)})});
        const r=request('Put',url,[1,2,3]);send(r);await flush(s,r);
        assert.equal(visits,1);assert.equal(r.result,respond===errors[2]?4:2);
        assert.equal(r.downloadHandler.bytes,null);
    }
    let complete;
    const {call,request,send,s}=app({},{webRead:lens({fetch:()=>new Promise(f=>{complete=f})})});
    const q=request('Put',url,[22]);send(q);call(q,'Abort');complete({get status(){throw Error('response inspected after abort')}});
    await flush(s,q);assert.equal(q.result,2);assert.equal(q.downloadedBytes,0);
});

test('StreamingAssets and saves use an offline transport with case-sensitive paths and read-only package data',()=>{
    const binary=new Uint8Array([0,1,255,0,20]);
    const {s,call,request,send,hops}=app({webOrigins:[],streamFiles:[['Pack/春 2.bin',0]],
        streamBlocks:[Buffer.from(binary).toString('base64')]});
    const f=(cmd,...args)=>call('System.IO.File',cmd,...args),p='/data/StreamingAssets/Pack/春 2.bin';
    assert.deepEqual(Array.from(f('ReadAllBytes',p)),Array.from(binary));
    assert.throws(()=>f('WriteAllBytes',p,[6]),/read-only/);
    assert.throws(()=>f('Move',p,'/cache/stolen'),/read-only/);
    assert.equal(f('Exists','/cache/stolen'),0);
    assert.throws(()=>f('Delete',p),/read-only/);
    f('Copy',p,'/cache/copy',false);
    f('Copy',p,'/persistent/save',false);
    assert.throws(()=>f('Copy','/cache/copy',p,true),/read-only/);
    for(const path of [p,'/cache/copy','/persistent/save']){
        const u=call('System.Uri','.ctor',path);
        assert.equal(call(u,'get_LocalPath'),path);
        assert.equal(call(u,'get_IsFile'),1);
        const r=request('Get',u),op=send(r);
        assert.equal(op.isDone,0);
        s.tick(1/60);
        assert.equal(op.isDone,1);assert.equal(r.responseCode,200);assert.equal(r.result,1);
        assert.equal(r.downloadedBytes,binary.length);
        assert.equal(call(r,'GetResponseHeaders'),null);
        assert.deepEqual(Array.from(call(r.downloadHandler,'get_data')),Array.from(binary));
        call(r,'Dispose');
    }
    for(const [method,address,code] of [
        ['GET','file:///data/StreamingAssets/pack/春%202.bin',404],
        ['HEAD','file:///cache/copy',0],
        ['OPTIONS','file:///cache/copy',0],
        ['GET','file://external.host/cache/copy',0],
        ['GET','file:///outside/global',0],
        ['GET','file:///cache/..%2Foutside',0],
        ['GET','file:///persistent/secret%00',0]]){
        const r=request('.ctor',address,method);
        send(r);s.tick(.01);
        assert.equal(r.responseCode,code,address);
        assert.equal(r.result,code===404?3:2,address);
    }
    assert.equal(hops.length,0);
});
test('A response or Location header can never cross from a network origin to local files',()=>{
    for(const forged of [false,true]){
        const {s,call,request,send,finish,hops}=app();
        call('System.IO.File','WriteAllText','/cache/private','test');
        const r=request('Get',url);send(r);
        const local='file:///cache/private';
        finish(forged?{url:local,...response()}:redirect(302,local));
        s.tick(.01);
        assert.equal(r.result,2);
        assert.equal(hops.length,1);
        assert.equal(r.downloadedBytes,0);
    }
});

test('download scripts can retire their request from every chunk callback without touching a retired ticket',()=>{
    const type='Networking.DownloadHandlerScript';
    const names=['ReceiveContentLengthHeader','ReceiveData','GetProgress','CompleteContent'];
    for(const action of ['Abort','Dispose'])for(const stop of names){
        const calls=[];
        const hooks=Object.fromEntries(names.map((name,i)=>[name,i]));
        const program=names.map(name=>()=>{
            calls.push(name);
            if(name===stop)call(r,action);
            return 1;
        });
        const {s,call,request,send,finish}=app({types:{$downloads:{[type]:hooks}}},{},program);
        const h=call(type,'.ctor',new Array(4));
        const r=request('.ctor',url,'GET',h,null);
        const op=send(r);
        finish(response(200,[['Content-Length','3']],[1,2,3]));
        s.tick(.01);
        assert.deepEqual(calls,names.slice(0,names.indexOf(stop)+1));
        assert.equal(r.result,2);
        assert.equal(op.isDone,1);
        assert.equal(r.chunk,null);
        assert.equal(r.ticket.finish,null);
    }
});

test('default certificate settings never accept or silently ignore a custom trust policy',()=>{
    const {call,request}=app();
    const r=request('Get',url);
    call(r,'set_certificateHandler',null);
    assert.throws(()=>call(r,'set_certificateHandler',{}),e=>e.$type==='System.NotSupportedException');
    assert.equal(call(r,'get_certificateHandler'),null);
    const op=call(api+'AsyncOperation','.ctor');
    assert.equal(call(op,'get_webRequest'),null);
});

test('Unity 6.7 protocol constraints are checked before dispatch without implicit write retries',async()=>{
    for(const [value,wire] of [[0,undefined],[1,'1.0'],[2,'1.1'],[3,'2.0']]){
        const visits=[];
        let checks=0;
        const endpoint=createPolySpecsEndpoint({origin,
            connectionVersion:async envelope=>{
                assert.equal(envelope.url,origin+endpointPath);
                ++checks;
                return wire;
            },
            async dispatch(req){
                visits.push([req.method,await req.text()]);
                return new Response('ok');
            }});
        const {request,call,send,s}=app({webAdapterOrigins:[origin]},{webRead:asFetch(endpoint)});
        const r=request('Put',url,'hello');
        assert.equal(call(r,'get_httpForcedVersion'),0);
        call(r,'set_httpForcedVersion',value);
        assert.equal(call(r,'get_httpForcedVersion'),value);
        send(r);
        assert.throws(()=>call(r,'set_httpForcedVersion',0),/already sent/);
        await flush(s,r);
        assert.equal(r.result,1);
        assert.equal(checks,value===0?0:1);
        assert.deepEqual(visits,[['PUT','hello']]);
        assert.equal(call(r,'get_httpForcedVersion'),value);
        assert.throws(()=>call(r,'set_httpForcedVersion',value),/already sent/);
    }
    for(const wire of [undefined,'1.0','2.0','3.0','unavailable']){
        let visits=0;
        const endpoint=createPolySpecsEndpoint({origin,connectionVersion:wire?()=>wire:undefined,
            dispatch:()=>{++visits;return new Response('ok')}});
        const {request,call,send,s}=app({webAdapterOrigins:[origin]},{webRead:asFetch(endpoint)});
        const r=request('Delete',url);
        call(r,'SetRequestHeader','X-Protocol','1.1');
        call(r,'set_httpForcedVersion',2);send(r);await flush(s,r);
        assert.equal(r.result,2);
        assert.match(r.error,/HTTP\/1\.1/);
        assert.equal(visits,0);
        assert.equal(call(r,'GetResponseTrailers'),null);
    }
    const {request,call,send,s,hops}=app();
    const unknown=request('Get',url);
    call(unknown,'set_httpForcedVersion',99);
    assert.equal(call(unknown,'get_httpForcedVersion'),99);
    send(unknown);await flush(s,unknown);
    assert.equal(unknown.result,2);
    const r=request('Put',url,[1]);
    call(r,'set_httpForcedVersion',3);
    send(r);await flush(s,r);
    assert.equal(r.result,2);
    assert.equal(hops.length,0);
});

test('protocol checks apply at every redirect, including when leaving the endpoint',async()=>{
    for(const adapted of [true,false]){
        const visits=[];
        function service(server,wire){
            return createPolySpecsEndpoint({origin:server,connectionVersion:()=>wire,
                dispatch:req=>{
                    visits.push([req.method,req.url]);
                    return new Response(null,{status:307,headers:{Location:other+'/next'}});
                }});
        }
        const first=service(origin,'1.1'),next=service(other,'2.0');
        const {request,call,send,s}=app({webAdapterOrigins:adapted?[origin,other]:[origin]},
            {webRead:asFetch(req=>req.url.startsWith(origin)?first(req):next(req))});
        const r=request('Put',url,'score');call(r,'set_httpForcedVersion',2);send(r);await flush(s,r);
        assert.equal(r.result,2);
        assert.deepEqual(visits,[['PUT',url]]);
        assert.equal(call(r,'GetResponseTrailers'),null);
    }
});

test('trailers wait for the complete body, retain repeated values and never replace headers',async()=>{
    const notes=new WeakMap();
    let completed=false;
    const handle=createPolySpecsEndpoint({origin,
        dispatch:req=>{
            if(req.url===url)return new Response('redirect',{status:307,headers:{Location:'/result'}});
            const body=new ReadableStream({start(control){
                control.enqueue(new Uint8Array([1,0,255]));
                setImmediate(()=>{completed=true;control.close()});
            }});
            const result=new Response(body,{status:422,headers:{'X-Line':'before',Trailer:'X-Line, X-Dup'}});
            notes.set(result,[['x-Line','after'],['X-DUP','a'],['x-Dup','b']]);
            return result;
        },
        responseTrailers:async(res,req)=>{
            assert(res.bodyUsed);
            if(req.url===url)return {'X-Stale':'stale'};
            assert(completed);
            return notes.get(res);
        }
    });
    const {request,call,send,s}=app({webAdapterOrigins:[origin]},{webRead:asFetch(handle)});
    const r=request('Get',url);
    assert.equal(call(r,'GetResponseTrailers'),null);
    send(r);
    assert.equal(call(r,'GetResponseTrailer','x-line'),null);
    await flush(s,r);
    assert.equal(r.result,3);
    assert.equal(r.responseCode,422);
    assert.equal(r.downloadedBytes,3);
    assert.equal(call(r,'GetResponseHeader','X-Line'),'before');
    assert.equal(call(r,'GetResponseTrailer','X-Line'),'after');
    assert.equal(call(r,'GetResponseTrailer','x-Stale'),null);
    assert.equal(call(r,'GetResponseTrailer','x-DUP'),'a,b');
    assert.equal(call(r,'GetResponseHeader','x-DUP'),null);
    const dict=call(r,'GetResponseTrailers');
    const type='System.Collections.Generic.Dictionary'+String.fromCharCode(96)+'2';
    assert.equal(s.call(type,'get_Count',dict,[]),2);
    assert.deepEqual(Array.from(s.collections.items(dict),x=>x.Key),['x-Line','X-DUP']);
    assert.equal(s.call(type,'get_Item',dict,['X-Line']),'after');
    s.call(type,'set_Item',dict,['X-Dup','changed']);
    assert.equal(call(r,'GetResponseTrailer','X-Dup'),'a,b');
    assert.equal(s.call(type,'get_Item',call(r,'GetResponseTrailers'),['x-dup']),'a,b');
    call(r,'Dispose');
    assert.throws(()=>call(r,'GetResponseTrailers'),/disposed/);
});

test('direct responses, HEAD and content-free replies never turn ordinary header fields into trailers',async()=>{
    let calls=0;
    const handler=createPolySpecsEndpoint({origin,
        dispatch:req=>new Response(null,{status:Number(new URL(req.url).search.slice(1)),headers:{'X-Score':'5'}}),
        responseTrailers:()=>{calls++;return {'X-Score':'7'}}});
    for(const [method,status] of [['Head',200],['Get',204],['Get',205],['Get',304]]){
        const {request,call,send,s}=app({webAdapterOrigins:[origin]},{webRead:asFetch(handler)});
        const r=request(method,url+'?'+status);send(r);await flush(s,r);
        assert.equal(r.responseCode,status);
        assert.equal(call(r,'GetResponseHeader','x-score'),'5');
        assert.equal(call(r,'GetResponseTrailers'),null);
    }
    assert.equal(calls,0);
    const {request,call,send,s}=app({},{webRead:asFetch(()=>new Response('5',{headers:{'X-Score':'5',Trailer:'X-Score'}}))});
    const r=request('Get',url);send(r);await flush(s,r);
    assert.equal(r.result,1);assert.equal(call(r,'GetResponseTrailer','X-Score'),null);
});

test('the endpoint and Lens validate late fields and version acknowledgments independently',async()=>{
    function frame(meta){
        const body=Buffer.from(JSON.stringify({v:1,status:200,statusText:'OK',headers:[],...meta}));
        const size=Buffer.alloc(4);size.writeUInt32LE(body.length);
        return new Response(Buffer.concat([size,body]),{headers:{'Content-Type':frameType}});
    }
    const invalid=[[['Set-Cookie','auth=bad']],[['Transfer-Encoding','chunked']],[['Content-Length','5']],
        [['X-Ok','A\r\nB']],[['bad name','x']],[['X-Value',5]],[['Location',other]],['invalid']];
    for(const trailers of invalid){
        const denied=createPolySpecsEndpoint({origin,dispatch:()=>new Response('ok'),responseTrailers:()=>trailers});
        for(const handle of [denied,()=>frame({trailers})]){
            const {request,send,s,call}=app({webAdapterOrigins:[origin]},{webRead:asFetch(handle)});
            const r=request('Get',url);send(r);await flush(s,r);
            assert.equal(r.result,2);
            assert.equal(call(r,'GetResponseTrailers'),null);
        }
    }
    for(const meta of [{},{v:2},{v:2,httpVersion:'2.0'}]){
        const {request,send,s,call}=app({webAdapterOrigins:[origin]},{webRead:asFetch(()=>frame(meta))});
        const r=request('Get',url);call(r,'set_httpForcedVersion',2);send(r);await flush(s,r);
        assert.equal(r.result,2);assert.equal(r.responseCode,0);
    }
});

test('cancellation and timeout detach pending trailer producers without late callbacks',async()=>{
    for(const abort of [true,false]){
        let finish,started;
        const ready=new Promise(resolve=>{started=resolve});
        const endpoint=createPolySpecsEndpoint({origin,dispatch:()=>new Response('ok'),
            responseTrailers:()=>new Promise(resolve=>{finish=resolve;started()})});
        const {request,send,s,call}=app({webAdapterOrigins:[origin]},{webRead:asFetch(endpoint)});
        const r=request('Get',url);
        call(r,'set_timeout',1);send(r);await ready;
        if(abort){
            call(r,'Abort');
            assert.equal(r.result,0);
            s.tick(.1);
        }else for(let k=0;k<12;k++)s.tick(.1);
        assert.equal(r.result,2);
        finish({'X-Late':'yes'});
        await new Promise(resolve=>setImmediate(resolve));
        s.tick(.1);
        assert.equal(call(r,'GetResponseTrailers'),null);
        assert.equal(r.downloadedBytes,0);
    }
});
