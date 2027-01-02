function clock(root){
    const find=key=>root.querySelector(key);
    const data=JSON.parse(find('template').content.textContent);
    const select=find('select'),cursor=find('input'),plot=find('.fc-plot');
    const limits=root.querySelectorAll('button[data-limit]');
    let limit=60,values=[];
    const x=i=>1000*i/(values.length-1);
    const y=v=>Math.max(0,100-v/1000);
    function inspect(index){
        const i=Math.max(0,Math.min(index,values.length-1));
        const frame='Frame '+(i+1)+' / '+values.length,ms=(values[i]/1000).toFixed(2)+' ms';
        cursor.value=String(i+1);
        cursor.setAttribute('aria-valuetext',frame+', '+ms);
        find('output').textContent=frame+' · '+ms;
        const guide=find('.fc-guide');
        guide.style.left=x(i)/10+'%';
        guide.style.setProperty('--reading',y(values[i])+'%');
        guide.classList.toggle('late',values[i]*30>1e6);
    }
    function slowest(){inspect(values.indexOf(Math.max(...values)))}
    function draw(){
        const row=data[select.value][limit];
        values=row.times;
        cursor.max=values.length;
        find('[data-avg]').textContent=row.fps.toFixed(2)+' fps';
        find('[data-p95]').textContent=row.p95.toFixed(2)+' ms';
        find('[data-late]').textContent=row.late+' / '+values.length;
        root.classList.toggle('met',row.met);
        const late=row.late*20>values.length;
        find('strong').textContent=row.met?'Meets both targets.':
            row.fps>=30?'Meets 30 fps. More than 5% of frames ran late.':
            late?'Below 30 fps. More than 5% of frames ran late.':'Below 30 fps. At least 95% of frames were on time.';
        const curve='M'+values.map((v,i)=>x(i).toFixed(2)+' '+y(v).toFixed(2)).join('L');
        find('.fc-line').setAttribute('d',curve);
        find('.fc-area').setAttribute('d',curve+'L1000 100H0Z');
        find('.fc-over').setAttribute('d',values.map((v,i)=>v>100000?'M'+x(i).toFixed(2)+' 0v5':'').join(''));
        for(const button of limits)button.setAttribute('aria-pressed',String(Number(button.dataset.limit)===limit));
        slowest();
    }
    for(const button of limits)button.addEventListener('click',()=>{limit=Number(button.dataset.limit);draw()});
    select.addEventListener('change',draw);
    cursor.addEventListener('input',()=>inspect(cursor.valueAsNumber-1));
    find('[data-slowest]').addEventListener('click',slowest);
    const pointer=e=>{
        const box=plot.getBoundingClientRect();
        inspect(Math.round((e.clientX-box.left)/box.width*(values.length-1)));
    };
    plot.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        e.preventDefault();
        plot.setPointerCapture(e.pointerId);
        cursor.focus({preventScroll:true});
        pointer(e);
    });
    plot.addEventListener('pointermove',e=>{if(plot.hasPointerCapture(e.pointerId))pointer(e)});
    draw();
    root.hidden=false;
}
for(const figure of document.querySelectorAll('[data-frame-clock]'))clock(figure);
