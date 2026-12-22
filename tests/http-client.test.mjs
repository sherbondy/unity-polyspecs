import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gzipSync,deflateRawSync,deflateSync} from 'node:zlib';
import {polyScene} from '../tools/runtime.mjs';

const a='https://api.example.test',b='https://cdn.example.test';
function fixture(limit=0){
    const hops=[];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],nodes:[],httpClient:true,httpInflate:true,
        webOrigins:[a,b],webAdapterOrigins:[a,b],webResponseBytes:limit,storage:{},buffers:true,valueContracts:true,
        int64:true,scenes:[{index:0,name:'Network',path:'Assets/Network.unity'}]},[],{
        webRead(url,method,headers,limit,ticket,body,options){
            const h={url,headers,limit,ticket,body,method,options};
            hops.push(h);
            return ()=>{h.aborted=true};
        }
    });
    const client=s.requests.http;
    const call=(target,name,...args)=>s.call(target?.$type||'Networking.UnityWebRequest',name,target,args);
    const handler=()=>{
        const inner={},outer={};
        client.init(outer,inner);
        const set=(key,value)=>client.property(key,[outer,value]);
        const get=key=>client.property(key,[outer]);
        function start(path='/notes',headers={},origin=a){
            const req=call(null,'Get',origin+path);
            for(const [k,v] of Object.entries(headers))call(req,'SetRequestHeader',k,v);
            client.configure(inner,req,{});
            call(req,'SendWebRequest');
            return req;
        }
        return {get,set,start,outer};
    };
    const tick=()=>s.tick(1/60);
    function deliver(i,status=200,headers={},bytes=[1,2]){
        const hop=hops[i];
        hop.ticket.finish({url:hop.url,headers:Object.entries(headers),status,bytes});
        tick();
    }
    return {s,hops,client,handler,call,deliver,tick};
}

test('A handler owns its limits and queuing is per destination, including transfers between origins',()=>{
    const {hops,handler,deliver,call,tick}=fixture();
    const h=handler(),independent=handler();
    assert.equal(h.get('MaxConnectionsPerServer'),2147483647);
    assert.throws(()=>h.set('MaxConnectionsPerServer',0),/positive/);
    h.set('MaxConnectionsPerServer',1);
    const first=h.start('/one'),second=h.start('/two'),third=h.start('/three',{},b);
    const detached=independent.start('/four');
    assert.equal(hops.length,3);
    assert.equal(second.phase,'queued');
    assert.equal(hops[1].url,b+'/three');
    deliver(0,307,{Location:b+'/moved'});
    tick();
    assert.equal(hops[3].url,a+'/two');
    assert.equal(first.phase,'queued');
    call(third,'Abort');
    tick();
    assert.equal(hops[1].aborted,true);
    assert.equal(hops[1].ticket.finish,null);
    assert.equal(hops[4].url,b+'/moved');
    assert.equal(third.result,2);
    for(const i of [4,3,2])deliver(i);
    assert.equal(first.result,1);
    assert.equal(second.result,1);
    assert.equal(detached.result,1);
    assert.equal(h.outer.$http.counts.size,0);
});

test('Queued abort, header overflow and late replies release only the owning request',()=>{
    const {handler,hops,call,deliver,tick}=fixture();
    const h=handler();
    h.set('MaxConnectionsPerServer',1);
    h.set('MaxResponseHeadersLength',1);
    const x=h.start('/one'),y=h.start('/two'),z=h.start('/three');
    call(y,'Abort');tick();
    assert.equal(hops.length,1);
    assert.equal(y.isDone,1);
    deliver(0,200,{Big:'A'.repeat(1024)});
    tick();
    assert.equal(x.result,2);
    assert.match(x.error,/header/i);
    assert.equal(hops[1].url,a+'/three');
    deliver(1);
    assert.equal(z.result,1);
    assert.equal(h.outer.$http.counts.size,0);
});

test('HTTP content coding removes the outer layer and validates expansion against the exact response limit',()=>{
    const size=49152,body=Buffer.alloc(size,123);
    for(const [coding,pack] of [['gzip',gzipSync],['deflate',deflateRawSync],['deflate',deflateSync]]){
        for(const bound of [0,size-1,size]){
            const {handler,hops,deliver}=fixture(bound);
            const h=handler();
            h.set('AutomaticDecompression',3);
            const req=h.start();
            const wire=pack(body);
            assert.equal(hops[0].headers['accept-encoding'],'gzip, deflate');
            deliver(0,200,{'Content-Encoding':'custom, '+coding,'Content-Length':String(wire.length)},wire);
            if(bound===size-1){
                assert.equal(req.result,4);
                assert.match(req.error,/limit/i);
                assert.equal(req.downloadHandler.bytes?.length||0,0);
            }else{
                assert.equal(req.result,1);
                assert.equal(req.response.has('content-length'),false);
                assert.equal(req.response.get('content-encoding'),'custom');
                assert.deepEqual(Buffer.from(req.downloadHandler.bytes),body);
            }
            assert.equal(h.outer.$http.counts.size,0);
        }
    }
});

