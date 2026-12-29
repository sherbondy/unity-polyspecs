// Read out the selected player's actual values. Keep visual position, action
// values and the touchscreen lifetime separate, especially during cancellation.
for(const panel of document.querySelectorAll('[data-touch-trace]')){
    const recordings=JSON.parse(panel.dataset.touchTrace);
    const get=s=>panel.querySelector(s);
    const slider=get('input'), source=get('select'), prev=get('[data-prev]'), next=get('[data-next]');
    const jumps=Array.from(panel.querySelectorAll('[data-sample]'));
    const keys=Array.from(panel.querySelectorAll('.tc-center span'));
    const controls=Array.from(panel.querySelectorAll('tbody tr'));
    const precision=x=>String(Number(x.toPrecision(9)));
    const names=['West','North','A','B'];
    const pair=(a,b)=>a.toFixed(2)+', '+b.toFixed(2);
    function draw(which,x,y,px,py){
        const stick=get('[data-stick="'+which+'"]');
        const dot=stick.querySelector('[data-dot]'), arm=stick.querySelector('[data-arm]');
        dot.setAttribute('cx',x*48);
        dot.setAttribute('cy',-y*48);
        arm.setAttribute('x2',x*48);
        arm.setAttribute('y2',-y*48);
        stick.querySelector('[data-axis]').textContent=pair(x,y);
        stick.querySelector('[data-anchor]').textContent='UI '+Math.round(px)+', '+Math.round(py);
    }
    function show(n){
        const i=Math.max(1,Math.min(recordings[0].length,n));
        slider.value=i;
        prev.disabled=i===1;
        next.disabled=i===recordings[0].length;
        get('output').textContent=i+' / '+recordings[0].length;
        const row=recordings[source.selectedIndex][i-1];
        const other=recordings[1-source.selectedIndex][i-1];
        const [lx,ly,rx,ry]=row;
        const [ax,ay,bx,by,held]=row.slice(8);
        draw('left',lx,ly,ax,ay);
        draw('right',rx,ry,bx,by);
        const pressed=[];
        for(const [k,key] of keys.entries()){
            key.toggleAttribute('data-held',!!row[4+k]);
            if(row[4+k])pressed.push(names[k]);
        }
        const touch=held?'Touch active':'Touch released';
        const contact=get('[data-touch]');
        contact.toggleAttribute('data-held',!!held);
        contact.textContent=touch;
        const count=row.filter((value,k)=>value===other[k]).length;
        const comparison=count+' of 13 values equal';
        get('[data-comparison]').textContent=comparison;
        for(const [k,tr] of controls.entries()){
            const left=recordings[0][i-1][k],right=recordings[1][i-1][k];
            tr.toggleAttribute('data-different',left!==right);
            tr.cells[1].textContent=precision(left);
            tr.cells[2].textContent=precision(right);
        }
        for(const jump of jumps)jump.setAttribute('aria-pressed',String(+jump.dataset.sample===i));
        const values=`Left ${pair(lx,ly)}. Right ${pair(rx,ry)}. ${pressed.length?pressed.join(' and ')+' held':'No keys held'}.`;
        slider.setAttribute('aria-valuetext',`Sample ${i}. ${touch}. ${values} ${comparison}.`);
        get('[role=status]').textContent=`${touch}. ${values} Left UI at ${pair(ax,ay)}. Right UI at ${pair(bx,by)}. ${comparison}.`;
    }
    slider.disabled=source.disabled=false;
    slider.addEventListener('input',()=>show(+slider.value));
    source.addEventListener('change',()=>show(+slider.value));
    prev.addEventListener('click',()=>show(+slider.value-1));
    next.addEventListener('click',()=>show(+slider.value+1));
    for(const jump of jumps){
        jump.disabled=false;
        jump.addEventListener('click',()=>show(+jump.dataset.sample));
    }
    show(+slider.value);
}
