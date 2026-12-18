import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fromMediaProject,fromProject} from '../tools/runtime.mjs';
import {runInNewContext} from 'node:vm';

const src=readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/contentPages.js',import.meta.url),'utf8');
const queue=runInNewContext(src+';polyContentQueue');
const digest=d=>createHash('sha256').update(d).digest();
const next=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(override={}){
    const pages=[Buffer.from([1,2,3]),Buffer.from([4]),Buffer.from([5,6,7,8,9])];
    const base='https://assets.example.org/v1/';
    const manifest={version:1,base,pages:pages.map(p=>[digest(p).toString('hex'),p.length]),
        entries:[['mesh',0,1],['image','pattern',5],['audio','sound',2],['i','draw',1]]};
    const files=new Map(manifest.pages.map(([hash],i)=>[base+hash+'.bin',pages[i]]));
    const doc={mutableMeshes:[{bytes:null}],textures:{pattern:null},meshes:{draw:{i:null}}};
    const tracks={sound:{encoded:true,bytes:null}};
    const history=[],served=[];
    let starts=0;
    const host={
        encode:b=>Buffer.from(b).toString('base64'),
        digest:async b=>digest(b),
        fetch:async(url,config)=>{
            assert.equal(config.redirect,'error');assert.equal(config.method,'GET');
            served.push(url);
            return {url,status:200,bytes:async()=>files.get(url)};
        },
        status:(...a)=>history.push(a),
        finish(){starts++},
        ...override
    };
    const job=()=>queue(manifest,doc,tracks,host);
    return {job,doc,manifest,files,pages,tracks,host,served,history,starts:()=>starts};
}
async function tick(q,dt=.01){q.update(dt);await next()}
test('Binary pages preserve byte boundaries across opaque media, image and audio fields',async()=>{
    const s=fixture(),q=s.job();
    for(let i=0;i<3;i++){
        assert.equal(s.starts(),0);
        await tick(q);
    }
    assert.equal(s.doc.mutableMeshes[0].bytes,'AQ==');
    assert.equal(s.doc.textures.pattern,'AgMEBQY=');
    assert.deepEqual([...s.tracks.sound.bytes],[7,8]);
    assert.equal(s.doc.meshes.draw.i,'CQ==');
    await tick(q,60);q.retry();
    assert.equal(s.starts(),1);assert.equal(s.served.length,3);
    assert.deepEqual(s.history.at(-1),['ready',9,9,3,3,'']);
});
test('Lens buffers keep verified geometry binary and decode only images as base64',async()=>{
    let encodes=0;
    const s=fixture({binary:true,encode:b=>{encodes++;return Buffer.from(b).toString('base64')}});
    const q=s.job();
    for(let i=0;i<3;i++)await tick(q);
    assert.equal(encodes,1);
    assert.equal(s.doc.textures.pattern,'AgMEBQY=');
    for(const [data,bytes]of [[s.doc.mutableMeshes[0].bytes,[1]],[s.doc.meshes.draw.i,[9]],[s.tracks.sound.bytes,[7,8]]]){
        assert.equal(Object.prototype.toString.call(data),'[object Uint8Array]');
        assert.deepEqual([...data],bytes);
        assert.equal(data.byteOffset,0);assert.equal(data.buffer.byteLength,bytes.length);
    }
    for(const page of s.files.values())page.fill(0);
    assert.equal(s.doc.mutableMeshes[0].bytes[0],1);
    assert.equal(s.doc.meshes.draw.i[0],9);
});

test('Local runner reads the bundled scene once and retains JSON keys, Unicode and dense arrays',()=>{
    const dir=mkdtempSync(join(tmpdir(),'ps-packed-'));
    try{
        const path=join(dir,'Assets'),file=join(path,'PolyScene.json');
        mkdirSync(path);
        const js=`var polyConfig={data:JSON.parse(requireAsset('./PolyScene.json').getString()),program:[]};
function polyScene(doc){return {value:doc.items[65535],literal:doc['__proto__'],released:typeof polySceneText}}
polyHost(polyConfig,null);`;
        writeFileSync(join(path,'Bridge.js'),js);
        const doc={items:Array.from({length:65537},(_,i)=>i),name:'星と鏡 🪞',['__proto__']:'safe'};
        const bytes=JSON.stringify(doc);
        // A sidecar outside the signed project must never replace the asset.
        writeFileSync(join(dir,'scene.json'),'{}');
        assert.throws(()=>fromProject(dir),/ENOENT/);
        writeFileSync(file,bytes);
        const app=fromProject(dir);
        assert.equal(app.state.value,65535);assert.equal(app.state.literal,'safe');
        assert.equal(app.state.released,'undefined');
        assert.equal(app.doc.name,doc.name);
        assert.equal(app.doc.items.length,65537);
        writeFileSync(file,bytes.slice(0,-3));
        assert.throws(()=>fromProject(dir),/JSON/);
        if(process.platform!=='win32'){
            unlinkSync(file);symlinkSync(join(dir,'scene.json'),file);
            assert.throws(()=>fromProject(dir),/ELOOP|symbolic/i);
        }
    }finally{rmSync(dir,{recursive:true,force:true})}
});

