const root=document.querySelector('[data-trials]');
const form=root.querySelector('form');
const list=root.querySelector('.trial-rows');
const rows=Array.from(list.querySelectorAll('details'));
const clear=root.querySelector('[data-clear]');
const status=root.querySelector('[role=status]');
const empty=root.querySelector('[data-empty]');
const search=form.elements.q;
const names=rows.map(row=>row.querySelector('.trial-name').textContent.toLocaleLowerCase());
const fieldNames=['q','library','result'];

function filter(save=false){
    const url=new URL(location.href);
    let shown=0;
    const q=search.value.trim().toLocaleLowerCase();
    const library=form.elements.library.value,result=form.elements.result.value;
    for(let i=0;i<rows.length;i++){
        const row=rows[i];
        const match=(!library||row.dataset.library===library)&&(!result||row.dataset.result===result)&&names[i].includes(q);
        row.hidden=!match;
        if(match)shown++;
        else if(row.open)row.open=false;
    }
    list.scrollTop=0;
    const active=!!(q||library||result);
    clear.hidden=!active;
    empty.hidden=shown>0;
    status.textContent=active?shown+' of '+rows.length+' scenes':shown+' scenes';
    if(save){
        for(const key of fieldNames){
            const value=form.elements[key].value.trim();
            if(value)url.searchParams.set(key,value);
            else url.searchParams.delete(key);
        }
        if(url.hash.startsWith('#sample-'))url.hash='#compare-the-scenes';
        history.replaceState(history.state,'',url);
    }
}
function restore(){
    const url=new URL(location.href);
    for(const key of fieldNames)form.elements[key].value=url.searchParams.get(key)||'';
    for(const select of form.querySelectorAll('select'))if(select.selectedIndex<0)select.selectedIndex=0;
    filter();
    const linked=rows.find(row=>'#'+row.id===url.hash);
    if(linked){
        if(linked.hidden){form.reset();filter(true)}
        linked.open=true;
        linked.scrollIntoView({block:'nearest'});
    }
}
form.hidden=false;
form.addEventListener('submit',event=>event.preventDefault());
search.addEventListener('input',()=>filter(true));
for(const select of form.querySelectorAll('select'))select.addEventListener('change',()=>filter(true));
clear.addEventListener('click',()=>{form.reset();filter(true);search.focus()});
window.addEventListener('popstate',restore);
window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#sample-'))restore()});
restore();
