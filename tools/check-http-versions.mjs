// Optional local transport test, independent of Unity and Lens Studio.
// The only listeners and clients are ephemeral IPv4 loopback connections.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createServer as createHttp2Server,connect as http2Connect} from 'node:http2';
import {connect} from 'node:net';
import {Script} from 'node:vm';
import {polyScene,runtimeSource} from './runtime.mjs';
import {createPolySpecsEndpoint,endpointPath,frameType} from '../Playground/Packages/com.polyspecs.bridge/Tools~/http-adapter.mjs';

const protocols=['1.0','1.1','2.0'];
const collect=async stream=>{
    const chunks=[];
    for await(const chunk of stream)chunks.push(chunk);
    return Buffer.concat(chunks);
};

async function versionTest(actual){
    const h2=actual==='2.0';
    const socketSet=new Set(),versions=new WeakMap(),writes=[];
    let endpoint,origin,client,failure,requests=0;
    // Associate the real connection with its Fetch wrapper before the game
    // route runs. No request header or envelope property selects the protocol.
    const accept=async (req,res)=>{
        try{
            assert.equal(req.httpVersion,actual);
            assert.equal(req.url,endpointPath);
            assert.equal(req.method,'POST');
            assert.equal(req.headers['content-type'],frameType);
            const message=new Request(origin+endpointPath,{method:'POST',
                headers:{'Content-Type':frameType},body:await collect(req)});
            versions.set(message,req.httpVersion);
            requests++;
            const result=await endpoint(message);
            const bytes=Buffer.from(await result.arrayBuffer());
            res.writeHead(result.status,{'content-type':result.headers.get('content-type')||'text/plain',
                'content-length':bytes.length});
            res.end(bytes);
        }catch(error){failure=error;res.destroy()}
    };
    const server=(h2?createHttp2Server:createServer)(accept);
    server.on('connection',socket=>{
        socketSet.add(socket);
        socket.on('close',()=>socketSet.delete(socket));
    });
    server.listen(0,'127.0.0.1');
    try{
        await once(server,'listening');
        const port=server.address().port;
        origin='http://127.0.0.1:'+port;
        endpoint=createPolySpecsEndpoint({
            origin,allowHttp:true,methods:['PUT'],maxRequestBytes:8192,maxResponseBytes:128,
            connectionVersion:request=>versions.get(request),
            dispatch:async request=>{
                assert.equal(request.method,'PUT');
                assert.equal(request.url,origin+'/state');
                const bytes=Buffer.from(await request.arrayBuffer());
                writes.push([...bytes]);
                return new Response(bytes,{headers:{'X-State':'initial'}});
            },
            responseTrailers:()=>[['X-State','final'],['X-Count',String(writes.length)]]
        });
        if(h2){
            client=http2Connect(origin);
            await once(client,'connect');
        }
        async function send(url,options){
            assert.equal(url,origin+endpointPath);
            assert.equal(options.method,'POST');
            assert.equal(options.headers['Content-Type'],frameType);
            assert.equal(options.redirect,'error');
            const body=Buffer.from(options.body);
            if(h2){
                const stream=client.request({':method':'POST',':path':endpointPath,'content-type':frameType});
                const ready=once(stream,'response');
                stream.end(body);
                const [headers]=await ready;
                return {status:headers[':status'],contentType:headers['content-type'],body:await collect(stream)};
            }
            const socket=connect(port,'127.0.0.1');
            socket.setTimeout(4000,()=>socket.destroy(new Error('No local reply')));
            try{
                await once(socket,'connect');
                const lines=['POST '+endpointPath+' HTTP/'+actual,'Host: 127.0.0.1:'+port,
                    'Content-Type: '+frameType,'Content-Length: '+body.length,'Connection: close','',''];
                socket.write(Buffer.concat([Buffer.from(lines.join('\r\n')),body]));
                const packet=await collect(socket);
                const offset=packet.indexOf('\r\n\r\n');
                assert(offset>0);
                const headers=packet.subarray(0,offset).toString('latin1');
                const status=Number(headers.split(' ')[1]);
                return {status,contentType:/^content-type: (.+)$/im.exec(headers)?.[1],
                    body:packet.subarray(offset+4)};
            }finally{socket.destroy()}
        }
        const internet={fetch:async(url,options)=>{
            try{
                const reply=await send(url,options);
                return {status:reply.status,url,headers:new Headers({'content-type':reply.contentType}),
                    bytes:async()=>reply.body};
            }catch(e){failure=e;throw e}
        }};
        const webRead=new Script(runtimeSource+'\npolyLensRead').runInNewContext({
            require:key=>{assert.equal(key,'LensStudio:InternetModule');return internet}
        });
        const s=polyScene({v:1,nodes:[],webOrigins:[origin],webAdapterOrigins:[origin],
            allowInsecureWeb:true,buffers:true},[],{webRead});
        const api='Networking.UnityWebRequest';
        for(const [index,wanted] of protocols.entries()){
            const payload=[0,index,255];
            const request=s.call(api,'Put',null,[origin+'/state',payload]);
            const call=(member,...args)=>s.call(api,member,request,args);
            call('set_httpForcedVersion',index+1);
            call('SendWebRequest');
            const end=Date.now()+5000;
            while(!request.isDone&&Date.now()<end&&!failure){
                await new Promise(resolve=>setTimeout(resolve,2));
                s.tick(.002);
            }
            if(failure)throw failure;
            assert.equal(request.isDone,1);
            assert.equal(requests,index+1);
            if(actual===wanted){
                assert.equal(request.result,1,request.error);
                assert.equal(call('GetResponseHeader','X-State'),'initial');
                assert.equal(call('GetResponseTrailer','X-State'),actual==='1.0'?null:'final');
                assert.equal(call('GetResponseTrailer','X-Count'),actual==='1.0'?null:'1');
                assert.deepEqual(writes,[payload]);
            }else{
                assert.equal(request.result,2);
                assert.equal(call('GetResponseTrailer','X-State'),null);
            }
            call('Dispose');
        }
        assert.equal(writes.length,1);
        console.log('HTTP/'+actual+' · three requests, one matching PUT, two refused before dispatch');
    }finally{
        if(client)client.destroy();
        for(const socket of socketSet)socket.destroy();
        await new Promise(resolve=>server.close(resolve));
    }
}

for(const version of protocols)await versionTest(version);
