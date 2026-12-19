// A schematic of snapshots from the signed Lens, with no interpolated data.
for(const root of document.querySelectorAll('[data-gantry]')){
    const steps=JSON.parse(root.dataset.gantry);
    const get=key=>root.querySelector('[data-g-'+key+']');
    const text=(key,value)=>{get(key).textContent=value;};
    const buttons=[...root.querySelectorAll('[data-g-step]')];
    const boxes=[...root.querySelectorAll('[data-g-box]')];
    const counters=[...root.querySelectorAll('[data-g-count]')];
    function show(i){
        const s=steps[i];
        buttons.forEach((button,k)=>button.setAttribute('aria-pressed',String(i===k)));
        text('name',s.path);
        text('delivery',s.units+' / '+s.capacity+' units');
        text('position','Local X  '+s.x.toFixed(3));
        text('collider','Collider '+(s.collider?'on':'off'));
        get('collider').classList.toggle('g-off',!s.collider);
        get('sign').setAttribute('transform','translate('+(30+s.x*480)+' 0)');
        get('arrow').setAttribute('transform','scale('+(s.flip?-1:1)+' 1)');
        get('hit').setAttribute('visibility',s.collider?'visible':'hidden');
        boxes.forEach((el,k)=>el.setAttribute('fill',k>=s.capacity?'none':k<s.units?'#59e5c9':'#35434f'));
        const values=[s.awake,s.enable,s.disable,s.start];
        counters.forEach((el,k)=>{el.textContent=values[k];});
        text('code',s.code.split('\n').map(line=>line+';').join('\n'));
        text('detail',s.detail);
    }
    buttons.forEach((button,i)=>button.addEventListener('click',()=>show(i)));
    show(0);
    root.hidden=false;
}
