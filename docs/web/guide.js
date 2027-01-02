import {sitePath,currentRoute} from './site-path.js';
import './bindings.js';
import './path.js';
import './panel.js';
import './sprites.js';
import './blends.js';
import './lighting.js';
import './rays.js';
import './effects.js';
import './inspection.js';
import './physics.js';
import './planar.js';
import './gantry.js';
import './atlas.js';
import './port.js';
import './cloth.js';
import './rally.js';
import './camera-lab.js';
import './game-runs.js';
import './xr-examples.js';
import './jobs.js';
import './elements.js';
import './game-input.js';
import './preview-clock.js';
const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>Array.from(root.querySelectorAll(s));
const show=d=>{if(!d.open)d.showModal()};
const drawer=$('#drawer'),search=$('#search'),light=$('#lightbox');
const mode=$('[data-theme]');
function updateMode(){
    const dark=document.documentElement.dataset.mode==='dark';
    mode.setAttribute('aria-label',dark?'Use light theme':'Use dark theme');
    mode.title=mode.getAttribute('aria-label');
    $('meta[name="theme-color"]').content=dark?'#0c0e13':'#ffffff';
}
mode.onclick=()=>{
    const next=document.documentElement.dataset.mode==='dark'?'light':'dark';
    document.documentElement.dataset.mode=next;
    try{localStorage.setItem('ps.mode',next)}catch{}
    updateMode();
};
updateMode();
$('[data-menu]').onclick=()=>show(drawer);
for(const d of $$('dialog')){
    $('[data-close]',d).onclick=()=>d.close();
    d.addEventListener('click',e=>{
        if(e.target===d){
            const {x,y,right,bottom}=d.getBoundingClientRect();
            if(e.clientX<x||e.clientX>right||e.clientY<y||e.clientY>bottom)d.close();
        }else if(e.target.closest('a'))d.close();
    });
}
for(const button of $$('[data-zoom]')){
    button.onclick=()=>{
        const image=$('img',button);
        $('img',light).src=image.src;
        $('img',light).alt=image.alt;
        $('p',light).textContent=image.alt;show(light);
    };
}
let clearNotice;
function announce(text){
    const message=$('#notice');
    clearTimeout(clearNotice);
    message.hidden=false;message.textContent=text;
    clearNotice=setTimeout(()=>message.hidden=true,1900);
}
async function copy(value){
    try{await navigator.clipboard.writeText(value)}
    catch{
        const box=document.createElement('textarea');
        box.value=value;box.className='offscreen';document.body.append(box);
        box.focus();box.select();
        const ok=document.execCommand('copy');box.remove();
        if(!ok)throw Error('Clipboard unavailable');
    }
}
for(const b of $$('[data-copy],[data-permalink]')){
    b.onclick=async()=>{
        const t=b.hasAttribute('data-permalink')?location.href:b.dataset.copy||$('pre code',b.closest('.snippet')).textContent;
        try{await copy(t);announce(b.hasAttribute('data-permalink')?'Page link copied':'Copied to clipboard')}
        catch{announce('Select the text and copy it manually.')}
    };
}

