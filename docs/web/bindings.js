import {sitePath} from './site-path.js';
import {qualified,namespace,namespacePath,typeLabel,memberName,memberLabel} from '../symbols.mjs';

const key=value=>value.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const words=value=>key(value).split(' ').filter(Boolean);
const exact=(v,q)=>v===q?100:v.startsWith(q)?60:v.includes(q)?30:0;
const match=(terms,text)=>terms.every(term=>text.includes(term));
const all=(sel,node=document)=>Array.from(node.querySelectorAll(sel));

function followAnchor(){
    const target=document.getElementById(location.hash.slice(1));
    if(!target)return;
    if(target.matches('a.old-binding')){
        location.replace(target.href);
        return;
    }
    const group=target.closest('.ns-family,.ns-topic');
    const parent=target.closest('.bound-type');
    if(group)group.open=true;
    if(parent)parent.querySelector('details').open=true;
    const nested=target.closest('.call-group');
    if(nested)nested.open=true;
    if(group||parent||target.matches('[id^=message-]'))target.scrollIntoView({block:'start'});
}

function records(groups){
    const namespaces=new Map(),rows=[];
    for(const [kind,slug,methods] of groups){
        const ns=namespace(kind),path=sitePath(namespacePath(ns)),label=typeLabel(kind);
        namespaces.set(ns,{title:ns,detail:'Namespace',url:path,name:key(ns)});
        const title=ns+'.'+label;
        const byName=new Map();
        for(const raw of methods.split(' ')){
            const name=memberName(raw);
            if(!byName.has(name))byName.set(name,[]);
            byName.get(name).push(raw);
        }
        const members=Array.from(byName,([name,calls])=>({
            title:memberLabel(kind,name),name,terms:key(calls.join(' ')+' '+memberLabel(kind,name)),label:key(name)
        }));
        rows.push({title:label,detail:ns,url:path+'#'+slug,name:key(label),type:key(qualified(kind)+' '+title),members});
    }
    return [...namespaces.values(),...rows];
}
function find(rows,query){
    const q=key(query),terms=words(q),hits=[];
    for(const row of rows){
        if(!row.members){
            if(match(terms,row.name))hits.push({...row,score:exact(row.name,q)+5});
            continue;
        }
        const remaining=terms.filter(w=>!row.type.includes(w));
        if(!remaining.length){
            hits.push({...row,score:exact(row.name,q)+10});
            continue;
        }
        const rest=remaining.join(' ');
        let hit;
        for(const call of row.members){
            if(!match(remaining,call.terms))continue;
            const score=exact(row.name+' '+call.label,q)*2+exact(call.label,rest)+
                exact(call.terms,rest)/4+(terms.includes(row.name)?20:0);
            if(!hit||score>hit.score)hit={title:row.title+'.'+call.title,detail:row.detail,url:row.url+'--'+call.name,score};
        }
        if(hit)hits.push(hit);
    }
    return hits.sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title));
}
function result(row){
    const a=document.createElement('a'),title=document.createElement('span'),detail=document.createElement('small');
    a.href=row.url;
    title.textContent=row.title;
    detail.textContent=row.detail;
    a.append(title,detail);
    return a;
}

