import {sitePath} from './site-path.js';
const panel=document.querySelector('[data-parity]');
const find=key=>panel.querySelector(key);
const {releases,total,version,scope,priorities}=JSON.parse(find('[data-results]').textContent);
const selector=find('#benchmark-release'),gaps=find('[data-gaps]');
const focus=find('[data-priorities]');
const versions=Object.keys(releases);
const count=(n,total)=>n.toLocaleString('en-US')+' / '+total.toLocaleString('en-US');
const percent=(n,total)=>(100*n/total).toFixed(1)+'%';
const saved=new Set();
const areas=Array.from(panel.querySelectorAll('details'));
const openOnly=()=>gaps.getAttribute('aria-pressed')==='true';
function update(key){
    const ver=Object.hasOwn(releases,key)?key:version;
    selector.value=ver;
    const r=releases[ver],pass=new Set(r.passed);
    const before=versions[versions.indexOf(ver)-1];
    const change=before?r.score-releases[before].score:0;
    find('[data-score]').textContent=r.score+'%';
    find('[data-passes]').textContent=pass.size+' of '+total+' checks met';
    find('[data-delta]').textContent=before?(change?(change>0?'+':'')+change+' points':'Unchanged')+' vs '+before:'First release';
    find('[data-delta]').title='Change in percentage points';
    find('[data-release-link]').href=sitePath('/archive/#v-')+ver.replaceAll('.','-');
    focus.replaceChildren();
    for(const [id,label] of Object.entries(priorities[ver])){
        const link=document.createElement('a');
        link.href='#check-'+id;
        link.textContent=label;
        if(focus.childElementCount)focus.append(' · ');
        focus.append(link);
    }
    focus.parentElement.hidden=!focus.childElementCount;
    find('[data-name-count]').textContent=count(r.names,scope.names);
    find('[data-site-count]').textContent=count(r.sites,scope.sites);
    find('[data-names]').textContent=percent(r.names,scope.names);
    find('[data-sites]').textContent=percent(r.sites,scope.sites);
    panel.querySelectorAll('.parity-meter i').forEach((el,i)=>el.classList.toggle('met',i<pass.size));
    for(const section of areas){
        const dots=section.querySelectorAll('.parity-dots i');
        let met=0;
        section.querySelectorAll('[data-case]').forEach((li,i)=>{
            const ok=pass.has(li.dataset.case);
            if(ok)met++;
            li.dataset.met=String(ok);
            li.hidden=ok&&openOnly();
            li.firstElementChild.textContent=ok?'Met':'Open';
            dots[i].classList.toggle('met',ok);
            li.querySelector('.case-links').hidden=!ok&&!(ver===version&&li.dataset.case==='box');
            for(const a of li.querySelectorAll('[data-report]')){
                a.href='https://github.com/sherbondy/unity-polyspecs/blob/'+(r.source||'main')+'/Validation/'+a.dataset.report+'.json';
            }
        });
        section.querySelector('[data-ratio]').textContent=met+'/'+dots.length;
        section.hidden=openOnly()&&met===dots.length;
        if(openOnly())section.open=!section.hidden;
    }
    gaps.hidden=pass.size===total&&!openOnly();
}
function sync(){
    update(new URL(location.href).searchParams.get('v'));
    const target=document.getElementById(location.hash.slice(1));
    if(target?.matches('[data-case]')&&!target.hidden)target.closest('details').open=true;
}
focus.addEventListener('click',e=>{
    const link=e.target.closest('a');
    if(link&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){
        const item=document.getElementById(link.hash.slice(1));
        item.closest('details').open=true;
        item.focus({preventScroll:true});
    }
});
selector.addEventListener('change',()=>{
    const url=new URL(location.href);
    if(url.hash.startsWith('#check-'))url.hash='';
    if(selector.value===version)url.searchParams.delete('v');
    else url.searchParams.set('v',selector.value);
    history.pushState(null,'',url);
    sync();
});
gaps.addEventListener('click',()=>{
    if(!openOnly()){
        saved.clear();
        for(const row of areas)if(row.open)saved.add(row);
    }else for(const row of areas)row.open=saved.has(row);
    gaps.setAttribute('aria-pressed',String(!openOnly()));
    update(selector.value);
});
window.addEventListener('popstate',sync);
sync();
