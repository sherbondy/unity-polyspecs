import {readFileSync} from 'node:fs';
import {samples} from './content.mjs';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js/lib/core';
import csharp from 'highlight.js/lib/languages/csharp';
import javascript from 'highlight.js/lib/languages/javascript';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import {esc,icon,figure} from './design.mjs';

for(const [name,f] of Object.entries({csharp,javascript,bash,json}))hljs.registerLanguage(name,f);
const md=new MarkdownIt({html:false,linkify:false});
export const slug=x=>x.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const manual={
    Start:'/start/',Arcade:'/arcade/',Lightwell:'/lightwell/',Tabletop:'/tabletop/',Install:'/install/',Author:'/author/',Objects:'/objects/',LocalAssets:'/local-assets/',AssetBundles:'/asset-bundles/',Compute:'/compute/',Numerics:'/numerics/',Jobs:'/jobs/',Async:'/async/',GPU:'/gpu/',Generation:'/generation/',Workflow:'/workflow/',Hands:'/hands/',UI:'/ui/',Toolkit:'/toolkit/',Forms:'/forms/',Elements:'/elements/',Animation:'/animation/',Humanoid:'/humanoid/',Playables:'/playables/',Navigation:'/navigation/',Terrain:'/terrain/',Cameras:'/cameras/',Games:'/games/',Multiplayer:'/multiplayer/',Volumes:'/volumes/',RendererFeatures:'/renderer-features/',Text:'/text-input/',Composition:'/composition/',Rendering:'/rendering/',Movies:'/video/',Effects:'/effects/',RibbonFlight:'/trails/',Physics:'/physics/',PhysicsCore:'/physics-core-2d/',Cloth:'/cloth/',Panels:'/2d/',Sprites:'/sprites/',Projects:'/projects/',Rig:'/rigs/',Stations:'/xr-examples/',Controls:'/controls/',Performance:'/performance/',Input:'/input/',Interactions:'/interactions/',InputRecording:'/input-recording/',InputMenus:'/input-menus/',Rebinding:'/rebinding/',Touch:'/touch/',Usage:'/usage/',
    Audio:'/audio/',Packages:'/packages/',NativePlugins:'/native-plugins/',Requests:'/requests/',Interop:'/interop/',Player:'/play/',Device:'/device/',Build:'/build/',Compatibility:'/support/',Benchmark:'/benchmark/',Releases:'/releases/',
    '../SECURITY':'/security/'
};
export const exampleNames=JSON.parse(readFileSync(new URL('./examples.json',import.meta.url),'utf8'));
if(!Array.isArray(exampleNames)||new Set(exampleNames).size!==exampleNames.length||
    !exampleNames.every(name=>typeof name==='string'&&/^[A-Z][A-Za-z0-9]*$/.test(name)))
    throw Error('Expected unique C# example names');
