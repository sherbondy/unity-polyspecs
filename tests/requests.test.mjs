import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,runtimeSource} from '../tools/runtime.mjs';
import {Script} from 'node:vm';

const url='https://polyspecs.dev/icon.svg',type='Networking.UnityWebRequest';
const success={status:200,statusText:'OK',url,headers:[['Content-Type','text/plain'],['Set-Cookie','test']],
    bytes:new TextEncoder().encode('A + café · 雪 🌱')};
function fixture(read,settings={}){
    const calls=[],events=[];
    const doc={v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[],webOrigins:['https://polyspecs.dev'],
        scenes:[{index:0,name:'Home',path:'Assets/Home.unity'}],...settings};
    const s=polyScene(doc,[(_,[op])=>events.push(op)],{
        webRead:(url,method,headers,limit,ticket,body,options)=>{
            const call={url,method,headers,limit,ticket,body,options,canceled:false};
            calls.push(call);
            if(read)read(ticket,call);
            return ()=>{call.canceled=true};
        }
    });
    const call=(r,name,...args)=>s.call(r?.$type||type,name,r,args);
    const get=(key=url)=>call(null,'Get',key);
    const send=r=>call(r,'SendWebRequest');
    const tick=(dt=.01)=>s.tick(dt);
    const watch=(op,add=true)=>s.call('AsyncOperation',add?'add_completed':'remove_completed',op,[{id:0}]);
    return {s,calls,events,call,get,send,tick,watch};
}

test('web operations deliver exactly once on a frame, support late listeners and keep response bytes private',()=>{
    const {s,calls,events,call,get,send,tick,watch}=fixture();
    const r=get(url+'#here'),buffer=r.downloadHandler;
    assert.equal(call(r,'get_isModifiable'),1);
    assert.equal(call(r,'get_downloadProgress'),-1);
    assert.equal(call(buffer,'get_text'),'');
    assert.equal(call(buffer,'get_data'),null);
    call(r,'SetRequestHeader','Accept','text/plain');
    assert.equal(call(r,'GetRequestHeader','aCCePt'),'text/plain');
    const op=send(r);
    assert.equal(call(op,'get_webRequest'),r);
    assert.equal(call(r,'get_isModifiable'),0);
    assert.equal(s.as(r,'System.IDisposable'),r);
    assert.equal(s.as(buffer,'Networking.DownloadHandler'),buffer);
    assert.equal(s.as(op,'AsyncOperation'),op);
    assert.equal(calls[0].url,url);
    assert.equal(calls[0].headers.accept,'text/plain');
    assert.throws(()=>send(r),/already sent/);
    assert.throws(()=>call(r,'set_url',url),/already sent/);
    watch(op);watch(op,false);watch(op);
    calls[0].ticket.finish(success);
    calls[0].ticket.finish({error:'late'});
    assert.equal(events.length,0);
    assert.equal(op.isDone,0);
    tick();
    assert.equal(op.isDone,1);assert.equal(op.progress,1);
    assert.equal(call(r,'get_result'),1);
    assert.equal(call(r,'get_responseCode'),200);
    assert.equal(call(r,'get_downloadedBytes'),success.bytes.length);
    assert.equal(call(r,'GetResponseHeader','CONTENT-TYPE'),'text/plain');
    assert.equal(call(r,'GetResponseHeader','set-cookie'),'test');
    const headers=call(r,'GetResponseHeaders');
    assert.equal(s.collections.call('System.Collections.Generic.Dictionary','get_Count',headers,[]),2);
    assert.equal(call(buffer,'get_text'),'A + café · 雪 🌱');
    const one=call(buffer,'get_data');
    one[0]=0;
    assert.equal(call(buffer,'get_data')[0],65);
    assert.deepEqual(events,[op]);
    watch(op);tick();
    assert.deepEqual(events,[op,op]);
    s.release(r);
    assert.throws(()=>call(buffer,'get_text'),/disposed/);
    assert.equal(calls[0].ticket.finish,null);
});

test('unconfigured destinations and malformed or transport-owned headers never reach the host',()=>{
    const {s,get,call,send,calls,tick}=fixture();
    const bad=['https://polyspecs.dev@else.test','https://polyspecs.dev.extra.test','https://polyspecs.dev:444/',
        'https://polyspecs.dev%2F.else.test','https://polyspecs.dev\\@else.test','http://polyspecs.dev/',
        'https://a.polyspecs.dev/','https://127.0.0.1/','file:///unknown','/relative','https://polyspecs.dev/\r\nX: y'];
    for(const item of bad){
        const r=get(item);send(r);tick();assert.equal(r.result,2);assert.match(r.error,/HTTPS/);
    }
    const r=get();
    for(const name of ['Transfer-Encoding','Connection','Sec-Fetch-Site','Host','Proxy-Authorization','content-length','bad\r\n'])
        assert.throws(()=>call(r,'SetRequestHeader',name,'test'),/header/);
    assert.throws(()=>call(r,'SetRequestHeader','X-Test','a\nb'),/header/);
    assert.equal(calls.length,0);
    for(const name of ['Authorization','Cookie','X-Client','Origin','User-Agent'])call(r,'SetRequestHeader',name,'example');
    call(r,'set_method','put');send(r);
    assert.equal(calls[0].method,'PUT');assert.equal(calls[0].headers.authorization,'example');
    calls[0].ticket.finish(success);tick();assert.equal(r.result,1);
    const ok=get('HTTPS://POLYSPECS.DEV:443/');
    send(ok);assert.equal(calls.length,2);
    s.requests.close();assert.equal(calls[0].ticket.finish,null);
});

