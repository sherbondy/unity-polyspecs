const stage=document.querySelector('[data-typing]');
if(stage){
    const q=selector=>stage.querySelector(selector);
    const frames=JSON.parse(q('[data-edits]').content.textContent);
    const cursor=q('input');
    const back=q('[data-back]'),next=q('[data-step]');
    const jumps=Array.from(stage.querySelectorAll('[data-jump]'));
    const labels={compose:'Compose',commit:'Commit',clear:'Clear',start:'Start',disable:'Disable',enable:'Enable'};
    function show(index){
        index=Math.max(0,Math.min(index,frames.length-1));
        const row=frames[index];
        const title=row.operation==='compose'&&!row.payload?'Cancel':labels[row.operation];
        cursor.value=index+1;
        cursor.setAttribute('aria-valuetext',(index+1)+' of '+frames.length+', '+title+(row.payload?' '+row.payload:''));
        q('[data-draft]').textContent=row.composing||'—';
        q('[data-value]').textContent=row.committed||'—';
        q('[data-total]').textContent=row.combined||'—';
        q('[data-detail]').textContent=row.payload||'';
        q('[data-current]').textContent=title;
        q('[data-counter]').textContent=(index+1)+' / '+frames.length;
        back.disabled=!index;
        next.disabled=index===frames.length-1;
        for(const button of jumps)button.setAttribute('aria-pressed',Number(button.dataset.jump)===index?'true':'false');
    }
    cursor.oninput=()=>show(+cursor.value-1);
    back.onclick=()=>show(+cursor.value-2);
    next.onclick=()=>show(+cursor.value);
    for(const button of jumps)button.onclick=()=>show(+button.dataset.jump);
    show(Number(cursor.value)-1);
}

const keys=document.querySelector('[data-keys]');
if(keys){
    const q=selector=>keys.querySelector(selector);
    const filter=q('input'),list=q('select'),rows=Array.from(list.options);
    const hint=q('[data-hint]');
    function display(){
        const row=list.selectedOptions[0];
        list.disabled=!row;
        q('[data-found]').hidden=!row;
        q('[data-number]').textContent='('+list.options.length+')';
        if(!row){
            hint.textContent='No matches. Try a key name, label or path.';
            return;
        }
        const key=row.dataset;
        const binding='<Keyboard>/'+key.name;
        q('[data-letter]').textContent=key.label;
        q('[data-binding]').textContent=binding;
        q('[data-control]').textContent='Key '+row.value+' · '+key.path;
        q('[data-copy]').dataset.copy=binding;
        hint.textContent='';
    }
    filter.oninput=()=>{
        const query=filter.value.trim().toLowerCase();
        const matches=rows.filter(row=>{
            const {name,label,path}=row.dataset;
            return [name,label,path,'<Keyboard>/'+name,row.value].some(v=>v.toLowerCase().includes(query));
        });
        const prior=list.value;
        list.replaceChildren(...matches);
        // Exact matches come first for overlapping names such as F1 and F12.
        const exact=matches.find(row=>[row.value,row.dataset.name,row.dataset.label].some(v=>v.toLowerCase()===query));
        const active=exact||matches.find(row=>row.value===prior)||matches[0];
        if(active)list.value=active.value;
        display();
    };
    list.onchange=display;
    display();
}
