import {dependencyBrowser} from './dependency-browser.js';

dependencyBrowser(document.querySelector('[data-dependency]'));

const root=document.querySelector('[data-trials]');
const form=root.querySelector('form');
const chooser=root.querySelector('fieldset');
const filters=root.querySelector('[data-trial-filters]');
const lists=Array.from(root.querySelectorAll('.trial-rows'));
const rows=lists.flatMap(list=>Array.from(list.querySelectorAll('details')));
const clear=root.querySelector('[data-clear]');
const status=root.querySelector('[role=status]');
const search=form.elements.q;
const names=rows.map(row=>row.querySelector('.trial-name').textContent.toLocaleLowerCase());
const fieldNames=['q','library','result'];
const selected=()=>chooser.querySelector('input:checked').value;
const linked=()=>rows.find(row=>'#'+row.id===location.hash);
let active='';

function filter(anchor,scroll=false){
    const runner=selected();
    const changing=active!==runner;
    active=runner;
    let shown=0;
    const q=search.value.trim().toLocaleLowerCase();
    const library=form.elements.library.value,result=form.elements.result.value;
    for(const part of root.querySelectorAll('[data-reference]'))part.hidden=part.dataset.reference!==runner;
    const list=lists.find(list=>!list.hidden);
    if(changing)list.before(filters);
    for(let i=0;i<rows.length;i++){
        const row=rows[i];
        const match=list===row.parentElement&&(!library||row.dataset.library===library)&&(!result||row.dataset.result===result)&&names[i].includes(q);
        row.hidden=!match;
        if(match)shown++;
        else if(row.open)row.open=false;
    }
    const narrowed=!!(q||library||result);
    clear.hidden=!narrowed;
    list.querySelector('[data-empty]').hidden=shown>0;
    list.toggleAttribute('data-single',shown===1);
    const total=list.querySelectorAll('details').length;
    status.textContent=(runner==='player'?'Player':'Play Mode')+' · '+(narrowed?shown+' of '+total:total)+' scenes';
    if(anchor&&!anchor.hidden){
        anchor.open=true;
        if(scroll)anchor.scrollIntoView({block:'nearest'});
        else list.scrollTop+=anchor.getBoundingClientRect().top-list.getBoundingClientRect().top;
    }else list.scrollTop=0;
}
function save(anchor){
    const url=new URL(location.href);
    for(const key of fieldNames){
        const value=form.elements[key].value.trim();
        if(value)url.searchParams.set(key,value);
        else url.searchParams.delete(key);
    }
    if(selected()==='play')url.searchParams.set('runner','play');
    else url.searchParams.delete('runner');
    if(anchor&&!anchor.hidden)url.hash=anchor.id;
    else if(linked())url.hash='#compare-the-scenes';
    history.replaceState(history.state,'',url);
}
function restore(){
    const url=new URL(location.href),target=linked();
    const runner=target?.parentElement.dataset.reference||(url.searchParams.get('runner')==='play'?'play':'player');
    chooser.querySelector('input[value='+runner+']').checked=true;
    for(const key of fieldNames)form.elements[key].value=url.searchParams.get(key)||'';
    for(const select of form.querySelectorAll('select'))if(select.selectedIndex<0)select.selectedIndex=0;
    filter(target,true);
    if(target?.hidden){
        // A paired trace can have a different outcome. Keep any compatible
        // filters so a reader can inspect the same package in both runners.
        if(target.dataset.library!==form.elements.library.value)form.elements.library.value='';
        if(target.dataset.result!==form.elements.result.value)form.elements.result.value='';
        if(!names[rows.indexOf(target)].includes(search.value.trim().toLocaleLowerCase()))search.value='';
        filter(target,true);
        save(target);
    }
}
function change(){filter();save()}
form.addEventListener('submit',event=>event.preventDefault());
search.addEventListener('input',change);
for(const select of form.querySelectorAll('select'))select.addEventListener('change',change);
chooser.addEventListener('change',()=>{
    const first=rows.find(r=>r.open&&!r.hidden);
    const anchor=rows.find(r=>r.dataset.scene===first?.dataset.scene&&r.parentElement.dataset.reference===selected());
    filter(anchor);
    save(anchor);
});
for(const row of rows)row.addEventListener('toggle',()=>{
    if(row.hidden)return;
    if(row.open){
        const list=row.parentElement;
        const region=list.getBoundingClientRect(),details=row.getBoundingClientRect();
        if(details.top<region.top||details.bottom>region.bottom)list.scrollTop+=details.top-region.top-1;
        save(row);
    }
    else if(linked()===row)save();
});
clear.addEventListener('click',()=>{form.reset();change();search.focus()});
window.addEventListener('popstate',restore);
window.addEventListener('hashchange',()=>{
    const row=linked();
    if(row){
        restore();
        row.querySelector('summary').focus({preventScroll:true});
    }
});
chooser.hidden=false;
filters.hidden=false;
restore();
