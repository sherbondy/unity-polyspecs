for(const box of document.querySelectorAll('[data-ray-lab]')){
    const buttons=box.querySelectorAll('[data-curve]');
    const aim=box.querySelector('[data-aim]');
    const dots=box.querySelector('[data-points]');
    function update(){
        const active=box.querySelector('[aria-pressed=true]');
        const index=3*Number(aim.value)+Number(active.dataset.curve);
        for(const view of box.querySelectorAll('[data-ray-view]'))view.hidden=Number(view.dataset.rayView)!==index;
        box.classList.toggle('ray-plain',!dots.checked);
    }
    for(const b of buttons)b.addEventListener('click',()=>{
        for(const item of buttons)item.setAttribute('aria-pressed',String(item===b));
        update();
    });
    box.addEventListener('change',update);
    update();
}
