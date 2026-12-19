for(const card of document.querySelectorAll('[data-movie-fit]')){
    const clips=JSON.parse(card.dataset.movieFit);
    const one=selector=>card.querySelector(selector);
    const [source,target]=card.querySelectorAll('select');
    const cursor=one('input');
    const modes=Array.from(card.querySelectorAll('.mv-modes button'));
    const [size,portion]=card.querySelectorAll('.mv-facts b');
    const px=n=>String(Math.round(n*10)/10);
    let mode=3;

    function box(el,x,y,width,height){
        for(const [key,value] of Object.entries({x,y,width,height}))el.setAttribute(key,value);
    }
    function time(){
        const {frames,rate}=clips[source.selectedIndex];
        const n=Number(cursor.value),t=n/(frames-1),offset=64*t-32;
        one('.mv-time output').textContent=n;
        one('.mv-time span').textContent=(n/rate).toFixed(2)+' s';
        cursor.setAttribute('aria-valuetext','Frame '+n+', '+(n/rate).toFixed(2)+' seconds');
        one('.mv-sun').setAttribute('cy',93-41*t);
        one('.mv-rays').setAttribute('opacity',.45+.55*t);
        one('.mv-boat').setAttribute('transform','translate('+offset+' 0)');
    }
    function show(){
        const clip=clips[source.selectedIndex];
        const {w,h,modes:layouts}=clip.targets[target.selectedIndex];
        const [x,y,u,v]=layouts[mode];
        const k=Math.min(404/w,202/h),tw=k*w,th=k*h;
        const aw=tw*x/u,ah=th*y/v;
        for(const selector of ['.mv-window','.mv-rim'])box(one(selector),(456-tw)/2,(236-th)/2,tw,th);
        box(one('.mv-art'),(tw-aw)/2,(th-ah)/2,aw,ah);
        modes.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===mode)));
        size.textContent=px(w*x)+' × '+px(h*y);
        portion.textContent=px(100*u*v)+'%';
        const notes=[];
        const edge=(a,b,unit)=>px(a*(1-b)/2)+' '+unit;
        if(mode===5)notes.push('The full image stretches to the target proportions.');
        else{
            if(x<.99999)notes.push('Empty space of '+edge(w,x,'px')+' on each side.');
            if(y<.99999)notes.push('Empty space of '+edge(h,y,'px')+' above and below.');
            if(u<.99999)notes.push('Crops '+edge(clip.width,u,'source pixels')+' from each side.');
            if(v<.99999)notes.push('Crops '+edge(clip.height,v,'source pixels')+' from the top and bottom.');
        }
        one('.mv-facts p').textContent=notes.join(' ')||'The entire picture fills this target.';
        cursor.max=clip.frames-1;
        time();
    }

    modes.forEach((button,i)=>button.addEventListener('click',()=>{mode=i;show()}));
    cursor.addEventListener('input',time);
    source.addEventListener('change',show);
    target.addEventListener('change',show);
    show();
    card.hidden=false;
}
