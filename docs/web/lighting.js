for(const section of document.querySelectorAll('[data-diff]')){
    const tabs=Array.from(section.querySelectorAll('[data-chart]'));
    const panels=Array.from(section.querySelectorAll('[data-chapter]'));
    const ranges=panels.map(p=>p.querySelector('input'));
    function split(value){
        section.style.setProperty('--split',value+'%');
        for(const input of ranges){
            input.value=value;
            input.setAttribute('aria-valuetext',value+'% Unity, '+(100-value)+'% Lens Studio');
        }
    }
    const blend=section.querySelector('[data-blend]');
    function activate(option){
        for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab===option));
        for(const item of panels)item.hidden=item.dataset.chapter!==option.dataset.chart||
            !!blend&&Number(item.dataset.layer)!==Number(blend.checked);
    }
    blend?.addEventListener('change',()=>activate(tabs.find(t=>t.getAttribute('aria-pressed')==='true')));
    for(const option of tabs)option.addEventListener('click',()=>activate(option));
    for(const input of ranges)input.addEventListener('input',()=>split(input.value));
    split(50);
}

for(const card of document.querySelectorAll('.paint-demo')){
    const select=card.querySelector('select'),marks=card.querySelector('[data-errors]');
    function choose(){
        const chosen=Number(select.value),i=chosen-1;
        for(const reading of card.querySelectorAll('[data-reading]'))reading.hidden=Number(reading.dataset.reading)!==chosen;
        for(const box of card.querySelectorAll('.paint-focus')){
            box.hidden=!chosen;
            if(!chosen)continue;
            box.style.left=((384+177.6*(i%4-1.5)-85)/768*100)+'%';
            box.style.top=((288+177.6*(Math.floor(i/4)-1)-85)/576*100)+'%';
        }
    }
    select.addEventListener('change',choose);
    marks.addEventListener('click',()=>{
        const show=card.classList.toggle('marked');
        marks.setAttribute('aria-pressed',String(show));
        marks.textContent=show?'Hide differences':'Mark differences';
    });
    choose();
}