function directory(controls,input,report){
    const hits=document.querySelector('[data-binding-hits]'),groups=document.querySelector('[data-directory]');
    const messages=all('.hook-links [id]').map(el=>({title:el.textContent,detail:'Unity message',url:'#'+el.id,name:key(el.textContent)}));
    let loading;
    function load(){
        return loading??=fetch(sitePath('/reports/catalog.json')).then(r=>{
            if(!r.ok)throw Error('Missing catalog');
            return r.json();
        }).then(data=>[...records(data),...messages]).catch(()=>{loading=null;return null});
    }
    input.addEventListener('focus',load);
    async function render(){
        const q=input.value;
        const active=!!key(q);
        report(null);
        groups.hidden=active;
        hits.hidden=!active;
        hits.replaceChildren();
        for(const link of all('.track a[href^="#"]'))link.hidden=active;
        if(!active)return;
        hits.textContent='Searching…';
        const rows=await load();
        if(q!==input.value)return;
        if(!rows){
            hits.textContent='Search unavailable. Browse the namespaces below.';
            groups.hidden=false;
            for(const link of all('.track a[href^="#"]'))link.hidden=false;
            return;
        }
        const results=find(rows,q);
        report(results.length);
        hits.replaceChildren();
        let shown=0;
        const next=document.createElement('button');
        next.type='button';
        next.onclick=()=>{
            next.remove();
            const page=results.slice(shown,shown+30).map(result);
            hits.append(...page);
            if(shown)page[0]?.focus();
            shown+=page.length;
            if(shown<results.length){
                next.textContent='Show more · '+(results.length-shown)+' left';
                hits.append(next);
            }
        };
        next.click();
    }
    input.addEventListener('keydown',e=>{
        if(e.key==='Enter'&&!e.isComposing)hits.querySelector('a')?.click();
    });
    return render;
}

// Counts are tied to exact signatures in the exporter's inventory. Unmatched
// names have no denominator, so keep them visibly separate from a zero.
function evidenceMode(controls,items){
    const box=controls.querySelector('[data-evidence]');
    const host=document.querySelector('.ns-types'),summary=document.querySelector('.ns-evidence');
    const source=summary.querySelector('[data-profile]');
    const current=summary.querySelector('[data-current-tests]'),earlier=summary.querySelector('[data-earlier-tests]');
    const initial=new URL(location.href).searchParams;
    box.checked=initial.get('evidence')==='1';
    source.value=initial.get('profile')==='6.2'?'6.2':'6.7';
    const counts=value=>{
        if(value==='-')return 'No matching public declaration';
        const [all,compiled,seen]=value.split(',');
        return all+' public · '+compiled+' compiled · '+seen+' observed';
    };
    const access={get:'Read',set:'Write',add:'Add',remove:'Remove'};
    // Decorate lazily. Switching profiles must preserve search, disclosure
    // and the focused control, even for a namespace with thousands of calls.
    const labels=[];
    function attach(){
        for(const {el,rows} of items){
            const type=el.querySelector('.type-body');
            const caption=document.createElement('p');
            caption.className='method-counts';
            labels.push({item:caption,prefix:'Declared on this type · ',now:type.dataset.methods,then:type.dataset.baseline});
            type.querySelector('.type-handle').after(caption);
            for(const {row} of rows){
                const keys=row.dataset.calls.split(' '),data=row.dataset.measured.split('|'),prior=row.dataset.baseline.split('|');
                const label=document.createElement('span');
                label.className='method-counts';
                for(const [i,k] of keys.entries()){
                    const item=document.createElement('span');
                    const tag=access[k.split('_')[0]];
                    labels.push({item,prefix:keys.length>1?(tag||k)+' · ':'',now:data[i],then:prior[i]});
                    label.append(item);
                }
                row.append(label);
            }
        }
    }
    let selected;
    function update(){
        const baseline=source.value==='6.2';
        if(box.checked&&selected!==source.value){
            if(!labels.length)attach();
            for(const {item,prefix,now,then} of labels)item.textContent=prefix+counts(baseline?then:now);
            selected=source.value;
        }
        current.hidden=baseline;
        earlier.hidden=!baseline;
        summary.hidden=!box.checked;
        host.classList.toggle('show-evidence',box.checked);
    }
    function change(){
        update();
        const url=new URL(location.href);
        if(box.checked)url.searchParams.set('evidence','1');
        else url.searchParams.delete('evidence');
        if(box.checked&&source.value==='6.2')url.searchParams.set('profile','6.2');
        else url.searchParams.delete('profile');
        history.replaceState(history.state,'',url);
    }
    update();
    box.addEventListener('change',change);
    source.addEventListener('change',change);
}