test('abort, timeout, disposal, teardown and more than eight concurrent requests',()=>{
    const {s,calls,events,call,get,send,tick,watch}=fixture();
    const a=get(),b=get(),c=get();
    call(b,'set_timeout',1);
    const op=send(a);watch(op);send(b);send(c);
    call(a,'Abort');assert.equal(a.result,0);assert.equal(op.isDone,0);
    assert.equal(calls[0].ticket.finish,null);
    assert.equal(calls[0].canceled,true);
    assert.deepEqual(events,[]);
    s.release(c);s.release(c);
    assert.equal(calls[2].canceled,true);
    s.time.timeScale=0;
    tick(.8);assert.equal(a.result,2);assert.deepEqual(events,[op]);assert.equal(b.isDone,0);
    tick(.21);assert.equal(b.error,'Request timeout');
    assert.equal(calls[1].canceled,true);
    for(let i=0;i<16;i++)watch(send(get()));
    assert.equal(calls.length,19);
    s.requests.close();tick();
    assert.equal(events.length,1);
    assert(calls.every(r=>r.canceled));
});

test('protocol errors retain bodies, redirect and size checks take effect before delivery',()=>{
    for(const [packet,result] of [
        [{...success,status:404},3],[{...success,status:308,headers:[['Location','//else.test/']]},2],
        [{...success,url:'https://else.test/'},2],[{...success,excess:true},4],
        [{...success,bytes:new Uint8Array(1000001)},4],[{error:'unavailable'},2]
    ]){
        const {get,call,tick,send}=fixture(ticket=>ticket.finish(packet),{webResponseBytes:1000000});
        const r=get();send(r);tick();
        assert.equal(r.result,result);assert(r.error);
        if(result===3)assert.equal(call(r.downloadHandler,'get_text'),'A + café · 雪 🌱');
        if(result===4)assert.equal(call(r.downloadHandler,'get_data'),null);
    }
    const {s,call,tick,send}=fixture(ticket=>ticket.finish(success));
    const buffer=s.call('Networking.DownloadHandlerBuffer','.ctor',null,[]);
    const r=call(null,'.ctor',url,'GET');
    call(r,'set_downloadHandler',buffer);
    call(r,'set_disposeDownloadHandlerOnDispose',0);
    send(r);tick();s.release(r);
    assert.equal(call(buffer,'get_text'),'A + café · 雪 🌱');
    const h=call(null,'.ctor',url,'HEAD');
    send(h);tick();
    assert.equal(h.result,1);assert.equal(h.downloadedBytes,0);
    const uncapped=fixture(t=>t.finish({...success,bytes:new Uint8Array(1000001)}));
    const large=uncapped.get();uncapped.send(large);uncapped.tick();
    assert.equal(large.result,1);assert.equal(large.downloadedBytes,1000001);
});

test('UTF-8 escaping and plus handling match Unity string overloads',()=>{
    const {call}=fixture();
    const word="A+b c!@#$%^&*()~-_.:,;=\"[]'/åß犬?";
    const coded='A%2bb+c%21%40%23%24%25%5e%26*()~-_.%3a%2c%3b%3d%22%5b%5d%27%2f%c3%a5%c3%9f%e7%8a%ac%3f';
    assert.equal(call(null,'EscapeURL',word),coded);
    assert.equal(call(null,'UnEscapeURL',coded),word);
    assert.equal(call(null,'UnEscapeURL','a+b/%2b/%23/%FF'),'a b/+/#/�');
});

test('Lens asks for manual redirects and rejects declared oversized responses before reading',async()=>{
    const options=[];
    const internet={fetch:async (uri,opts)=>{
        options.push(opts);
        return {status:200,url:uri,headers:new Headers({'content-length':'1100'}),
            bytes:()=>{throw Error('unexpected body read')}};
    }};
    const read=new Script(runtimeSource+'\npolyLensRead').runInNewContext({require:()=>internet});
    const result=await new Promise(finish=>read(url,'GET',{},100,{finish}));
    assert.equal(result.excess,true);assert.equal(options[0].redirect,'manual');
});
