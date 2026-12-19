for(const panel of document.querySelectorAll('[data-shelf]')){
    const masks=JSON.parse(panel.dataset.shelf);
    const items=[...panel.querySelectorAll('[data-bit]')];
    const notes=[
        'Combine red, blue and the direct address supply/Berry. Berry matches all three keys and appears once.',
        'Keep only prefabs with both labels. The returned location can load or spawn Berry.',
        'Resolve red first, then blue. Red has matches, so the query stops there.',
        'The red label finds two prefab locations. Filtering it for text files returns an empty list.',
        'The blue label loads Berry and Cedar. Releasing the group preserves any separate handles to Berry.'
    ];
    function draw(index){
        for(const button of panel.querySelectorAll('[data-merge]'))
            button.setAttribute('aria-pressed',String(Number(button.dataset.merge)===index));
        for(const item of items){
            const match=Boolean(masks[1][index]&Number(item.dataset.bit));
            item.classList.toggle('shelf-found',match);
            item.querySelector('[data-match]').textContent=match?'Included':'Skipped';
        }
        panel.querySelector('[data-why]').textContent=notes[index];
        for(const cell of panel.querySelectorAll('[data-host]')){
            const bits=masks[Number(cell.dataset.host)][index];
            cell.textContent=items.filter(item=>bits&Number(item.dataset.bit)).map(item=>item.querySelector('b').textContent).join(', ');
        }
    }
    for(const button of panel.querySelectorAll('[data-merge]'))
        button.addEventListener('click',()=>draw(Number(button.dataset.merge)));
    draw(0);
    panel.hidden=false;
}