test('Changed bytes, redirects, failed responses and lengths never activate unverified content',async()=>{
    for(const fault of [{bytes:async()=>Buffer.from([11])},{bytes:async()=>Buffer.alloc(2)},
        {url:'https://other.example.org/'},{status:404},{bytes:async()=>{throw Error('socket')}}]){
        const s=fixture(),q=s.job(),fetch=s.host.fetch;
        await tick(q);
        s.host.fetch=async(...args)=>({...await fetch(...args),...fault});
        await tick(q);await tick(q,1);await tick(q,2);await tick(q,300);
        assert.equal(s.starts(),0);assert.equal(s.served.length,4);
        assert.equal(s.doc.textures.pattern,null);
        assert.equal(s.history.at(-1)[0],'failed');assert.equal(s.history.at(-1)[1],3);
        s.host.fetch=fetch;q.retry();await next();await tick(q);
        assert.equal(s.served.length,6);assert.equal(s.starts(),1);
        assert.equal(s.doc.textures.pattern,'AgMEBQY=');
    }
});
test('A late fetch, digest or cancellation cannot consume a second page or re-launch the game',async()=>{
    for(const at of ['digest','fetch']){
        const s=fixture(),q=s.job(),orig=s.host[at];
        let release;
        s.host[at]=(...args)=>new Promise(r=>{release=()=>r(orig(...args))});
        await tick(q);
        await tick(q,46);
        s.host[at]=orig;
        await tick(q,2);
        release();await next();
        assert.equal(s.history.at(-1)[1],3);
        await tick(q);await tick(q);assert.equal(s.starts(),1);
    }
    let finish;
    const s=fixture({digest:b=>new Promise(r=>{finish=()=>r(digest(b))})}),q=s.job();
    await tick(q);q.close();finish();await next();await tick(q,99);
    assert.equal(s.doc.mutableMeshes[0].bytes,null);
    assert.equal(s.starts(),0);
});
test('Manifests cannot target code, properties outside the media tables, or an incorrect byte total',()=>{
    for(const change of [
        s=>s.manifest.entries[0][0]='program',s=>s.manifest.entries[1][1]='__proto__',
        s=>s.manifest.pages[1][0]='../media',s=>s.manifest.pages[0][1]=2097153,
        s=>s.manifest.entries[0][2]=2,s=>s.doc.mutableMeshes[0].bytes='present'
    ]){
        const s=fixture();change(s);assert.throws(s.job,/Invalid|Unknown/);
        assert.equal(s.served.length,0);
    }
});

test('Local replay verifies the emitted media before starting and reads no alternate pages',async()=>{
    const dir=mkdtempSync(join(tmpdir(),'ps-pages-'));
    const {manifest,tracks,doc,files}=fixture();
    const key='abaabc1234abaabc1234';
    tracks[key]=tracks.sound;
    delete tracks.sound;
    manifest.entries[2][1]=key;
    const project=join(dir,'Project'),media=join(dir,'Content');
    const path=url=>join(media,url.split('/').at(-1));
    try{
        mkdirSync(media);
        mkdirSync(join(project,'Assets'),{recursive:true});
        for(const [url,bytes] of files)writeFileSync(path(url),bytes);
        const js=src+'\nconst polyTracks='+JSON.stringify(tracks)+';\n'+
            'const polyConfig='+JSON.stringify({content:manifest,data:doc})+';\n'+
            'function polyScene(doc,program,api){return {clip:api.clipData("'+key+'")}}\n'+
            'polyHost(polyConfig,polyTracks)';
        writeFileSync(join(project,'Assets','Bridge.js'),js);
        assert.throws(()=>fromProject(project),/fromMediaProject/);
        const replay=await fromMediaProject(project);
        assert.equal(replay.doc.textures.pattern,'AgMEBQY=');
        assert.deepEqual([...replay.state.clip],[7,8]);
        assert.deepEqual([...replay.doc.mutableMeshes[0].bytes],[1]);
        assert.deepEqual([...replay.doc.meshes.draw.i],[9]);
        const page=path([...files.keys()][1]);
        writeFileSync(page,Buffer.from([0]));
        await assert.rejects(fromMediaProject(project),/page 2 of 3.*hash/);
        writeFileSync(page,Buffer.alloc(2097153));
        await assert.rejects(fromMediaProject(project),/page 2 of 3.*download/);
        unlinkSync(page);
        await assert.rejects(fromMediaProject(project),/page 2 of 3.*download/);
        if(process.platform!=='win32'){
            writeFileSync(join(dir,'elsewhere'),Buffer.from([4]));
            symlinkSync(join(dir,'elsewhere'),page);
            await assert.rejects(fromMediaProject(project),/page 2 of 3.*download/);
        }
    }finally{rmSync(dir,{recursive:true,force:true})}
});

