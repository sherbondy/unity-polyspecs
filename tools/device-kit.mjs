// Stage fresh Lens Studio projects for local device testing. Never include a
// local host Lens, a development key, editor tools or Lens Studio caches.
import { readFileSync, existsSync, mkdirSync, copyFileSync, readdirSync, lstatSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const [name,...requested]=process.argv.slice(2);
assert.match(name||'',/^[A-Za-z0-9_-]+$/,'Usage: node tools/device-kit.mjs <new-folder-name> [slug ...]');
const where=join('Builds',name);
const src=readFileSync('Playground/Builds/latest-arcade.txt','utf8').trim();
const reports=JSON.parse(readFileSync('Validation/arcade.json'));
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const chosen=requested.length?requested:reports.map(x=>x.slug);
const staged=[];
for(const slug of chosen){
    const manifest=reports.find(x=>x.slug===slug);
    assert(manifest&&/^[a-z0-9-]+$/.test(slug),'Run node tools/arcade.mjs --write first');
    const directory=join(src,slug);
    const report=JSON.parse(readFileSync(join(directory,'report.json')));
    assert(report.mode==='Standalone'&&report.signatureVerified&&report.accepted&&report.packageBytes<=25_000_000);
    assert.equal(digest(join(directory,'PolySpecs.spk')),manifest.sha256);
    assert.equal(digest(join(directory,'Project/Assets/Bridge.js')),manifest.scriptSha256);
    assert(!/Hand ray \+ hover|function\s+polyLive\(/.test(readFileSync(join(directory,'Project/Assets/Bridge.js'),'utf8')));
    const title=slug.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
    const dest=join(where,title);
    assert(!existsSync(dest),'Refusing to overwrite '+dest);
    const files=[];
    function stage(path,rel){
        const info=lstatSync(path);
        assert(!info.isSymbolicLink(),'No symlinks in a device kit');
        if(info.isDirectory()){
            for(const entry of readdirSync(path))if(!entry.startsWith('.'))stage(join(path,entry),join(rel,entry));
        }else{
            assert(!/\.(pem|key|p12|pfx|crt|cer|spk|keystore|log|env)$/i.test(path));
            if(info.size<15e6)assert(!/PRIVATE KEY-----|\/Users\/|wss?:\/\/(?:192\.168|127\.0\.0|10\.)/.test(readFileSync(path,'latin1')));
            files.push([path,join(dest,rel)]);
        }
    }
    for(const rel of ['Assets','PolySpecs.esproj'])stage(join(directory,'Project',rel),rel);
    for(const rel of ['PolySpecs.spk','report.json'])files.push([join(directory,rel),join(dest,rel)]);
    staged.push({dest,files,manifest});
}
for(const {dest,files,manifest} of staged){
    for(const [from,to] of files){mkdirSync(dirname(to),{recursive:true});copyFileSync(from,to);}
    assert.equal(digest(join(dest,'PolySpecs.spk')),manifest.sha256);
    console.log(dest,manifest.packageBytes,'bytes');
}
