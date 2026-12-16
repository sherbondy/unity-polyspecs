// Local validation server. Only bytes verified by the local player and
// signed bundle comparison qualify. No request path reaches a filesystem.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startHttpLab} from './http-lab.mjs';
import {verifyBundle} from './bundle-evidence.mjs';
const proof=JSON.parse(readFileSync('Validation/simulator/bundle.json'));
verifyBundle(proof);
const payloads=new Map();
for(const key of ['index.txt','raw','chunk','full','manifest']){
    const data=readFileSync('.work/SampleLab/Assets/StreamingAssets/ArchiveCheck/'+key);
    if(createHash('sha256').update(data).digest('hex')!==proof.player.assets[key])
        throw Error('Regenerate the bundle comparison for '+key);
    payloads.set('/payload/'+key,data);
}
const ports=process.argv.length>2?process.argv.slice(2).map(Number):undefined;
const lab=await startHttpLab({payloads,ports,trace:r=>console.log(JSON.stringify(r))});
console.log('loopback',...lab.origins.map(s=>new URL(s).port));
const stop=()=>lab.close();
process.once('SIGINT',stop);process.once('SIGTERM',stop);
setTimeout(stop,60*60*1000).unref();
