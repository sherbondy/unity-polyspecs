import {maxReportBytes,compareBuild} from './report-evidence.js';
import {sitePath} from './site-path.js';
// The module table renders at build time. Load individual signatures and
// Unity's page IDs only when a reader drills down or searches.
const root=document.querySelector('[data-engine]');
// Numeric results are loaded only on request. Cache the last four groups
// while browsing adjacent vector overloads.
const numericCache=new Map();
const measurements=JSON.parse(root.dataset.measurements);
// Each file is a complete pair of recordings. A browser can inflate the
// requested batch independently, without loading the other 10,000 methods.
async function readSampleFile(path){
    const response=await fetch(sitePath('/reports/')+path+'.bin');
    if(!response.ok)throw Error('Missing numeric measurements');
    const content=response.body.pipeThrough(new DecompressionStream('gzip'));
    return new Response(content).json();
}
function getSamples(path){
    if(!numericCache.has(path)){
        if(numericCache.size>=4)numericCache.delete(numericCache.keys().next().value);
        const pending=readSampleFile(path).catch(error=>{
            if(numericCache.get(path)===pending)numericCache.delete(path);
            throw error;
        });
        numericCache.set(path,pending);
    }
    return numericCache.get(path);
}
function samples(item){
    const where=measurements.types[item.owner];
    if(!where)return null;
    const [id,start]=where;
    const index=start+item.ordinal;
    const {version,inputs,length}=measurements[id];
    const prefix='values/'+id+'-'+version;
    const details=node('details',null,'ea-values');
    const toggle=node('summary','Compare '+inputs+' inputs');
    const section=node('div',null,'ev-content');
    details.append(toggle,section);
    let active;
    async function open(){
        if(!details.open||active)return;
        active=true;
        section.replaceChildren(node('span','Loading measurements…','ev-status'));
        try{
            const set=await getSamples(prefix+'-'+Math.floor(index/measurements.batch));
            const [key,code,rows]=set[index%measurements.batch];
            if(index>=length||key!==item.owner+'::'+item.method||rows.length!==inputs||
               !rows.every(([a,b])=>a?.length&&b?.length===a.length))throw Error('Unexpected measurement');
            render(code,rows);
        }catch{
            const retry=node('button','Try again');
            retry.type='button';
            retry.onclick=()=>{active=false;open()};
            section.replaceChildren(node('span','Couldn’t load this comparison. ','ev-status'),retry);
        }
    }
    function render(code,rows){
        const info=node('div',null,'ev-info');
        const source=anchor('Test source ↗',sitePath('/reports/')+prefix+'.cs.txt');
        source.target='_blank';
        source.rel='noopener';
        info.append(node('span',id==='compass'?'UnityEngine':'Unity.Mathematics'),source);
        const bar=node('div',null,'ev-inputs');
        bar.setAttribute('role','group');
        bar.setAttribute('aria-label','Choose a recorded input');
        const stat=node('span',null,'ev-status');
        stat.setAttribute('role','status');
        const table=node('div',null,'ev-table');
        table.setAttribute('role','table');
        table.setAttribute('aria-label','Recorded results by value');
        function renderRow(values,header=false,match=true){
            const line=node('div',null,header?'ev-titles':match?'ev-line':'ev-line ev-delta');
            line.setAttribute('role','row');
            for(const value of values){
                const cell=node('span',String(value));
                cell.setAttribute('role',header?'columnheader':'cell');
                line.append(cell);
            }
            return line;
        }
        function select(i){
            const [a,b]=rows[i];
            const n=a.filter((v,k)=>v===b[k]).length;
            const suffix=n===a.length?' matched exactly':(' matched exactly · '+(a.length-n)+' within tolerance');
            stat.textContent='Input '+(i+1)+' · '+n+' of '+a.length+suffix;
            [...bar.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
            const body=[renderRow(['#','Unity player','Simulator'],true)];
            for(let j=0;j<a.length;j++)body.push(renderRow([j+1,a[j],b[j]],false,a[j]===b[j]));
            table.replaceChildren(...body);
        }
        for(const [i,[a,b]]of rows.entries()){
            const different=a.some((v,k)=>v!==b[k]);
            const key=node('button',i+1,different?'ev-near':'ev-same');
            key.type='button';
            key.title='Input '+(i+1)+(different?' · Contains rounding differences':' · Exact match');
            key.setAttribute('aria-label',key.title);
            key.onclick=()=>select(i);
            bar.append(key);
        }
        const caption=node('div',null,'ev-caption');
        caption.append(node('span','Values follow the test’s write order. '),anchor('How to read results',sitePath('/numerics/#read-a-result')));
        section.replaceChildren(info,node('code',code.replace(/;\s*(?=\S)/g,';\n').replace(/,(?=\S)/g,', '),'ev-call'),bar,stat,table,caption);
        const first=rows.findIndex(([a,b])=>a.some((v,i)=>v!==b[i]));
        select(first<0?0:first);
    }
    details.addEventListener('toggle',open);
    return details;
}

const library=new Set(root.dataset.library.split(' '));
const form=root.querySelector('form');
const {q,module:assembly,state}=form.elements;
const list=root.querySelector('.ea-list');
const results=root.querySelector('.ea-results');
const summary=root.querySelector('.ea-summary');
const pageSize=40;
let entries,loading,iteration=0;
const count=v=>v.toLocaleString('en-US');
const presentKinds=['ran','built','none'];
const kinds=['Observed','Compiled only','No evidence'];
const findKey=text=>text.toLowerCase().replace(/(?:get_|set_|add_|remove_)/g,'').replace(/::|\+/g,'.').replace(/\s/g,'');
const read=async path=>{
    const result=await fetch(sitePath('/reports/')+path+'.json');
    if(!result.ok)throw Error(path);
    return result.json();
};
async function load(){
    const [{modules,programs},{links}]=await Promise.all([read('engine-api67'),read('engine-links')]);
    const all=[];
    for(const [name,types] of Object.entries(modules)){
        const group=name.slice(12,-6);
        for(const [owner,members] of Object.entries(types)){
            const namespace=owner.slice(0,owner.lastIndexOf('.'));
            const short=owner.slice(namespace.length+1);
            const target=links[owner];
            for(const [ordinal,[method,b=0,c=-1,m=0,e=-1]] of members.entries()){
                const key=method.split(/[(#]/,1)[0].replace(/^(get|set|add|remove)_/,'');
                const suffix=target?.[1][key];
                const ref=suffix&&(/^[.-]/.test(suffix)?target[0]+suffix:suffix);
                const status=c>=0||e>=0?0:b||m?1:2;
                const title=owner+'.'+key;
                all.push({owner,ordinal,short,namespace,group,method,ref,typeRef:target?.[0],status,
                    path:findKey(title),search:findKey(owner+'.'+method),
                    paths:[[programs[b-1],c,'Binding'],[programs[m-1],e,'C#']].filter(([label])=>label)});
            }
        }
    }
    return all;
}

function node(type,text,klass){
    const el=document.createElement(type);
    if(text!==null)el.textContent=text;
    if(klass)el.className=klass;
    return el;
}
function anchor(text,href,klass){
    const el=node('a',text,klass);
    el.href=href;
    return el;
}
function reference(label,page){
    return anchor(label+' ↗','https://docs.unity3d.com/6000.7/Documentation/ScriptReference/'+page+'.html','ea-ref');
}
// Match only public declarations. Never retain the file, put local searches
// in the URL or pass a report-derived string to a link or a request.
const box=root.querySelector('.ea-build');
const chooser=box.querySelector('input');
const openReport=box.querySelector('.ea-open');
const remove=box.querySelector('.ea-remove');
const controls=box.querySelector('.ea-filters');
const explanation=box.querySelector('.ea-help');
const note=box.querySelector('.ea-notice');
const buttons=[...controls.querySelectorAll('button')];
const explanations={
    '':'Each result compares an exact method and its path in your build with public replays. Test behavior in your own scene.',
    match:'A signed replay reached this overload through the same binding or C# body. The replay may use different inputs.',
    test:'No public replay reached this overload through the path used by your build. A replay may have exercised a different path.',
    inspect:'The exporter marked these entries seen, blocked or unavailable. Read the build issues before relying on them.'
};
let local=null,view='',request=0,localURL;
function selectBuild(next){
    view=next;
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.outcome===view));
    explanation.textContent=explanations[view];
    // Switching the set starts with its full count. Subsequent search,
    // type, page and public evidence filters apply within that set.
    display(new URL(sitePath('/engine/'),location.href));
}
function forget(){
    request++;
    local=null;localURL=null;
    chooser.value='';
    controls.hidden=remove.hidden=true;
    openReport.textContent='Open report';
    note.textContent='';
}
async function inspectFile(file){
    const id=++request;
    note.textContent='Reading report…';
    try{
        if(file.size>maxReportBytes)throw Error('size');
        const text=await file.text();
        if(id!==request)return;
        let parsed;
        try{parsed=JSON.parse(text)}catch{throw Error('syntax')}
        if(!entries){
            try{
                loading??=load();
                entries=await loading;
            }catch{loading=undefined;throw Error('inventory')}
        }
        if(id!==request)return;
        const {rows,matched,pending,unresolved,fields,outside}=compareBuild(parsed,entries);
        local=rows;
        note.textContent=count(rows.size)+' exact engine method matches in the public inventory.';
        const counts={'':rows.size,match:matched,test:pending,inspect:unresolved};
        for(const b of buttons)b.querySelector('b').textContent=count(counts[b.dataset.outcome]);
        box.querySelector('.ea-outside').textContent='Excluded from this view · '+count(fields)+' fields and '+count(outside)+' references outside the inventory.';
        controls.hidden=remove.hidden=false;
        openReport.textContent='Replace';
        selectBuild('');
    }catch(error){
        if(id!==request)return;
        forget();
        display(new URL(location.href));
        note.textContent=error.message==='size'?'Choose a report under 32 MiB.':
            error.message==='inventory'?'The public method inventory could not load. Check the connection and try again.':
            error.message==='syntax'?'This file could not be read as JSON. Choose report.json.':
            'Choose a Unity 6.7 PolySpecs report with a valid apiReferences table.';
    }
}
for(const button of buttons)button.onclick=()=>selectBuild(button.dataset.outcome);
openReport.onclick=()=>chooser.click();
chooser.onchange=()=>{
    const file=chooser.files[0];
    chooser.value='';
    if(file)inspectFile(file);
};
remove.onclick=()=>{
    forget();display(new URL(location.href));openReport.focus();
};
box.hidden=false;

function link(params,privateQuery=false){
    const query=new URLSearchParams();
    for(const [key,value] of Object.entries(params))if(value&&(key!=='q'||!local||privateQuery))query.set(key,value);
    return sitePath('/engine/')+(query.size?'?'+query:'');
}
function destination(item){
    return link({module:item.group,type:item.owner,state:state.value});
}
function witness(label,bit,path){
    const dir=library.has(label)?'unity67-library/simulator':'simulator';
    const url='https://github.com/sherbondy/unity-polyspecs/blob/v'+root.dataset.engine+'/Validation/'+dir+'/'+encodeURIComponent(label)+'.json';
    const row=node('span',null,'ea-replay');
    row.append(node('span',path),anchor(label,url),node('span',bit>=0?'bit '+bit:'compiled'));
    return row;
}
function methodCode(item){
    const signature=item.method;
    const split=signature.indexOf('(');
    const code=node('code',null);
    code.title=signature;
    const name=signature.slice(0,split).replace(/#(\d+)$/,(_,n)=>
        '<'+Array.from({length:Number(n)},(_,i)=>'T'+i).join(', ')+'>');
    code.append(node('b',name));
    const args=signature.slice(split).replaceAll('->',' → ').replaceAll(',',', ')
        .replaceAll('!!','T').replace(/!(\d+)/g,'U$1').replace(/\x60\d+</g,'<');
    code.append(document.createTextNode(args));
    return code;
}
function show(page,matching,params){
    const fragment=document.createDocumentFragment();
    const start=pageSize*(page-1);
    const selected=matching.slice(start,start+pageSize);
    let previous=null;
    if(params.type){
        const scope=node('div',null,'ea-scope');
        scope.append(node('span',params.type),anchor('All types',link({...params,type:'',page:''})));
        fragment.append(scope);
    }
    if(!matching.length){
        fragment.append(node('p','No matching declarations. Clear a filter or try a shorter type or method name.'));
    }
    for(const item of selected){
        if(previous!==item.owner){
            const header=node('div',null,'ea-type');
            const titles=node('div',null);
            titles.append(node('small',item.group+' · '+item.namespace),anchor(item.short,destination(item)));
            header.append(titles);
            if(item.typeRef)header.append(reference('Unity type',item.typeRef));
            fragment.append(header);
            previous=item.owner;
        }
        const method=node('div',null,'ea-method');
        const body=node('div',null,'ea-signature');
        body.append(methodCode(item));
        if(item.ref)body.append(reference('Unity reference',item.ref));
        const evidence=node('div',null,'ea-proof');
        const tag=node('span',null,'ea-'+presentKinds[item.status]);
        tag.append(node('i',null),document.createTextNode(kinds[item.status]));
        evidence.append(tag);
        for(const path of item.paths)evidence.append(witness(...path));
        if(local){
            const {path,status}=local.get(item);
            const meaning=status==='inspect'?'Check report':status==='match'?'Same path ran':'Needs a test';
            evidence.append(node('span','Your build · '+path+' · '+meaning,'ea-path'));
        }
        method.append(body,evidence);
        const detail=samples(item);
        if(detail)method.append(detail);
        fragment.append(method);
    }
    const pages=Math.ceil(matching.length/pageSize);
    if(pages>1){
        const nav=node('div',null,'ea-page');
        nav.append(page>1?anchor('← Previous',link({...params,page:page-1})):node('span',''),
            node('span',count(page)+' / '+count(pages)),page<pages?anchor('Next →',link({...params,page:page+1})):node('span',''));
        fragment.append(nav);
    }
    results.replaceChildren(fragment);
    summary.textContent=matching.length?count(start+1)+'–'+count(start+selected.length)+' of '+count(matching.length)+' methods':'0 methods';
}
const clean=(el,value)=>{
    el.value=value??'';
    if(el.selectedIndex===-1)el.selectedIndex=0;
    return el.value;
};
async function display(url,scroll=false){
    const current=++iteration;
    if(local)localURL=url;
    const {searchParams:values}=url;
    const module=clean(assembly,values.get('module')),kind=clean(state,values.get('state'));
    const type=values.get('type')||'';
    const text=clean(q,values.get('q'));
    const needles=text.trim().split(/\s+/).map(findKey).filter(Boolean);
    const browse=!local&&!module&&!type&&!kind&&!needles.length;
    list.hidden=!browse;
    results.hidden=browse;
    if(scroll){
        form.scrollIntoView({block:'start'});
        summary.focus({preventScroll:true});
    }
    if(browse){
        summary.textContent=(assembly.length-1)+' modules';
        results.replaceChildren();
        return;
    }
    if(!entries){
        summary.textContent='Opening the method inventory…';
        results.replaceChildren();
        try{
            loading??=load();
            entries=await loading;
        }catch{
            loading=undefined;
            if(current===iteration){
                const retry=node('button','Retry');
                retry.type='button';
                retry.onclick=()=>display(new URL(location.href));
                summary.textContent='The method inventory could not load. ';
                summary.append(retry);
            }
            return;
        }
        if(current!==iteration)return;
    }
    const matching=entries.filter(e=>(!local||local.has(e)&&(!view||local.get(e).status===view))
        &&(!module||module===e.group)&&(!kind||kind===presentKinds[e.status])
        &&(!type||e.owner===type)&&needles.every(s=>e.search.includes(s)));
    if(needles.length){
        const rank=e=>needles.reduce((n,s)=>n+(e.path.endsWith('.'+s)||e.path===s?0:e.path.includes(s)?1:2),0);
        matching.sort((a,b)=>rank(a)-rank(b));
    }
    const page=Math.max(1,Math.min(Math.trunc(Number(values.get('page')))||1,Math.ceil(matching.length/pageSize)));
    show(page,matching,{module,type,q:text,state:kind});
}
function navigate(target,{replace=false,scroll=false}={}){
    const url=new URL(target,location.href);
    if(!local)history[replace?'replaceState':'pushState']({},'',url);
    display(url,scroll);
}
function filter(replace=false){
    const scope=(localURL||new URL(location.href)).searchParams;
    navigate(link({q:q.value,module:assembly.value,state:state.value,
        type:assembly.value===scope.get('module')?scope.get('type'):''},true),{replace});
}
root.addEventListener('click',event=>{
    const internal=event.target.closest('a[href^="'+sitePath('/engine/?')+'"]');
    if(!internal||event.button||event.altKey||event.metaKey||event.shiftKey||event.ctrlKey)return;
    event.preventDefault();
    const next=new URL(internal.href);
    if(local&&q.value&&(internal.closest('.ea-page')||internal.closest('.ea-scope')))next.searchParams.set('q',q.value);
    navigate(next,{scroll:true});
});
form.addEventListener('reset',e=>{e.preventDefault();navigate(sitePath('/engine/'));q.focus()});
form.addEventListener('submit',e=>{e.preventDefault();filter(true)});
q.addEventListener('input',()=>filter(true));
for(const el of [state,assembly])el.addEventListener('change',()=>filter());
window.addEventListener('popstate',()=>{forget();display(new URL(location.href))});
summary.tabIndex=-1;
form.hidden=false;
display(new URL(location.href));
