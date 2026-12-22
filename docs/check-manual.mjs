// Evidence links should track the checked-out version on GitHub and in
// the manual. Only site-specific destinations need a public origin.
import {route} from './render.mjs';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {dirname,join,normalize} from 'node:path';
import MarkdownIt from 'markdown-it';

const parse=new MarkdownIt({html:false,linkify:false});
const site='https://polyspecs.dev',git='https://github.com/sherbondy/unity-polyspecs';
const surfaces=['README.md','CONTRIBUTING.md','SECURITY.md','THIRD_PARTY_NOTICES.md',
    ...['Validation','Manual'].flatMap(dir=>readdirSync(dir).filter(f=>f.endsWith('.md')).map(f=>join(dir,f)))];
const urls=[],headings=new Map();
for(const file of surfaces){
    const tokens=parse.parse(readFileSync(file,'utf8'),{}),ids=new Set();
    for(const [i,t] of tokens.entries()){
        if(t.type==='heading_open'){
            const text=tokens[i+1].children.map(c=>c.content).join('').toLowerCase();
            ids.add(text.replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-'));
        }
        for(const node of t.children??[]){
            if(node.type==='link_open')urls.push([file,node.attrGet('href')]);
            if(node.type==='image')urls.push([file,node.attrGet('src')]);
        }
    }
    headings.set(file,ids);
}
export function checkManual(routes,files,links){
    const missing=[];
    // A comparison may link its baseline. Only allow tags included in the checked archive.
    const baselines=new Set(Object.keys(JSON.parse(readFileSync('docs/releases/archives.json','utf8')))
        .map(version=>git+'/releases/tag/v'+version));
    const release=JSON.parse(readFileSync('docs/dist/downloads/packages.json','utf8')).version;
    const manual=git+'/releases/download/v'+release+'/polyspecs-manual-'+release+'.zip';
    const packages=new Set(JSON.parse(readFileSync('docs/dist/downloads/history.json','utf8'))
        .flatMap(row=>[row.sdk,row.arcade,...(row.packages??[])].filter(Boolean).map(p=>p.url)));
    for(const [source,href] of [...urls,...links.filter(([,to])=>to.startsWith(git+'/'))]){
        let ref=href,isRepo=false;
        if(href.startsWith(git+'/')){
            if(href===git+'/releases'||href===git+'/releases/latest'||baselines.has(href))continue;
            // The archive verifier checks each ZIP and package path, version and checksum.
            if(source==='/archive/'&&packages.has(href))continue;
            if(source==='/downloads/'&&href===manual)continue;
            const match=href.slice(git.length).match(/^\/(blob|tree)\/main\/(.+)$/);
            if(!match){missing.push([source,href]);continue}
            isRepo=true;
            ref=match[2];
        }else if(href.startsWith(site+'/')){
            const {pathname,hash}=new URL(href);
            if(!files.has(pathname)&&!routes.has(pathname)||hash&&!routes.get(pathname)?.has(decodeURIComponent(hash.slice(1))))missing.push([source,href]);
            continue;
        }else if(/^[a-z]+:/i.test(href))continue;
        const [p,id]=ref.split('#');
        const path=!p?source:normalize(join(isRepo?'':dirname(source),decodeURIComponent(p)));
        if(source.startsWith('Manual/')&&p.startsWith('../Validation/')&&(path.endsWith('.json')||path.endsWith('.ndjson'))){
            const to=route(p);
            assert(to.startsWith('/reports/')&&files.has(to),href);
            assert(readFileSync(path).equals(readFileSync(join('docs/dist',to))),'Evidence differs from repository '+path);
        }
        if(isRepo&&path.endsWith('.cs')&&/^L[1-9]\d*$/.test(id)){
            const line=readFileSync(path,'utf8').split('\n')[Number(id.slice(1))-1];
            assert(line&&/\b(?:class|struct|enum|interface)\s+/.test(line),href);
            continue;
        }
        if(p.startsWith('/')||path.startsWith('../')||!existsSync(path)||id&&!headings.get(path)?.has(id))missing.push([source,href]);
    }
    assert.deepEqual(missing.slice(0,20),[],'broken repository links '+JSON.stringify(missing.slice(0,20)));
    console.log('Checked',urls.length,'links across',surfaces.length,'Markdown files');
}