import {contentIndex,checkHost,serve} from '../Playground/Packages/com.polyspecs.bridge/Tools~/content.mjs';
const hex=bytes=>digest(bytes).toString('hex');
function build(t){
    const root=mkdtempSync(join(tmpdir(),'polyspecs-media-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const {manifest,files}=fixture();
    const blob=Buffer.from('locally verified bytes');
    // Repeated binary pages cost one file but more than one request.
    manifest.pages.push(manifest.pages[0]);
    manifest.entries.push(['v','draw',3]);
    mkdirSync(join(root,'Content'));
    for(const [url,data] of files)writeFileSync(join(root,'Content',url.split('/').at(-1)),data);
    const index=JSON.stringify(manifest);
    const report={accepted:true,signatureVerified:true,mode:'Standalone',packageBytes:blob.length,
        budgetBytes:23000000,sha256:hex(blob),contentBytes:12,contentFiles:3,contentSha256:hex(index)};
    writeFileSync(join(root,'report.json'),JSON.stringify(report));
    writeFileSync(join(root,'content.json'),index);
    writeFileSync(join(root,'PolySpecs.spk'),blob);
    return {root,files,manifest,report};
}
test('SDK media tool validates the exact package, index, every unique local file and repeat transfer cost',t=>{
    const {root,report,manifest}=build(t);
    const index=contentIndex(root);
    assert.equal(index.bytes,12);
    assert.equal(index.requests,4);
    assert.equal(index.allowed.size,3);
    assert.throws(()=>index.read('../report.json'),/Unknown media page/);
    assert.throws(()=>serve(index),/Simulator loopback/);
    const reportPath=join(root,'report.json');
    for(const [key,value,pattern] of [
        ['signatureVerified',false,/signed Standalone/],
        ['accepted',false,/signed Standalone/],
        ['sha256','',/Package differs/],
        ['contentSha256',report.sha256,/index differs/],
        ['contentBytes',9,/counts differ/],
        ['contentFiles',4,/counts differ/],
    ]){
        writeFileSync(reportPath,JSON.stringify({...report,[key]:value}));
        assert.throws(()=>contentIndex(root),pattern);
    }
    writeFileSync(reportPath,JSON.stringify(report));
    const key=manifest.pages[0][0]+'.bin';
    writeFileSync(join(root,'Content',key),Buffer.from([9,9,9]));
    assert.throws(()=>contentIndex(root),/Local digest mismatch/);
    assert.throws(()=>index.read(key),/Local digest mismatch/);
    if(process.platform!=='win32'){
        unlinkSync(join(root,'Content',key));
        writeFileSync(join(root,'real'),Buffer.from([1,2,3]));
        symlinkSync(join(root,'real'),join(root,'Content',key));
        assert.throws(()=>contentIndex(root),/regular file/);
    }
});
test('SDK media preflight requires opt-in to the exact origin, direct results and bounded matching bytes',async t=>{
    const {root,files,manifest:{base}}=build(t);
    const index=contentIndex(root);
    let calls=0;
    async function fetchPage(url,init){
        calls++;
        assert.equal(init.method,'GET');
        assert.equal(init.credentials,'omit');
        assert.equal(init.redirect,'error');
        assert(!init.signal.aborted);
        const data=files.get(url);
        assert(data);
        return {url,status:200,body:[data.subarray(0,1),data.subarray(1)]};
    }
    await assert.rejects(checkHost(index,base+'other/',fetchPage),/exact Content URL/);
    await assert.rejects(checkHost(index,base+'?key=123',fetchPage),/HTTPS directory/);
    assert.equal(calls,0);
    await checkHost(index,base,fetchPage);
    assert.equal(calls,3);
    for(const [patch,pattern] of [
        [{status:404},/direct 200/],[{url:base+'other'},/direct 200/],
        [{body:[]},/Truncated/],[{body:[Buffer.alloc(4)]},/Larger/],
        [{body:[Buffer.alloc(3)]},/Remote digest mismatch/]
    ])await assert.rejects(checkHost(index,base,async(...args)=>({...await fetchPage(...args),...patch})),pattern);
});