function local(controls,input,report){
    const buckets=all('.ns-topic'),subgroups=all('.call-group');
    const items=all('.bound-type').map(el=>{
        const type=el.dataset.type;
        return {el,details:el.querySelector('details'),sub:all('.call-group',el),name:key(qualified(type)+' '+typeLabel(type)),
            rows:all('.call-row',el).map(row=>({row,text:key([row.dataset.calls,row.querySelector('.call-label').textContent,row.dataset.swatch,row.dataset.family,
                row.closest('.call-group')?.querySelector('summary span')?.textContent].join(' '))}))};
    });
    evidenceMode(controls,items);
    const toggle=controls.querySelector('[data-disclose]'),il=controls.querySelector('[data-il]');
    const open=()=>buckets.every(g=>g.hidden||g.open)&&items.every(i=>i.el.hidden||i.details.open)&&subgroups.every(g=>g.hidden||g.open);
    const caption=()=>{toggle.textContent=open()?'Collapse all':'Expand all'};
    const mode=()=>document.querySelector('.ns-types').classList.toggle('use-il',il.checked);
    mode();
    il.addEventListener('change',mode);
    document.addEventListener('toggle',e=>{if(e.target.tagName==='DETAILS')caption()},true);
    toggle.onclick=()=>{
        const value=!open();
        for(const group of buckets)if(!group.hidden)group.open=value;
        for(const item of items)if(!item.el.hidden)item.details.open=value;
        for(const group of subgroups)if(!group.hidden)group.open=value;
        caption();
    };
    let before,previousTopics,previousGroups;
    return ()=>{
        const terms=words(input.value);
        if(terms.length&&!before){
            before=items.map(i=>i.details.open);
            previousTopics=buckets.map(el=>el.open);
            previousGroups=new Map(subgroups.map(el=>[el,el.open]));
        }
        let count=0;
        for(const [i,{el,name,rows,details,sub}] of items.entries()){
            const rest=terms.filter(term=>!name.includes(term));
            let visible=0;
            for(const {row,text} of rows){
                row.hidden=!match(rest,text);
                if(!row.hidden)visible++;
            }
            for(const group of sub){
                const matches=group.querySelectorAll('.call-row:not([hidden])').length;
                group.hidden=!matches;
                group.querySelector('small').textContent=String(matches);
                if(terms.length)group.open=!!matches&&rest.length>0;
                else if(previousGroups)group.open=previousGroups.get(group);
            }
            el.hidden=!visible;
            if(visible)count++;
            if(terms.length)details.open=!!visible&&(!!rest.length||name.endsWith(key(input.value)));
            else if(before)details.open=before[i];
        }
        for(const [i,el] of buckets.entries()){
            if(terms.length)el.open=true;else if(before)el.open=previousTopics[i];
        }
        if(!terms.length){before=null;previousGroups=null}
        if(count===1&&terms.length)items.find(i=>!i.el.hidden).details.open=true;
        for(const group of all('[data-initial]'))group.hidden=!group.querySelector('.bound-type:not([hidden])');
        for(const link of all('.track a[href^="#"]'))link.hidden=!!document.getElementById(link.hash.slice(1))?.closest('[hidden]');
        report(terms.length?count:null);
        toggle.hidden=!count;
        caption();
    };
}

const controls=document.querySelector('[data-browser]');
if(controls){
    const input=controls.querySelector('input[type=search]'),output=controls.querySelector('output'),empty=controls.querySelector('[data-no-results]');
    const report=count=>{
        output.textContent=count===null?'':count+' match'+(count===1?'':'es');
        empty.hidden=count!==0;
    };
    const render=(controls.dataset.browser==='all'?directory:local)(controls,input,report);
    const clear=()=>{input.value='';render()};
    controls.hidden=false;
    input.addEventListener('input',render);
    input.addEventListener('keydown',e=>{if(e.key==='Escape')clear()});
    controls.querySelector('[data-clear]').onclick=()=>{clear();input.focus()};
    const reveal=()=>{clear();followAnchor()};
    window.addEventListener('hashchange',reveal);
    window.addEventListener('pageshow',e=>{if(e.persisted)render()});
    // Clicking the same hash after closing a disclosure does not fire hashchange.
    document.addEventListener('click',e=>{
        const link=e.target.closest('a');
        if(link&&link.hash&&link.href===location.href)reveal();
    });
    if(location.hash)reveal();else render();
}