test('Coding negotiation preserves caller preferences, disabled handlers and transparent Fetch responses',()=>{
    const {handler,client,hops,deliver}=fixture();
    const one=handler(),two=handler();
    one.set('AutomaticDecompression',3);
    const first=one.start('/one',{'Accept-Encoding':'gzip;q=0'});
    const plain=two.start('/two');
    assert.equal(hops[0].headers['accept-encoding'],'gzip;q=0, deflate');
    assert.equal(hops[1].headers['accept-encoding'],undefined);
    const wire=gzipSync('read me');
    deliver(1,200,{'Content-Encoding':'gzip'},wire);
    assert.deepEqual(Buffer.from(plain.downloadHandler.bytes),wire);
    deliver(0,200,{'Content-Encoding':'deflate'},deflateRawSync('read me'));
    assert.equal(Buffer.from(first.downloadHandler.bytes).toString(),'read me');
    const map=new Map([['content-encoding','gzip']]);
    assert.equal(Buffer.from(client.decode(one.outer.$http,map,Buffer.from('fetch'),30,true)).toString(),'fetch');
    assert.equal(map.size,0);
});

test('Malformed or partial encoded payloads surface a failed request, preserving the next slot',()=>{
    for(const bytes of [Buffer.from('plain'),gzipSync('truncated').subarray(0,10)]){
        const {handler,deliver,hops,tick}=fixture();
        const h=handler();
        h.set('AutomaticDecompression',1);h.set('MaxConnectionsPerServer',1);
        const first=h.start('/first'),second=h.start('/second');
        deliver(0,200,{'content-encoding':'gzip'},bytes);tick();
        assert.equal(first.result,4);
        assert.match(first.error,/compressed/i);
        assert.equal(hops.length,2);
        deliver(1);assert.equal(second.result,1);
    }
});

test('The last visible hop remains readable when a managed handler reaches its redirect limit',()=>{
    const {handler,hops,deliver}=fixture();
    const h=handler();
    h.set('MaxAutomaticRedirections',1);
    const request=h.start('/note#saved');
    deliver(0,300,{Location:'next'});
    assert.equal(hops[1].url,a+'/next');
    assert.equal(request.url,a+'/next#saved');
    deliver(1,307,{Location:'/last'},[9,3,7]);
    assert.equal(hops.length,2);
    assert.equal(request.result,1);
    assert.equal(request.responseCode,307);
    assert.equal(request.response.get('location'),'/last');
    assert.deepEqual(Array.from(request.downloadHandler.bytes),[9,3,7]);
    assert.equal(h.outer.$http.counts.size,0);

    const manual=handler();
    manual.set('AllowAutoRedirect',0);
    const r=manual.start('/first');
    deliver(2,303,{Location:'/skip'});
    assert.equal(hops.length,3);
    assert.equal(r.result,1);
    assert.equal(r.responseCode,303);
});

test('Managed visible redirects drop authorization, honor the destination allowlist and keep fragments off the wire',()=>{
    const {handler,hops,deliver}=fixture();
    const h=handler();
    const r=h.start('/source#client',{'Authorization':'example','X-Token':'private','Accept':'text/plain'});
    deliver(0,302,{Location:'step#replaced'});
    assert.equal(hops[1].url,a+'/step');
    assert.equal(hops[1].headers.authorization,undefined);
    assert.equal(hops[1].headers['x-token'],'private');
    assert.equal(r.url,a+'/step#replaced');
    deliver(1,308,{Location:b+'/other'});
    assert.equal(hops[2].url,b+'/other');
    assert.equal(hops[2].headers['x-token'],undefined);
    assert.equal(hops[2].headers.accept,'text/plain');
    assert.equal(r.url,b+'/other#replaced');
    deliver(2,307,{Location:'https://unlisted.example.test/hidden'});
    assert.equal(hops.length,3);
    assert.equal(r.result,2);
    assert.equal(h.outer.$http.counts.size,0);
});
