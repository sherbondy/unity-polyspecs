import {guideGroups,guideList,samples,tabletop} from './content.mjs';
import {apiGroups,apiPath} from './reference.mjs';
import {bindingNav,directories} from './binding-tree.mjs';

export const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const mark=`<svg class="brand-mark" viewBox="0 0 36 38" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<path d="M18 1 34 10 18 19 2 10Z" fill="#ffe944"/><path d="M2 13 16.6 21.2V37L2 28.8Z" fill="currentColor"/>
<path d="M19.4 21.2 34 13v7.2l-8.2 4.6v8.6L19.4 37Z" fill="currentColor"/><path d="M28.2 26.2 34 23v5.8L28.2 32Z" fill="#ffe944"/></svg>`;
const glyph={
    arrow:'<path d="m9 6 6 6-6 6"/>',
    search:'<circle cx="10" cy="10" r="6.8"/><path d="m15.3 15.3 5.2 5.2"/>',
    menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
    close:'<path d="M5 5l14 14M5 19 19 5"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon:'<path d="M20.6 14.1A9 9 0 0 1 9.9 3.4a9 9 0 1 0 10.7 10.7Z"/>',
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h10a1 1 0 0 1 1 1v1"/>',
    check:'<path d="m4 13 5 5L20 6"/>',
    play:'<path stroke="none" fill="currentColor" d="M6 3.9a1.2 1.2 0 0 1 1.8-1.04l13.15 8.1a1.24 1.24 0 0 1 0 2.08l-13.15 8.1A1.2 1.2 0 0 1 6 20.1Z"/>',
    pause:'<path d="M8.5 5v14m7-14v14" stroke-width="3"/>',
    code:'<path d="m7 6-5 6 5 6m10-12 5 6-5 6M14 4l-4 16"/>',
    docs:'<path d="M12 6c-3-2-6-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-4-1-7-1-10 1Zm0 0v14"/>',
    cube:'<path d="m12 2 9 5.2v9.6L12 22l-9-5.2V7.2zM3 7.2l9 5 9-5M12 12.2V22"/>',
    box:'<rect x="2.5" y="4" width="19" height="5" rx="1"/><path d="M4 9v10q0 1 1 1h14q1 0 1-1V9m-10 4h4"/>',
    device:'<rect x="2" y="9" width="8" height="7" rx="2"/><rect x="14" y="9" width="8" height="7" rx="2"/><path d="m2 11 3-6m17 6-3-6m-9 6q2-2 4 0"/>',
    motion:'<ellipse cx="12" cy="12" rx="11" ry="4" transform="rotate(-35 12 12)"/><path d="M5.5 11a6.5 6.5 0 1 1 .5 4"/>',
    anchor:'<path d="m7 10-5 3v4l10 5 10-5v-4l-5-3M2 13l10 5 10-5m-10 5v4M16 6c0 3-4 8-4 8S8 9 8 6a4 4 0 1 1 8 0Z"/><circle cx="12" cy="6" r="1"/>',
    key:'<path d="M14.2 14.2a6 6 0 1 0-4.4-4.4L2 17.6V22h4v-3h3v-3h3z"/><circle cx="16.5" cy="7.5" r=".75"/>',
    expand:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
    list:'<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1"/>',
    sample:'<rect x="3" y="3" width="7" height="7" rx="1"/><circle cx="17.5" cy="6.5" r="3.6"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    cross:'<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>'
};
export const icon=name=>`<svg aria-hidden="true" class="icon i-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${glyph[name]}</svg>`;
const topLinks=[['/start/','Docs'],['/samples/','Samples'],['/api/','API reference'],['/support/','Compatibility']];
const brand=`<a class="brand" href="/" aria-label="PolySpecs home">${mark}PolySpecs</a>`;
const navlink=([url,label],active)=>`<a href="${url}"${active===url?' aria-current="page"':''}>${esc(label)}</a>`;
export const samplePath=s=>s.path??'/samples/'+s.slug+'/';
export const pill=(path,label,kind='')=>`<a href="${path}" class="btn ${kind}">${label}</a>`;
export const resultsFilter=(placeholder,facets=[])=>`<div class="filterbar">${icon('search')}<input type="search" data-filter placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"><output data-count aria-live="polite"></output></div>${facets.length?`<div class="facets" aria-label="Filter by subject">${['All',...facets].map((x,i)=>`<button type="button" aria-pressed="${i===0}" data-facet="${x}">${x}</button>`).join('')}</div>`:''}<p class="empty" data-empty hidden>No matches. Try a shorter term or clear your filters.</p>`;
export const figure=(file,caption)=>`<figure><button type="button" data-zoom aria-label="Enlarge image · ${esc(caption)}"><img loading="lazy" decoding="async" alt="${esc(caption)}" src="/images/${file}"><span>${icon('expand')}</span></button><figcaption>${esc(caption)}</figcaption></figure>`;
function navigation(path){
    const isApi=path.startsWith('/api/'),isBinding=path.startsWith('/bindings/')||path==='/engine/';
    const areas=isApi?apiGroups.map(([label,types])=>[label,types.map(t=>[apiPath(t.name),t.name])]):guideGroups;
    const section=([name,items])=>`<section><h3>${name}</h3>${items.map(i=>navlink(i,path)).join('')}</section>`;
    if(isBinding){
        const current=path==='/engine/'?[]:bindingNav(path);
        const links=[['Reference',[['/bindings/','All namespaces'],['/engine/','Engine API coverage'],['/usage/','API usage explorer'],['/api/','PolySpecs C# API'],['/support/','Compatibility']]]];
        if(current.length)links.push(current);
        links.push(['Browse bindings',directories]);
        return `<nav class="topics" aria-label="Unity bindings">${links.map(section).join('')}</nav>`;
    }
    const before=isApi?section(['Reference',[['/api/','All types'],['/bindings/','Unity bindings'],['/engine/','Engine API coverage'],['/diagnostics/','Diagnostics']]]):'';
    const more=path.startsWith('/samples/')?section(['Sample projects',samples.map(s=>[samplePath(s),s.name])]):'';
    return `<nav class="topics${isApi?' code-nav':''}" aria-label="${isApi?'API reference':'Documentation'}">${before}${more}${areas.map(section).join('')}</nav>`;
}
function header(path){
    const top=path.startsWith('/api/')||path.startsWith('/bindings/')?'/api/':path.startsWith('/samples/')?'/samples/':path==='/support/'?path:path==='/'?path:'/start/';
    return `<header class="mast"><div class="mast-inner">${brand}<nav class="top-nav" aria-label="Main">${topLinks.map(l=>navlink(l,top)).join('')}</nav>
    <div class="user-nav"><button data-search aria-label="Search documentation">${icon('search')}<span>Search docs</span><kbd>⌘ K</kbd></button>
    <button data-theme class="iconbtn" aria-label="Switch theme">${icon('sun')}${icon('moon')}</button>
    <button data-menu class="iconbtn" aria-label="Open navigation" aria-controls="drawer">${icon('menu')}</button></div></div></header>`;
}
function overlays(path){
    return `<dialog id="drawer" aria-label="Navigation"><div class="drawer-header">${brand}<button data-close class="iconbtn" aria-label="Close navigation">${icon('close')}</button></div>
    <nav class="drawer-main" aria-label="Sections">${topLinks.map(item=>navlink(item,path)).join('')}</nav>${navigation(path)}</dialog>
    <dialog id="search" aria-label="Search the manual"><div class="search-field">${icon('search')}<input type="search" placeholder="Search guides, samples, methods…" spellcheck="false" autocomplete="off" role="combobox" aria-label="Search the manual" aria-autocomplete="list" aria-controls="matches" aria-expanded="true"><button data-close aria-label="Close search"><kbd>Esc</kbd></button></div>
    <div id="matches" role="listbox" aria-label="Search results"></div><div class="search-hint"><span>Use the arrow keys to navigate</span><span><kbd>Enter</kbd> Open</span></div></dialog>
    <dialog id="lightbox" aria-label="Screenshot"><button class="iconbtn" data-close aria-label="Close image">${icon('close')}</button><img alt=""><p></p></dialog>
    <div id="notice" role="status" aria-live="polite" hidden></div>`;
}
export function sampleTile(s){
    const play=s.slug==='stride-sync'||s.slug==='wind-chimes'||s.slug==='echo-keys';
    return `<a class="sample-tile" href="${samplePath(s)}" data-item="${esc([s.name,s.focus,s.area,s.summary,...s.api].join(' '))}" data-kind="${s.area}" style="--sample:${s.accent}">
        <div class="shot"><img src="/images/${play?s.unity:s.lens}" alt="${esc(s.name)} in ${play?'Unity Play Mode':'Lens Studio'}" loading="lazy"></div>
        <div class="tile-title"><h3 class="sample-name">${s.name}</h3><small>${s.area}</small></div><p>${s.summary}</p></a>`;
}
export function orbit(){
    return `<div class="orbit" data-orbit role="group" aria-label="Orbit Foundry interactive browser preview">
    <canvas tabindex="-1" aria-label="Orbit Foundry. Drag each planet to a matching ring, or choose a planet and then a ring from left to right with keys 1 to 3. Escape exits."></canvas>
    <div data-cover><button data-play disabled>${icon('play')}Play Orbit Foundry</button><button class="iconbtn" data-motion aria-label="Pause motion">${icon('pause')}${icon('play')}</button></div>
    <a data-alt href="/samples/orbit-foundry/" hidden>See Orbit Foundry</a>
    <div data-controls hidden><div class="score"><span data-message role="status">Drag each planet to its matching ring</span><strong data-score>0 / 3</strong></div>
    <div class="game-buttons"><button data-paths>Show paths</button><button data-restart>Reset</button><button data-exit>${icon('close')}Exit</button></div></div>
    </div>`;
}
export function home(version,block,example,parity){
    const passed=parity.releases[version].passed.length;
    const outline=[
        ['code','Translate the game','PolySpecs follows the C# calls in your scenes and compiles the code they use to JavaScript. Run Analyze to find unsupported calls before you build.','/workflow/'],
        ['box','Pack what you use','PolySpecs leaves out the Unity player, packs shared assets once and targets 23 MB. You can host larger media separately. Signed Lenses over 25 MB fail the build.','/build/'],
        ['device','Play on the glasses','The Lens runs your game locally. PolySpecs maps rendering, physics and hand input to SPECS. Test in Lens Studio, then play a full round on the glasses.','/device/']
    ];
    return `<main id="main" class="landing">
    <section class="hero"><div class="space"></div><div class="hero-copy">
    <div class="release-row">
    <a class="eyebrow release" href="/releases/"><b></b><span class="edition">Developer preview</span> v${version}</a>
    <a class="release-feature" href="/renderer-features/#split-a-camera-image" aria-label="Render Graph · Compare three color outputs in Unity and Lens Studio">Render Graph ${icon('arrow')}</a>
    </div>
    <h1>PolySpecs</h1><p>Build games for <strong>Snap SPECS</strong> in Unity 6.7 LTS. Bring your C# gameplay, 3D scenes and hand interactions to the glasses.</p>
    <div class="actions">${pill('/start/','Get started','primary')}${pill('/api/',icon('code')+'API reference')}</div>
    </div>${orbit()}</section>
    <section id="how-it-works" class="inner pathway" aria-labelledby="how-title"><div class="section-head"><h2 id="how-title">How it works</h2><a href="/support/">Check compatibility</a></div>
    <div class="pathways">${outline.map(([ico,title,detail,href])=>`<a href="${href}"><div class="guide-glyph">${icon(ico)}</div><h3>${title}</h3><p>${detail}</p></a>`).join('')}</div>
    <div class="package-example"><a href="/samples/orbit-foundry/">Orbit Foundry</a>
        <span class="size-track" aria-hidden="true"><i style="width:${100*example.packageBytes/25000000}%"></i></span>
        <a class="size-reading" href="/reports/arcade/orbit-foundry.json" title="Inspect the tested Lens"><strong>${(example.packageBytes/1e6).toFixed(2)} MB</strong> / 25 MB</a>
        <a class="stage-check" href="/benchmark/">Benchmark · ${passed} of ${parity.total} checks (${parity.releases[version].score}%) ${icon('arrow')}</a>
    </div></section>
    <section class="examples"><div class="inner"><div class="section-head"><h2>Explore the samples</h2><a href="/samples/">${samples.length} starter scenes + AR</a></div>
    <div class="sample-grid">${[samples[0],samples[1],tabletop].map(sampleTile).join('')}</div></div></section>
    <section class="inner api-tease"><div><span class="eyebrow">C# in Unity</span><h2>Read a fingertip pose</h2><p>Ask for a tracked joint on each frame. If the tip goes out of view, hide its marker until tracking returns.</p>
    <div class="actions">${pill('/api/specshands/','SpecsHands API','primary')}<a href="/support/">Check compatibility</a></div></div>${block}</section></main>`;
}
function content(path,category,body,toc,wide){
    const siblings=path.startsWith('/bindings/')?(bindingNav(path)[1]||[]):path.startsWith('/samples/')&&path!='/samples/'?samples.map(s=>[samplePath(s),s.name]):path.startsWith('/api/')&&path!='/api/'?apiGroups.flatMap(([,ts])=>ts.map(t=>[apiPath(t.name),t.name])):guideList;
    const at=siblings.findIndex(i=>i[0]===path);
    const turn=(item,dir)=>item?`<a href="${item[0]}"><small>${dir}</small>${esc(item[1])}</a>`:'<span></span>';
    const trail=path.startsWith('/bindings/')||path==='/engine/'?['/bindings/','Unity bindings']:path.startsWith('/api/')?['/api/','API reference']:path.startsWith('/samples/')?['/samples/','Samples']:['/start/','Docs'];
    return `<div class="manual${wide?' wide':''}"><aside class="rail">${navigation(path)}</aside>
        <main id="main"><div class="meta"><a href="${trail[0]}">${trail[1]}</a><span>/</span>${esc(category)}
        <button data-permalink class="iconbtn" title="Copy page link" aria-label="Copy page link">${icon('copy')}</button></div>
        <article>${body}</article>
        ${at<0?'':`<nav class="pager" aria-label="Related pages">${turn(siblings[at-1],'Previous')}${turn(siblings[at+1],'Next')}</nav>`}</main>
        ${wide?'':`<aside class="track"><nav aria-label="On this page"><h3>On this page</h3>${toc.map(([id,title])=>`<a href="#${esc(id)}">${esc(title)}</a>`).join('')}</nav><a class="compat" href="/releases/">Developer preview</a></aside>`}
    </div>`;
}
export function layout({path,title,description,body,category='',toc=[],wide=false}){
    const isHome=path==='/';
    return `<!doctype html><html lang="en" data-mode="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(title)}${isHome?'':' · PolySpecs'}</title><meta name="description" content="${esc(description)}">
    <meta name="theme-color" content="#0c0e13"><link rel="icon" href="/icon.svg" type="image/svg+xml">
    <script>try{document.documentElement.dataset.mode=localStorage.getItem('ps.mode')==='light'?'light':'dark'}catch{}</script>
    <link rel="preload" href="/assets/geist.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/assets/styles.css"><script type="module" src="/assets/guide.js"></script>
    ${path==='/hands/'?'<script type="module" src="/assets/poke.js"></script>':path==='/animation/'?'<script type="module" src="/assets/movement.js"></script>':path==='/numerics/'?'<script type="module" src="/assets/flights.js"></script>':path==='/physics-core-2d/'?'<script type="module" src="/assets/arc-map.js"></script>':path==='/engine/'?'<script type="module" src="/assets/engine.js"></script>':path==='/packages/'?'<script type="module" src="/assets/packages.js"></script>':path==='/benchmark/'?'<script type="module" src="/assets/benchmark.js"></script>':path==='/downloads/'?'<script type="module" src="/assets/downloads.js"></script>':path==='/archive/'?'<script type="module" src="/assets/archive.js"></script>':isHome?'<script type="module" src="/assets/orbit.js"></script>':path==='/ui/'?'<script type="module" src="/assets/canvas.js"></script>':path==='/terrain/'?'<script type="module" src="/assets/breakwater.js"></script>':path==='/trails/'?'<script type="module" src="/assets/ribbon-flight.js"></script>':path==='/local-assets/'?'<script type="module" src="/assets/shelf.js"></script>':path==='/requests/'?'<script type="module" src="/assets/protocol.js"></script>':['/input/','/interactions/'].includes(path)?'<script type="module" src="/assets/interactions.js"></script>':path==='/video/'?'<script type="module" src="/assets/movies.js"></script>':path==='/input-recording/'?'<script type="module" src="/assets/recording.js"></script>':path==='/input-menus/'?'<script type="module" src="/assets/input-menus.js"></script>':path==='/composition/'?'<script type="module" src="/assets/composition.js"></script>':path==='/tabletop/'?'<script type="module" src="/assets/tide-bell.js"></script>':path==='/lightwell/'?'<script type="module" src="/assets/lightwell.js"></script>':path==='/audio/'?'<script type="module" src="/assets/echo.js"></script>':path==='/controls/'?'<script type="module" src="/assets/updraft.js"></script>':path==='/volumes/'?'<script type="module" src="/assets/volumes.js"></script>':path==='/renderer-features/'?'<script type="module" src="/assets/filters.js"></script>':path==='/cameras/'?'<script type="module" src="/assets/fieldnotes.js"></script>':path==='/navigation/'?'<script type="module" src="/assets/brook.js"></script>':path==='/humanoid/'?'<script type="module" src="/assets/stride.js"></script>':path==='/playables/'?'<script type="module" src="/assets/rail.js"></script><script type="module" src="/assets/timeline.js"></script>':['/performance/','/text-input/'].includes(path)?'<script type="module" src="/assets/flight.js"></script>':path==='/forms/'?'<script type="module" src="/assets/desk.js"></script>':path==='/toolkit/'?'<script type="module" src="/assets/sky.js"></script>':path==='/rebinding/'?'<script type="module" src="/assets/picker.js"></script>':path==='/generation/'?'<script type="module" src="/assets/inline.js"></script>':''}</head>
    <body class="${isHome?'home':'guide'}"><a class="skip" href="#main">Skip to content</a>${header(path)}
    ${isHome?body:content(path,category,body,toc,wide)}
    <footer><div class="footer-inner"><div>${brand}<p>Independent, open-source tooling for Unity and Snap SPECS.</p></div>
    <nav aria-label="Resources"><a href="/downloads/">Downloads</a><a href="/archive/">Archive</a><a href="/support/">Compatibility</a><a href="/releases/">Current release</a><a href="https://github.com/sherbondy/unity-polyspecs">GitHub</a><a href="/security/">Security</a><a href="/license/">Licenses</a></nav></div></footer>
    ${overlays(path)}</body></html>`;
}