const clean=x=>x.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}#+]+/gu,' ').trim();
const pieces=x=>clean(x).split(/\s+/).filter(Boolean);
const field=$('input',search),list=$('#matches');
let records=null,loading=null,current=0;
async function loadSearch(){
    if(records)return;
    if(!loading)loading=fetch(sitePath('/assets/search.json')).then(r=>{
        if(!r.ok)throw Error('Search unavailable');
        return r.json();
    }).then(rows=>{
        records=rows.map(([title,tag,path,hint])=>({title,tag,path,titleKey:clean(title),all:clean([title,tag,hint].join(' '))}));
    }).catch(()=>loading=null);
    await loading;
}
if(!navigator.platform.includes('Mac'))$('[data-search] kbd').textContent='Ctrl K';
$('[data-search]').addEventListener('pointerenter',loadSearch);
function focusRow(i){
    const options=$$('a',list);
    if(!options.length)return;
    current=(i+options.length)%options.length;
    options.forEach((a,k)=>a.setAttribute('aria-selected',String(k===current)));
    field.setAttribute('aria-activedescendant',options[current].id);
    options[current].scrollIntoView({block:'nearest'});
}
function results(){
    field.removeAttribute('aria-activedescendant');
    list.replaceChildren();
    if(!records){list.textContent='Search is unavailable. Browse using the navigation.';return}
    const key=clean(field.value),terms=pieces(key);
    const shortcuts=['/start/','/install/','/hands/','/play/','/samples/','/api/','/support/'];
    const score=r=>(r.titleKey===key?90:r.titleKey.startsWith(key)?60:r.titleKey.includes(key)?35:0)
        +terms.filter(w=>r.titleKey.includes(w)).length*8+(!r.path.includes('#')?4:0);
    const found=terms.length?records.filter(r=>terms.every(w=>r.all.includes(w))).sort((a,b)=>score(b)-score(a)).slice(0,45):
        shortcuts.map(url=>records.find(r=>r.path===url)).filter(Boolean);
    if(!found.length){
        const empty=document.createElement('p');empty.textContent='No results. Try a class name, sample, or diagnostic code.';list.append(empty);return;
    }
    for(const [i,r] of found.entries()){
        const a=document.createElement('a'),title=document.createElement('span'),tag=document.createElement('small');
        a.href=sitePath(r.path);a.id='option-'+i;
        a.setAttribute('role','option');a.tabIndex=-1;
        title.textContent=r.title;tag.textContent=r.tag;
        a.append(title,tag);list.append(a);
        a.addEventListener('pointermove',()=>{if(current!==i)focusRow(i)});
    }
    list.scrollTop=0;focusRow(0);
}
async function openSearch(){
    if(drawer.open)drawer.close();
    show(search);field.focus();field.select();list.textContent='Loading the index…';
    await loadSearch();results();
}
$('[data-search]').onclick=openSearch;
function isTyping(x){return x.matches('input,select,textarea,[contenteditable]')}
document.addEventListener('keydown',e=>{
    if(light.open)return;
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'||e.key==='/'&&!isTyping(e.target)){
        e.preventDefault();if(search.open)search.close();else openSearch();
    }
});
field.addEventListener('input',results);
field.addEventListener('keydown',e=>{
    if(['ArrowDown','ArrowUp','Enter'].includes(e.key)){
        e.preventDefault();if(e.key==='Enter')$('a[aria-selected="true"]',list)?.click();
        else focusRow(current+(e.key==='ArrowDown'?1:-1));
    }
});

const filter=$('[data-filter]'),facets=$$('[data-facet]');
if(filter){
    const items=$$('[data-item]').map(el=>({el,terms:clean(el.dataset.item)}));
    const groups=$$('[data-group]');
    let kind='All';
    function refresh(){
        const query=pieces(filter.value);let n=0;
        for(const {el,terms} of items){
            const visible=(kind==='All'||el.dataset.kind===kind)&&query.every(q=>terms.includes(q));
            el.hidden=!visible;
            if(visible)n++;
        }
        for(const section of groups)section.hidden=!$('[data-item]:not([hidden])',section);
        $('[data-empty]').hidden=!!n;
        $('[data-count]').textContent=n===items.length?String(n):n+' / '+items.length;
        for(const tab of facets)tab.setAttribute('aria-pressed',String(tab.dataset.facet===kind));
        for(const a of $$('.track nav a'))a.hidden=!!document.getElementById(a.hash.slice(1))?.closest('[hidden]');
    }
    filter.addEventListener('input',refresh);
    for(const tab of facets)tab.onclick=()=>{kind=tab.dataset.facet;refresh()};
    window.addEventListener('hashchange',()=>{filter.value='';kind='All';refresh();document.getElementById(location.hash.slice(1))?.scrollIntoView()});
    refresh();
}
const anchors=$$('.track a[href^="#"]').map(a=>[a,document.getElementById(a.hash.slice(1))]);
if(anchors.length){
    let pending=false;
    function mark(){
        pending=false;
        const active=anchors.filter(([,s])=>s&&s.offsetHeight&&s.getBoundingClientRect().top<147).at(-1)||anchors[0];
        for(const [a] of anchors)a.classList.toggle('selected',a===active[0]);
    }
    window.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(mark)}},{passive:true});
    mark();
}
const rail=$('.rail'),active=$('.rail [aria-current]');
if(rail&&active&&active.offsetTop>rail.clientHeight*.75)rail.scrollTop=active.offsetTop-rail.clientHeight*.36;

// Keep browser bookmarks useful on static hosts that serve our 404 document.
const olderProject=/^\/downloads\/polyspecs-arcade-(\d+\.\d+\.\d+)\.zip$/.exec(currentRoute());
if(olderProject)location.replace(sitePath('/archive/#v-')+olderProject[1].replaceAll('.','-'));
if(currentRoute()==='/releases/'){
    const version=/^#(\d+-\d+-\d+)(?:-|$)/.exec(location.hash);
    if(version)location.replace(sitePath('/archive/#v-')+version[1]);
}
