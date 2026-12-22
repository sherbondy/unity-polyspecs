// Loopback only. The second origin exercises credential stripping. There
// is no URL forwarding, disk-backed content, login or real personal data.
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {deflateSync,deflateRawSync,gzipSync} from 'node:zlib';
import {createPolySpecsEndpoint,endpointPath} from '../Playground/Packages/com.polyspecs.bridge/Tools~/http-adapter.mjs';

function png(){
    function word(n){const bytes=Buffer.alloc(4);bytes.writeUInt32BE(n>>>0);return bytes}
    function chunk(name,bytes){
        const payload=Buffer.concat([Buffer.from(name),bytes]);
        let n=-1;
        for(const byte of payload){
            n^=byte;
            for(let i=0;i<8;i++)n=(n>>>1)^(n&1?0xedb88320:0);
        }
        return Buffer.concat([word(bytes.length),payload,word(~n)]);
    }
    // Red / green above blue / white. Check channel order and Y origin.
    return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
        chunk('IHDR',Buffer.concat([word(2),word(2),Buffer.from([8,2,0,0,0])])),
        chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,0,255,0,0,0,0,255,255,255,255]))),
        chunk('IEND',Buffer.alloc(0))]);
}
function silence(){
    // A 125 ms PCM fixture used only to validate the download decoder.
    const data=Buffer.alloc(44+2000);
    data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);
    data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(8000,24);data.writeUInt32LE(16000,28);
    data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);
    return data;
}
const wired=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS','MERGE','PROPFIND']);
export async function startHttpLab({trace=()=>{},payloads=new Map(),ports=[0,0]}={}){
    if(ports.length!==2||!ports.every(n=>Number.isInteger(n)&&(n===0||n>=1024&&n<65536)))
        throw Error('Expected two private loopback ports');
    const origins=[],servers=[];
    // Connection metadata belongs to the transport. Response trailers
    // are separate fields, finalized after the last body bytes.
    const versions=new WeakMap(),tails=new WeakMap();
    for(let i=0;i<2;i++){
        const dispatch=async(request,mode)=>{
            const url=new URL(request.url),path=url.pathname,method=request.method;
            const body=new Uint8Array(await request.arrayBuffer());
            const key=name=>request.headers.get(name)||'';
            const type=key('content-type'),auth=key('authorization')==='Bearer sample-only';
            const custom=key('x-lab')==='raven',cookie=key('cookie').split(/;\s*/).includes('sample=green');
            trace({mode,method,path,bytes:body.length,custom,auth,cookie,other:i===1});
            const headers={'Cache-Control':'no-store','X-Lab-Verb':method,'X-Lab-Auth':auth?'yes':'no',
                'X-Lab-Custom':custom?'yes':'no','X-Lab-Cookie':cookie?'yes':'no','X-Lab-Bytes':String(body.length),
                'X-Lab-Type':type||'none','X-Lab-Route':path+url.search,'Content-Type':type||'text/plain; charset=utf-8'};
            let data=body.length?body:Buffer.from('café / 雪'),status=200;
            let tail;
            if(path.startsWith('/encoded/')){
                const kind=path.slice(9);
                const raw=Buffer.from('ledger / 雪 / 175');
                headers['X-Lab-Accept']=key('accept-encoding')||'none';
                headers['Content-Encoding']=kind==='raw'?'deflate':kind==='stack'?'deflate, gzip':kind==='unknown'?'custom':kind==='zlib'?'deflate':'gzip';
                switch(kind){
                    case 'zlib':data=deflateSync(raw);break;
                    case 'raw':data=deflateRawSync(raw);break;
                    // Different zlib versions emit different valid inner streams.
                    // Pin a raw DEFLATE stream so clients can check every byte that
                    // remains after decoding only the outer content coding.
                    case 'stack':data=gzipSync(Buffer.from('y0lNSU8tUtBXeDl7lYK+gqG5KQA=','base64'));break;
                    case 'unknown':data=raw;break;
                    case 'bad':data=gzipSync(raw).subarray(0,10);break;
                    case 'long':data=gzipSync(Buffer.alloc(98304,0x42));break;
                    case 'gzip':data=Buffer.from('H4sIAAAAAAAAE8tJTUlPLVLQV3g5e5WCvoKhuSkAhC9FvxIAAAA=','base64');break;
                    default:return new Response('unknown encoding fixture',{status:404});
                }
                headers['Content-Length']=String(data.length);
            }else if(path==='/trailers/redirect'){
                status=307;headers.Location='./final';tail={'X-Stale':'redirect'};
            }else if(path==='/trailers/empty'){
                headers['X-Line']='before';
            }else if(['/trailers/final','/trailers/reject','/trailers/body'].includes(path)){
                status=path==='/trailers/reject'?422:200;
                headers['X-Line']='before';
                tail={'X-Round':'5','x-Line':'after','X-Dup':['a','b'],'X-Size':String(body.length)};
            }else if(path==='/payload/link'&&payloads.has('/payload/chunk')){
                status=307;headers.Location='./chunk';data=null;
            }else if(method==='GET'&&payloads.has(path)){
                data=payloads.get(path);headers['Content-Type']='application/octet-stream';
                headers.ETag='"'+data.length+'-'+data[0]+'"';
            }else if(path==='/tile.png'){data=png();headers['Content-Type']='image/png'}
            else if(path==='/blank.wav'){data=silence();headers['Content-Type']='audio/wav'}
            else if(path==='/empty'){status=204;data=null}
            else if(path==='/cached'){
                headers.ETag='"slot-11"';
                if(key('if-none-match')===headers.ETag&&key('accept-language')==='fr-CA'){status=304;data=null}
            }else if(path==='/partial'){
                if(key('range')==='bytes=1-4'){
                    status=206;headers['Content-Range']='bytes 1-4/6';data=Buffer.from('bcde');
                }else data=Buffer.from('abcdef');
            }
            else if(path==='/bytes'){data=Buffer.from([0,131,255,65,64,63,7,11,17,23,31,47,77]);headers['Content-Type']='application/octet-stream'}
            else if(path==='/latin'){data=Buffer.from([99,97,102,233]);headers['Content-Type']='text/plain; charset=ISO-8859-1'}
            else if(path==='/large'){data=Buffer.alloc(1050000,57)}
            else if(path==='/session')headers['Set-Cookie']='sample=green; Max-Age=300; Path=/; HttpOnly';
            else if(path==='/session/end')headers['Set-Cookie']='sample=green; Max-Age=0; Path=/';
            else if(path==='/slow')await new Promise(resolve=>setTimeout(resolve,1600));
            else if(/^\/redirect\/(300|301|302|303|307|308)$/.test(path)){
                status=Number(path.slice(-3));headers.Location='../echo?arrived='+status;
            }else if(path==='/with-fragment'){status=302;headers.Location='/echo#second'}
            else if(path==='/hop'){status=307;headers.Location='/redirect/308'}
            else if(path==='/loop'){status=302;headers.Location='/loop'}
            else if(path==='/cross'){status=302;headers.Location=origins[1]+'/echo'}
            else if(path==='/missing'){status=404;data=Buffer.from('missing')}
            else if(path==='/bad'){status=422;data=Buffer.from('invalid')}
            else if(path==='/merge'){status=200;headers['X-Lab-Merged']='1'}
            else if(path!=='/echo'){status=404;data=Buffer.from('unknown route')}
            if(tail)headers.Trailer=Object.keys(tail).join(', ');
            else if(data!=null)headers['Content-Length']=String(data.length);
            const response=new Response(method==='HEAD'?null:data,{status,headers});
            if(tail)tails.set(response,tail);
            return response;
        };
        let handle,origin;
        const server=createServer(async(req,res)=>{
            const invalid=()=>{res.writeHead(400);res.end()};
            if(req.headers.host!==origin.slice(7)||!wired.has(req.method)||!req.url.startsWith('/')||req.url.startsWith('//'))return invalid();
            try{
                const chunks=[];
                let n=0;
                for await(const chunk of req){n+=chunk.length;if(n>4_000_000)return invalid();chunks.push(chunk)}
                const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:n?Buffer.concat(chunks):undefined,redirect:'manual'});
                if(new URL(request.url).origin!==origin)return invalid();
                versions.set(request,req.httpVersion);
                const result=req.url===endpointPath?await handle(request):await dispatch(request,'direct');
                const buffer=Buffer.from(await result.arrayBuffer());
                const hdr=Object.fromEntries(result.headers.entries()),tail=tails.get(result);
                if(tail&&(req.method==='HEAD'||req.httpVersion!=='1.1'))delete hdr.trailer;
                res.writeHead(result.status,hdr);
                if(tail&&hdr.trailer){
                    res.write(buffer);
                    res.addTrailers(tail);
                    res.end();
                }else res.end(buffer);
            }catch{if(!res.headersSent)invalid();else res.destroy()}
        });
        await new Promise((resolve,reject)=>server.once('error',reject).listen(ports[i],'127.0.0.1',resolve));
        origin='http://127.0.0.1:'+server.address().port;
        origins.push(origin);servers.push(server);
        handle=createPolySpecsEndpoint({origin,allowHttp:true,maxRequestBytes:4_000_000,
            connectionVersion:request=>versions.get(request),
            responseTrailers:result=>Object.entries(tails.get(result)??{})
                .flatMap(([name,data])=>[data].flat().map(value=>[name,value])),
            dispatch:request=>dispatch(request,'adapter')});
    }
    return {origins,close:()=>Promise.all(servers.map(server=>new Promise(resolve=>{
        server.close(resolve);server.closeAllConnections();
    })))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const lab=await startHttpLab({trace:row=>console.log(JSON.stringify(row))});
    console.log('loopback',...lab.origins.map(s=>new URL(s).port));
    const stop=()=>lab.close();
    process.once('SIGINT',stop);process.once('SIGTERM',stop);
    setTimeout(stop,60*60*1000).unref();
}
