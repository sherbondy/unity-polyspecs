// Exercise a real project subpath even when the production site uses a custom
// domain. No request made by this browser may escape the staged public folder.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,relative,sep} from 'node:path';
import {chromium} from 'playwright-core';
import {publication,stagePages,verifyRelease} from '../docs/pages.mjs';
import {verifyPublication} from './check-publication.mjs';

const tmp=mkdtempSync(join(tmpdir(),'polyspecs-pages-'));
const root=join(tmp,'public'),base='/unity-polyspecs',origin='https://pages.test';
const read=path=>readFileSync(join(root,path),'utf8');
const prefix=origin+base;
const errors=[];

function checkFiles(){
    const files=new Set(readdirSync(root,{recursive:true,withFileTypes:true})
        .filter(e=>e.isFile()).map(e=>'/'+relative(root,join(e.parentPath,e.name)).split(sep).join('/')));
    const resolve=url=>{
        assert.equal(url.origin,origin,url.href);
        assert(url.pathname.startsWith(base+'/'),'Outside the project '+url.href);
        return decodeURIComponent(url.pathname.slice(base.length))+(url.pathname.endsWith('/')?'index.html':'');
    };
    function check(path){
        if(path.startsWith('https://')||path.startsWith('#'))return;
        assert(files.has(resolve(new URL(path,prefix+'/'))),'Missing file '+path);
    }
    for(const path of files){
        if(path.endsWith('.html')){
            for(const [,ref] of read(path).matchAll(/\s(?:href|src|data-url|action|poster)=["']([^"']+)["']/g))check(ref);
        }else if(path.endsWith('.css')){
            for(const [,ref] of read(path).matchAll(/url\(["']?(\/[^)'"]+)/g))check(ref);
        }
    }
    const history=JSON.parse(read('downloads/history.json'));
    for(const row of history){
        for(const item of [row.sdk,row.arcade,...(row.packages||[])])if(item?.url)check(item.url);
    }
    return {files,resolve};
}

async function checkPublication(assets){
    const proof=publication(root,base);
    const calls=new Map();
    let waits=0;
    async function request(url,options){
        assert.equal(options.redirect,'error');
        assert(url.href.startsWith(prefix+'/'));
        const path=url.pathname.slice(base.length+1);
        calls.set(path,1+(calls.get(path)||0));
        if(path===''&&calls.get(path)===1)return new Response('Old deployment');
        if(path==='assets/search.json'&&calls.get(path)===1)return new Response('Pending',{status:404});
        const file=path===''||path.endsWith('/')?path+'index.html':path;
        return new Response(readFileSync(join(root,file)));
    }
    const count=await verifyPublication(prefix,proof,{request,wait:async()=>waits++,attempts:2});
    assert.equal(count,proof.files.length);
    assert.equal(calls.size,count);
    assert.equal(waits,1);
    assert.equal(calls.get(''),2);
    assert.equal(calls.get('assets/search.json'),2);
    for(const asset of assets)assert.equal(calls.get('downloads/'+asset.name),1);
    const manifest=proof.files.find(f=>f.path==='downloads/packages.json');
    const onlyManifest={...proof,files:[manifest]};
    const wrong={attempts:1,request:async()=>new Response(new Uint8Array(manifest.bytes))};
    await assert.rejects(verifyPublication(prefix,onlyManifest,wrong),/Content differs/);
    await assert.rejects(verifyPublication(origin,onlyManifest,wrong),/Deployment path/);
    await assert.rejects(verifyPublication(prefix.replace('https:','http:'),onlyManifest,wrong),/HTTPS/);
    await assert.rejects(verifyPublication(prefix,{...proof,files:[manifest,{...manifest,path:'../'}]},wrong),/Invalid public path/);
}

async function exercise(page,{files,resolve}){
    const legacy='/downloads/polyspecs-arcade-0.1.0.zip';
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(String(error)));
    await page.route('**/*',route=>{
        try{
            const name=resolve(new URL(route.request().url()));
            if(name===legacy)return route.fulfill({path:join(root,'404.html'),status:404});
            assert(files.has(name),'Missing asset '+name);
            return route.fulfill({path:join(root,name)});
        }catch(error){errors.push(String(error));return route.abort()}
    });
    const go=path=>page.goto(prefix+path);
    const one=sel=>page.locator(sel).first();
    await go('/');
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.fonts.check('16px Geist')));
    await one('[data-search]').click();
    await one('#matches a').waitFor();
    await one('#matches a[href="'+base+'/start/"]').click();
    await page.waitForURL(prefix+'/start/');
    await go('/bindings/');
    await one('[data-binding-search]').fill('Transform.position');
    await one('[data-binding-hits] a').click();
    await page.waitForURL(prefix+'/bindings/unityengine/#type-transform--position');
    await one('#type-transform--position').waitFor();
    assert.match(await one('#type-transform--position a').getAttribute('href'),/^https:\/\/docs\.unity3d\.com\//);
    await go('/engine/');
    await one('a[data-module="PhysicsCore2D"]').click();
    await one('[data-engine] input[name=q]').fill('PhysicsWorld.CreateBody');
    await one('.ea-method code').waitFor();
    assert.equal(new URL(page.url()).pathname,base+'/engine/');
    await go('/physics-core-2d/');
    await page.locator('[data-arc-map]').getByText('285 / 320').waitFor();
    await page.getByRole('button',{name:'Second ball'}).click();
    assert.equal(await one('#arc-cursor').inputValue(),'182');
    await go(legacy);
    await page.waitForURL(prefix+'/archive/#v-0-1-0');
    assert.deepEqual(errors,[]);
}

let browser;
try{
    assert.throws(()=>stagePages(root,'/../other'));
    const report=stagePages(root,base);
    const checked=checkFiles();
    const tag='v'+report.version;
    const kit=JSON.parse(read('/downloads/packages.json'));
    const assets=[{...kit,file:kit.bundle},kit.starter,...kit.packages].map(item=>({
        name:item.file,size:item.bytes,digest:'sha256:'+item.sha256,state:'uploaded'
    }));
    const release={tag_name:tag,prerelease:false,draft:false,assets};
    assert.equal(verifyRelease(release,tag),assets.length);
    assert.throws(()=>verifyRelease({...release,prerelease:true},tag));
    assert.throws(()=>verifyRelease({...release,tag_name:'v0.0.0'},tag));
    assert.throws(()=>verifyRelease({...release,assets:assets.slice(1)},tag));
    await checkPublication(assets);
    assets[0].digest='sha256:'+'0'.repeat(64);
    assert.throws(()=>verifyRelease(release,tag));
    browser=await chromium.launch({headless:true,executablePath:process.env.POLYSPECS_CHROMIUM||undefined});
    await exercise(await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'}),checked);
    console.log('Verified the GitHub Pages project, browser navigation and release checks',report);
}finally{
    if(errors.length)console.error(errors.slice(0,8));
    try{await browser?.close()}finally{rmSync(tmp,{recursive:true,force:true})}
}
