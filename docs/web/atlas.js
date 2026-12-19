for(const root of document.querySelectorAll('[data-atlas]')){
    const sheets=[...root.querySelectorAll('[data-sheet]')];
    const lengths=[...root.querySelectorAll('[data-length]')];
    let selected=1;
    function show(stage,slot,glyph){
        const sheet=sheets[stage];
        const buttons=[...sheet.querySelectorAll('[data-slot]')];
        selected=Math.min(slot,buttons.length-1);
        lengths.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===stage)));
        sheets.forEach((s,i)=>s.hidden=i!==stage);
        buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
        sheet.querySelectorAll('[data-map]').forEach((map,i)=>map.hidden=i!==selected);
        const letter=glyph||sheet.querySelector('[data-letter="'+selected+'"]');
        sheet.querySelectorAll('[data-letter]').forEach(item=>{
            item.classList.toggle('selected',+item.dataset.letter===selected);
            item.tabIndex=item===letter?0:-1;
            item.setAttribute('aria-current',String(item===letter));
        });
        const {index,rect,page,vertex}=letter.dataset;
        sheet.querySelectorAll('[data-cell]').forEach(item=>
            item.classList.toggle('picked',item.dataset.cell===index));
        const status=sheet.querySelector('[data-atlas-status]');
        const [x,y,u,v]=rect.split(',');
        status.querySelector('span').textContent='Slot '+selected+' uses page '+page+'. '+
            letter.textContent+' spans vertices '+vertex+'–'+(+vertex+3)+'.';
        status.querySelector('small').textContent='UV\u00a0('+x+',\u00a0'+y+') → ('+u+',\u00a0'+v+')';
    }
    lengths.forEach((button,i)=>button.addEventListener('click',()=>show(i,selected)));
    sheets.forEach((sheet,i)=>{
        sheet.querySelectorAll('[data-slot]').forEach((button,j)=>
            button.addEventListener('click',()=>show(i,j)));
        const letters=[...sheet.querySelectorAll('[data-letter]')];
        function pick(letter){show(i,+letter.dataset.letter,letter)}
        sheet.querySelectorAll('[data-cell]').forEach(cell=>
            cell.addEventListener('click',()=>pick(letters[+cell.dataset.cell])));
        letters.forEach((letter,j)=>{
            letter.addEventListener('click',()=>pick(letter));
            letter.addEventListener('keydown',event=>{
                const last=letters.length-1;
                const key=event.key;
                if(event.metaKey||event.altKey||event.ctrlKey)return;
                const move={Home:0,End:last,ArrowLeft:Math.max(0,j-1),ArrowRight:Math.min(last,j+1)};
                if(!Object.hasOwn(move,key))return;
                event.preventDefault();
                const target=letters[move[key]];
                pick(target);
                target.focus();
            });
        });
    });
    show(0,1);
}
