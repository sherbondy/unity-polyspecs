// Optional network audit. The normal build and CI use the pinned, offline
// index. Persist only URLs, anchor names and the time of a successful check.
import {readFileSync,mkdirSync,writeFileSync,renameSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {bindings} from '../docs/reference.mjs';
import {namespaceReference,unityReference,splitCall,memberName,sourceRoot} from '../docs/symbols.mjs';
import {namespaces} from '../docs/binding-tree.mjs';
import {reference} from '../docs/bindings.mjs';

const refs=JSON.parse(readFileSync('docs/unity-links.json','utf8'));
const targets=new Map(),run=promisify(execFile);
const cache='.work/binding-pages/';
const refresh=process.argv.includes('--refresh'),offline=process.argv.includes('--offline');
if(refresh&&offline)throw Error('Choose --refresh or --offline');
function add(link){
    if(!link||link[1].startsWith('/'))return;
    const url=new URL(link[1]);
    const unitySource=url.href.startsWith(sourceRoot)&&url.pathname.endsWith('.cs');
    if(url.protocol!=='https:'||(!unitySource&&!['docs.unity3d.com','learn.microsoft.com'].includes(url.host)))
        throw Error('Unexpected reference '+url.href);
    const id=decodeURIComponent(url.hash.slice(1));
    url.hash='';
    if(!targets.has(url.href))targets.set(url.href,new Set());
    if(id)targets.get(url.href).add(id);
}
for(const item of namespaces)add(namespaceReference(refs,item.name));
for(const [key,value] of Object.entries(bindings)){
    add(reference(key));
    for(const name of value.split(' '))add(reference(key,memberName(name)));
}
for(const [call] of JSON.parse(readFileSync('Validation/usage.json','utf8')).members){
    const [type,key]=splitCall(call);
    const link=unityReference(refs,type,memberName(key))||unityReference(refs,type);
    if(!link)throw Error('Missing survey reference for '+call);
    add(link);
}
// Includes unlisted calls which link from the usage survey.
for(const [key,[,,members]] of Object.entries(refs.types)){
    add(unityReference(refs,key));
    for(const name of Object.keys(members))add(unityReference(refs,key,name));
}

mkdirSync(cache,{recursive:true});
let visited=0,failures=0,fragments=0,cached=0;
const pages=targets.entries();
async function worker(){
    for(const [url,ids] of pages){
        fragments+=ids.size;
        const file=cache+createHash('sha256').update(url).digest('hex')+'.json';
        if(!refresh){
            try{
                const receipt=JSON.parse(readFileSync(file,'utf8'));
                if(receipt.url===url&&Date.now()-statSync(file).mtimeMs<7*86400000&&
                    [...ids].every(id=>receipt.anchors.includes(id))){cached++;continue}
            }catch{/* Missing or expired result. */}
        }
        if(offline){failures++;console.error('Unchecked',url);continue}
        try{
            visited++;
            const {stdout:html}=await run('curl',['-fsSL','--proto','=https','--compressed','--max-time','25',
                '--retry','1','--max-filesize','16777216',url],{maxBuffer:16777216});
            if(!html||/<title>[^<]*(Page Not Found|404 -|Access Denied)/i.test(html))throw Error('Unavailable page');
            if(ids.size){
                const actual=new Set(Array.from(html.matchAll(/\b(?:id|name)=["']([^"']+)["']/g),match=>match[1]));
                if(url.startsWith(sourceRoot)){
                    // GitHub builds line anchors in the browser. Check the
                    // matching lines of the pinned, raw source as well.
                    const raw=url.replace('https://github.com/Unity-Technologies/UnityCsReference/blob/',
                        'https://raw.githubusercontent.com/Unity-Technologies/UnityCsReference/');
                    const {stdout}=await run('curl',['-fsSL','--proto','=https','--compressed','--max-time','25',
                        '--retry','1','--max-filesize','4194304',raw],{maxBuffer:4194304});
                    const lines=stdout.split('\n');
                    for(const id of ids)if(/^L[1-9]\d*$/.test(id)&&lines[+id.slice(1)-1]?.trim())actual.add(id);
                }
                const missing=[...ids].filter(id=>!actual.has(id));
                if(missing.length)throw Error('Missing '+missing.join(', '));
            }
            writeFileSync(file+'.tmp',JSON.stringify({url,anchors:[...ids]}));
            renameSync(file+'.tmp',file);
        }catch(error){
            failures++;
            console.error(url,error.message.slice(0,320));
        }
        await delay(400);
    }
}
await Promise.all([worker(),worker()]);
console.log(targets.size,'pages,',fragments,'anchors,',cached,'cached,',visited,'fetched,',failures,'failed');
if(failures)process.exitCode=1;