// The downloadable manual keeps the checks and the Unity traces it cites
// together. Only these reviewed sources are published as plain text.
export const comparisonFiles=JSON.parse(readFileSync(new URL('./comparison-files.json',import.meta.url),'utf8'));
const destinations=new Set(exampleNames.map(name=>'examples/'+name+'.cs.txt'));
for(const [file,out] of comparisonFiles){
    if(!/^(?:tools\/[a-z]+-measures\.mjs|Validation\/Players\/[A-Z][A-Za-z0-9]+\/Interop\/[A-Z][A-Za-z0-9]+\.js|(?:Validation\/(?:Runtime|PlayMode|Interop|Fixtures)\/(?:Clients\/)?|Validation\/(?:Packages|Players\/[A-Z][A-Za-z0-9]+)\/Runtime\/|tests\/)[a-zA-Z0-9.-]+\.(?:txt|cs|patch|mjs|js))$/.test(file)||
       !/^(?:reports|examples)\/(?:clients\/)?[a-zA-Z0-9.-]+\.txt$/.test(out)||destinations.has(out))
        throw Error('Invalid comparison source '+file);
    destinations.add(out);
}
const sources=new Map(exampleNames.map(name=>['../Validation/Runtime/'+name+'.cs','/examples/'+name+'.cs.txt']));
const routes={...manual,'../Validation/README':'/validation/','../Validation/device':'/validation/device/'};
export function route(href){
    if(href==='https://github.com/sherbondy/unity-polyspecs/releases')return '/archive/';
    // A relative link opens the evidence in the same Git tree as the
    // guide. Serve the identical file from the packaged manual too.
    // GitHub drops the dot in "6.7". Keep the published manual anchor stable.
    if(href==='Install.md#bring-an-existing-game-to-unity-67')return '/install/#bring-an-existing-game-to-unity-6-7';
    if(href==='../Validation/unity67-library/declarations.json')return '/reports/library-declarations67.json';
    if(href==='../Validation/unity67-library/results.json')return '/reports/library-results67.json';
    if(href==='../Validation/unity67-library/imports.json')return '/reports/library-imports67.json';
    if(/^\.\.\/Validation\/unity67-library\/simulator\/pkg-[a-z]+\.json$/.test(href))return '/reports/'+href.split('/').at(-1);
    if(href==='../Validation/Fixtures/sensor-timing.ndjson')return '/reports/sensor-timing.ndjson.txt';
    if(href==='../Validation/stations.lock.json'||href==='../Validation/warriors.lock.json')
        return '/reports/'+href.split('/').at(-1);
    if(href==='../Validation/playthrough.lock.json')return '/reports/playthrough.lock.json';
    if(href==='../Validation/ribbon-flight.json')return '/reports/ribbon-flight-reference.json';
    if(sources.has(href))return sources.get(href);
    const comparison=comparisonFiles.find(([path])=>href==='../'+path);
    if(comparison)return '/'+comparison[1];
    if(href==='../Validation/workshop.json')return '/reports/pinball-reference.json';
    if(href==='../Validation/remapping.json')return '/reports/remapping-reference.json';
    if(href==='../Validation/parameters.json')return '/reports/parameters-reference.json';
    if(href==='../Validation/composition.json')return '/reports/composition-reference.json';
    if(href==='../Validation/Fixtures/touches/reference.json')return '/reports/touch-reference.json';
    if(href==='../Validation/simulator/breakwater.json')return '/reports/arcade/breakwater.json';
    if(href==='../Validation/simulator/pictures.json')return '/reports/pictures-simulator.json';
    if(href?.startsWith('https://polyspecs.dev/'))return href.slice('https://polyspecs.dev'.length);
    const sample=/^\.\.\/Playground\/Packages\/com\.polyspecs\.samples\/Runtime\/(\w+)\.cs$/.exec(href);
    if(sample){
        const game=samples.find(s=>s.type===sample[1]);
        if(game)return '/samples/'+game.slug+'/#game-script';
    }
    const difference=/^\.\.\/Validation\/observations\/([\w-]+\.json)$/.exec(href);
    if(difference)return '/reports/observations/'+difference[1];
    const receipt=/^\.\.\/Validation\/simulator\/([\w-]+\.json)$/.exec(href);
    if(receipt)return '/reports/'+receipt[1];
    const report=/^\.\.\/Validation\/([\w-]+\.json)$/.exec(href);
    if(report)return '/reports/'+report[1];
    if(!href||/^(#|https?:|\/)/.test(href))return href;
    const [file,fragment]=href.split('#');
    const target=routes[file.replace(/\.md$/,'')];
    if(target)return target+(fragment?'#'+fragment:'');
    throw Error('No manual route for '+href);
}
export function code(source,language='csharp',caption){
    const view=hljs.getLanguage(language)?hljs.highlight(source,{language}).value:esc(source);
    const label=caption||({csharp:'C#',cs:'C#',js:'JavaScript',javascript:'JavaScript',sh:'Shell',bash:'Shell',json:'JSON'})[language]||language;
    return `<div class="snippet"><div class="snippet-bar"><span>${esc(label)}</span><button type="button" data-copy aria-label="Copy code">${icon('copy')}<span>Copy</span></button></div><pre tabindex="0"><code>${view}</code></pre></div>`;
}
md.renderer.rules.fence=(tokens,i)=>code(tokens[i].content.trimEnd(),tokens[i].info.trim()||'text');
md.renderer.rules.table_open=()=>'<div class="table-wrap" tabindex="0"><table>';
md.renderer.rules.table_close=()=>'</table></div>';
md.renderer.rules.link_open=(tokens,i)=>`<a href="${esc(route(tokens[i].attrGet('href')))}">`;
md.renderer.rules.image=(tokens,i)=>{
    const t=tokens[i],src=t.attrGet('src');
    if(!/^\.\.\/docs\/public\/images\/[\w.-]+$/.test(src))throw Error('Unexpected manual asset '+src);
    return figure(src.split('/').at(-1),t.content);
};
md.renderer.rules.paragraph_open=(tokens,i)=>tokens[i].hidden||tokens[i+1]?.children?.[0]?.type==='image'?'':'<p>';
md.renderer.rules.paragraph_close=(tokens,i)=>tokens[i].hidden||tokens[i-1]?.children?.[0]?.type==='image'?'':'</p>';
const plain=t=>t.replace(/<[^>]+>/g,'').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').trim();
export function headings(body){
    const toc=[],ids=new Set([...body.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]));
    body=body.replace(/<h([23])>(.*?)<\/h\1>/gs,(full,n,html)=>{
        const title=plain(html),base=slug(title);
        let id=base,k=2;
        while(ids.has(id))id=base+'-'+k++;
        ids.add(id);
        if(n==='2')toc.push([id,title]);
        return `<h${n} id="${id}">${html}<a class="anchor" href="#${id}" aria-label="Link to ${esc(title)}">#</a></h${n}>`;
    });
    return {body,toc};
}
export function markdown(input){
    const raw=md.render(input.trim()),title=plain(raw.match(/<h1>(.+?)<\/h1>/)?.[1]||'');
    const description=plain(raw.match(/<p>(.+?)<\/p>/s)?.[1]||'');
    return {body:raw,title,description};
}
export const copyText=(id,text,label='Copy')=>`<button type="button" data-copy="${esc(text)}" aria-label="Copy ${esc(id)}">${icon('copy')}<span>${label}</span></button>`;
export const keySlug=name=>'type-'+slug(name);
export function table(head,rows){
    const render=(t,row)=>'<tr>'+row.map(cell=>'<' + t+'>'+cell+'</'+t+'>').join('')+'</tr>';
    return `<div class="table-wrap" tabindex="0"><table><thead>${render('th',head)}</thead><tbody>${rows.map(row=>render('td',row)).join('')}</tbody></table></div>`;
}
export const format=n=>n.toLocaleString('en-US');
export const bytes=n=>n<1000000?(n/1000).toFixed(1)+' KB':(n/1e6).toFixed(2)+' MB';
