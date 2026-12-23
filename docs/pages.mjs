// Stage only the checked public manual. A Pages deployment can be mounted at
// the account root (custom domain) or under the repository name (project URL).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {appendFileSync,constants,copyFileSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';

const source='docs/dist';
const read=name=>readFileSync(join(source,name),'utf8');
const packages=()=>JSON.parse(read('downloads/packages.json'));
const downloads=kit=>[{...kit,file:kit.bundle},kit.starter,...kit.packages];

export function verifyRelease(release,tag){
    const kit=packages();
    assert.match(tag,/^v\d+\.\d+\.\d+$/);
    assert.equal(tag,'v'+kit.version,'Documentation version differs from the release tag');
    assert.equal(release.tag_name,tag,'Only the latest stable release can replace the website');
    assert.equal(release.prerelease,false);
    assert.equal(release.draft,false);
    const files=downloads(kit);
    for(const {file,bytes,sha256} of files){
        const asset=release.assets.find(item=>item.name===file);
        assert.equal(asset?.state,'uploaded','Missing release asset '+file);
        const body=readFileSync(join(source,'downloads',file));
        const hash=createHash('sha256').update(body).digest('hex');
        assert.equal(body.length,bytes,file);
        assert.equal(asset.size,bytes,file);
        assert.equal(hash,sha256,file);
        assert.equal(asset.digest,'sha256:'+hash,'Release download differs from the manual for '+file);
    }
    return files.length;
}

export function stagePages(output,base){
    assert(typeof base==='string'&&/^(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)?$/.test(base),'Unexpected Pages base path');
    // Require a new directory. Never change the offline manual or a previous build.
    const files=readdirSync(source,{recursive:true,withFileTypes:true});
    mkdirSync(output);
    let links=0,pages=0;
    const route=path=>{
        if(!/^\/(?!\/)/.test(path))return path;
        links++;
        return base+path;
    };
    for(const item of files){
        const path=relative(source,join(item.parentPath,item.name));
        assert(!item.name.startsWith('.')&&!item.isSymbolicLink(),'Unexpected public path '+path);
        if(item.isDirectory())continue;
        assert(item.isFile(),path);
        const dest=join(output,path);
        mkdirSync(dirname(dest),{recursive:true});
        if(path.endsWith('.html')){
            // Keep hashes, code examples, JSON payloads and XR device paths intact.
            const html=read(path).replace(/(\s(?:href|src|data-url|action|poster)=["'])(\/(?!\/))/g,
                (_,attr,slash)=>attr+route(slash));
            writeFileSync(dest,html);
            pages++;
        }else if(path.endsWith('.css')){
            writeFileSync(dest,read(path).replace(/(url\(\s*["']?)(\/(?!\/))/g,(_,start,slash)=>start+route(slash)));
        }else if(path==='downloads/history.json'){
            const history=JSON.parse(read(path));
            writeFileSync(dest,JSON.stringify(history,(key,value)=>key==='url'?route(value):value,2)+'\n');
        }else copyFileSync(join(source,path),dest,constants.COPYFILE_FICLONE);
    }
    return {version:packages().version,base,pages,links};
}

// Carry fingerprints from the checked build to a read-only job. This catches
// a stale deployment even when a documentation correction keeps the same tag.
export function publication(output,base){
    const kit=JSON.parse(readFileSync(join(output,'downloads/packages.json'),'utf8'));
    const paths=['','start/','bindings/unityengine/','engine/','downloads/','archive/',
        'assets/styles.css','assets/guide.js','assets/search.json','downloads/packages.json','downloads/history.json'];
    const files=paths.map(path=>{
        const data=readFileSync(join(output,path===''||path.endsWith('/')?path+'index.html':path));
        return {path,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')};
    });
    for(const {file,bytes,sha256} of downloads(kit))files.push({path:'downloads/'+file,bytes,sha256});
    return {base,version:kit.version,files};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const [output,base,metadata,tag]=process.argv.slice(2);
    const assets=verifyRelease(JSON.parse(readFileSync(metadata,'utf8')),tag);
    console.log({...stagePages(output,base),assets});
    if(process.env.GITHUB_OUTPUT){
        appendFileSync(process.env.GITHUB_OUTPUT,'publication='+JSON.stringify(publication(output,base))+'\n');
    }
}
