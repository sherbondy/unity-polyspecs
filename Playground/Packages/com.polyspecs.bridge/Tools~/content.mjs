// Validate a Standalone export with optional binary media. No npm packages
// are required. Only --check-url reads from the explicitly named origin.
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const digest=data=>createHash('sha256').update(data).digest('hex');
function requireValue(ok,why){
    if(!ok)throw Error(why);
}
function file(path,limit,expected=null){
    const stat=lstatSync(path);
    requireValue(stat.isFile()&&stat.size<=limit&&stat.size>0&&(expected===null||stat.size===expected),
        'Expected a regular file with the correct size at '+path);
    return readFileSync(path);
}
function indexBase(value){
    const base=new URL(value);
    requireValue(base.href===value&&!base.username&&!base.password&&!base.search&&!base.hash&&
        !/[?#]/.test(value)&&/^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(base.pathname)&&
        (base.protocol==='https:'||base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port),
        'Expected an HTTPS directory or a Simulator loopback URL with an explicit port');
    return base;
}

// The report is the developer's local record of a completed build. This
// comparison complements independent SPK signature and identity checks.
export function contentIndex(directory){
    const root=resolve(directory);
    const report=JSON.parse(file(join(root,'report.json'),128*1024*1024));
    requireValue(report.accepted===true&&report.signatureVerified===true&&
        report.mode==='Standalone'&&report.packageBytes<=report.budgetBytes,
        'Build and verify the signed Standalone package first');
    const packageFile=file(join(root,'PolySpecs.spk'),25000000,report.packageBytes);
    requireValue(digest(packageFile)===report.sha256,'Package differs from report.json');
    const index=file(join(root,'content.json'),32*1024*1024);
    requireValue(digest(index)===report.contentSha256,'Content index differs from report.json');
    const {version,base:address,pages,entries}=JSON.parse(index);
    const base=indexBase(address);
    requireValue(version===1&&Array.isArray(entries)&&entries.length&&Array.isArray(pages)&&pages.length,
        'Missing version 1 media index');
    const folder=join(root,'Content');
    requireValue(lstatSync(folder).isDirectory(),'Expected Content directory');
    const allowed=new Map();
    let bytes=0;
    for(const [hash,size] of pages){
        requireValue(typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&Number.isInteger(size)&&
            size>0&&size<=2097152,'Invalid page');
        const name=hash+'.bin';
        requireValue(!allowed.has(name)||allowed.get(name).size===size,'Inconsistent duplicate page');
        allowed.set(name,{hash,size});
        bytes+=size;
    }
    const length=entries.reduce((n,[,,size])=>{
        requireValue(Number.isSafeInteger(size)&&size>0&&size<=2147483647,'Invalid media entry');
        return n+size;
    },0);
    requireValue(Number.isSafeInteger(bytes)&&bytes===length&&bytes===report.contentBytes&&
        allowed.size===report.contentFiles,'Media counts differ from report.json');
    function read(name){
        requireValue(allowed.has(name),'Unknown media page');
        const {hash,size}=allowed.get(name);
        const data=file(join(folder,name),2097152,size);
        requireValue(digest(data)===hash,'Local digest mismatch for '+name);
        return data;
    }
    for(const name of allowed.keys())read(name);
    return {base,allowed,read,requests:pages.length,bytes,packageBytes:report.packageBytes};
}

export async function checkHost(index,expected,request=globalThis.fetch){
    const base=indexBase(expected);
    requireValue(index.base.href===base.href,'Pass the exact Content URL from this build, including its trailing slash');
    for(const [name,{hash,size}] of index.allowed){
        const url=base.href+name;
        const control=new AbortController();
        const timeout=setTimeout(()=>control.abort(),45000);
        try{
            const response=await request(url,{method:'GET',credentials:'omit',redirect:'error',
                cache:'no-store',signal:control.signal});
            requireValue(response.status===200&&response.url===url&&response.body,'Expected a direct 200 response');
            const sha=createHash('sha256');
            let count=0;
            for await(const chunk of response.body){
                count+=chunk.byteLength;
                requireValue(count<=size,'Larger than expected');
                sha.update(chunk);
            }
            requireValue(count===size,'Truncated page');
            requireValue(sha.digest('hex')===hash,'Remote digest mismatch');
        }catch(error){
            throw Error('Cannot verify '+name+' ('+error.message+')');
        }finally{
            clearTimeout(timeout);
            control.abort();
        }
    }
}
export function serve(index){
    const {base}=index;
    requireValue(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port,
        'Use an exported Simulator loopback URL with an explicit port');
    const server=createServer((req,res)=>{
        const name=req.url.slice(base.pathname.length);
        if(req.method!=='GET'||req.headers.host!==base.host||!req.url.startsWith(base.pathname)||!index.allowed.has(name)){
            res.writeHead(404);res.end();return;
        }
        try{
            const data=index.read(name);
            res.writeHead(200,{'content-type':'application/octet-stream','content-length':data.length,
                'x-content-type-options':'nosniff','cache-control':'no-store'});
            res.end(data);
        }catch{
            res.writeHead(500);res.end('Content unavailable');
        }
    });
    return server.listen(Number(base.port),'127.0.0.1');
}
export async function main([dir,mode,url,...rest]){
    requireValue(dir&&!rest.length&&(mode==null||mode==='--serve'&&url==null||mode==='--check-url'&&url),
        'Usage: node content.mjs BUILD_FOLDER [--serve | --check-url EXACT_CONTENT_URL]');
    const index=contentIndex(dir);
    console.log('Verified',index.packageBytes,'signed package bytes and',index.allowed.size,
        'local files,',index.requests,'requests,',index.bytes,'media bytes per launch');
    if(mode==='--check-url'){
        await checkHost(index,url);
        console.log('Verified every hosted file at',index.base.href);
    }else if(mode==='--serve'){
        const server=serve(index);
        server.on('listening',()=>console.log('Ready',index.allowed.size,index.base.href));
        const stop=()=>{server.close();server.closeAllConnections()};
        process.once('SIGINT',stop);
        process.once('SIGTERM',stop);
    }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
    main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1});
}
