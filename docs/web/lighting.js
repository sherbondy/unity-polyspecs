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
    for(const option of tabs)option.addEventListener('click',()=>{
        for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab===option));
        for(const item of panels)item.hidden=item.dataset.chapter!==option.dataset.chart;
    });
    for(const input of ranges)input.addEventListener('input',()=>split(input.value));
    split(50);
}
