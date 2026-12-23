// Compare what an anonymous visitor receives with the files approved by
// the build. The checking job has no Pages write access or release token.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

async function check(url,file,request){
    const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(45000)});
    if(response.status!==200||!response.body){
        await response.body?.cancel();
        throw Error('HTTP '+response.status);
    }
    const hash=createHash('sha256');
    let bytes=0;
    for await(const piece of response.body){
        bytes+=piece.byteLength;
        if(bytes>file.bytes)throw Error('Response is larger than the release file');
        hash.update(piece);
    }
    assert.equal(bytes,file.bytes,'Incomplete or stale response');
    assert.equal(hash.digest('hex'),file.sha256,'Content differs from the checked release');
}

export async function verifyPublication(site,{base,version,files},{request=fetch,wait=delay,attempts=10}={}){
    const root=new URL(site.endsWith('/')?site:site+'/');
    assert(Number.isInteger(attempts)&&attempts>0);
    assert.equal(root.protocol,'https:','Enable HTTPS for the Pages site');
    assert.equal(root.href,root.origin+base+'/','Deployment path differs from the build');
    assert.match(version,/^\d+\.\d+\.\d+$/);
    assert(files.length&&files.some(file=>file.path==='downloads/packages.json'));
    const pending=new Map();
    for(const file of files){
        const url=new URL(file.path,root);
        assert.equal(url.href,root.href+file.path,'Invalid public path');
        assert(!pending.has(file.path),'Duplicate public path');
        assert.match(file.sha256,/^[0-9a-f]{64}$/);
        assert(Number.isSafeInteger(file.bytes)&&file.bytes>0);
        pending.set(file.path,{url,file});
    }
    // Edge caches can update separately. Only retry outstanding paths, so
    // an old HTML page never causes repeated downloads of an entire SDK.
    for(let round=1;round<=attempts;round++){
        const errors=[];
        const queue=[...pending.values()];
        async function worker(){
            while(queue.length){
                const {url,file}=queue.shift();
                try{
                    await check(url,file,request);
                    pending.delete(file.path);
                }catch(error){errors.push(url.href+' — '+error.message)}
            }
        }
        await Promise.all([worker(),worker(),worker()]);
        if(!errors.length)return files.length;
        if(round===attempts)throw Error(errors.join('\n'));
        console.warn('Waiting for '+pending.size+' file(s) on '+root.hostname);
        await wait(15000);
    }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const {SITE,PUBLICATION,TAG}=process.env;
    const proof=JSON.parse(PUBLICATION);
    assert.equal('v'+proof.version,TAG);
    const count=await verifyPublication(SITE,proof);
    console.log('Verified '+count+' live files for '+TAG+' on '+SITE);
}
