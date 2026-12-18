const plot=document.querySelector('[data-flight]');
if(plot){
    const rows=JSON.parse(plot.dataset.series);
    const find=key=>plot.querySelector(key);
    const index=find('[data-index]'),frame=find('[data-ms]'),cost=find('[data-cost]');
    const slider=find('input'),hair=find('.flight-hair');
    const ms=ns=>(ns/1e6).toFixed(2)+' ms';
    function inspect(n){
        const [time,tick]=rows[n-1];
        slider.value=n;
        index.textContent='Interval '+n;
        frame.textContent=ms(time);
        cost.textContent=ms(tick);
        hair.style.left=(n-.5)*100/rows.length+'%';
        const caption=find('[data-caption]');
        if(caption){
            const step=Math.floor((n-1)/10);
            caption.textContent='Score '+step*7+' / 210 · '+(step%2?'Advanced':'Standard')+
                ((n-1)%10===0?' · Label changed':' · Same label');
        }
        slider.setAttribute('aria-valuetext',n+' of '+rows.length+', frame '+ms(time)+', bridge '+ms(tick)+
            (caption?', '+caption.textContent:''));
    }
    function pointer(event){
        const rect=slider.getBoundingClientRect();
        const n=Math.floor(rows.length*(event.clientX-rect.left)/rect.width)+1;
        inspect(Math.max(1,Math.min(rows.length,n)));
    }
    slider.addEventListener('input',()=>inspect(slider.valueAsNumber));
    slider.addEventListener('pointermove',pointer);
    slider.addEventListener('click',event=>{if(event.detail>0)pointer(event)});
    find('button').addEventListener('click',()=>{
        inspect(Number(plot.dataset.peak));
        slider.focus({preventScroll:true});
    });
    inspect(slider.valueAsNumber);
}
