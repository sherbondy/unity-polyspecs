// One pair per fixed-step checkpoint. Values are measured maxima, never
// interpolated poses. The select and range both work offline by keyboard.
for(const root of document.querySelectorAll('[data-pose-study]')){
    const {lines,checkpoints,stepSeconds,limits}=JSON.parse(root.dataset.poseStudy);
    const get=name=>root.querySelector('[data-'+name+']');
    const scene=get('pose-scene'),range=get('pose-step'),chart=get('pose-bars');
    const bars=[...chart.querySelectorAll(':scope > div')];
    const comparison=[...root.querySelectorAll('[data-comparison]')];
    const dimension=[...root.querySelectorAll('[data-dimension]')];
    const labels=['Native','Script','Unity player','Unity Editor'];
    let metric=0,mode=0,peak=0;
    const text=(name,value)=>{get('pose-'+name).textContent=value};
    const unit=()=>metric?'°':' mm';
    function format(n){
        if(n===0)return '0';
        return n<.001?'<0.001':String(Number(n.toFixed(n<.1?4:n<1?3:2)));
    }
    function selected(){
        return lines[Number(scene.value)];
    }
    function value(i,side){
        return selected().profiles[2*mode+side][i][metric];
    }
    function update(index){
        range.value=String(index);
        const step=checkpoints[index];
        const label='Step '+step+' · '+(stepSeconds*step).toFixed(2)+' s';
        range.setAttribute('aria-valuetext',label);
        text('time',label);
        for(let side=0;side<2;side++){
            const target=side?'b':'a';
            const n=value(index,side);
            text(target,format(n)+unit());
            get('pose-'+target).classList.toggle('is-over',n>limits[metric]);
        }
        bars.forEach((el,i)=>el.classList.toggle('is-current',i===index));
    }
    function draw(){
        const row=selected(),limit=limits[metric];
        const heights=checkpoints.map((_,i)=>Math.max(value(i,0),value(i,1)));
        const max=Math.max(...heights);
        peak=heights.indexOf(max);
        const bound=max>0?max:limit;
        const pow=10**Math.floor(Math.log10(bound));
        const scaled=pow*[1,2,5,10].find(v=>v*pow>=bound);
        // Keep a nearby tolerance visible. Magnify sub-millimetre motion
        // with explicit scale labels, including a scale for exact matches.
        const top=bound<=limit&&bound>limit/4?limit:Math.max(scaled,.002);
        const guide=get('limit-line');
        guide.hidden=limit>top;
        guide.style.bottom=(100*limit/top)+'%';
        text('max',format(top));
        text('half',format(top/2));
        text('limit',limit+unit());
        text('first',labels[mode*2]);
        text('second',labels[mode*2+1]);
        const count=row.dynamic===1?'one moving body':row.dynamic+' moving bodies';
        text('note',mode?'Largest difference between two of five loads of the same scene in Unity, across '+count+'.':
            'Largest difference from the Unity player across five loads and '+count+'.');
        dimension.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===metric)));
        comparison.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)));
        bars.forEach((bar,i)=>{
            for(let side=0;side<2;side++){
                const height=value(i,side);
                bar.children[side].style.height=100*height/top+'%';
                bar.children[side].classList.toggle('nonzero',height>0);
            }
        });
        update(peak);
    }
    range.addEventListener('input',()=>update(Number(range.value)));
    const point=e=>{
        const box=chart.getBoundingClientRect();
        if(box.width<=0)return;
        const index=Math.floor((e.clientX-box.left)*bars.length/box.width);
        update(Math.max(0,Math.min(bars.length-1,index)));
    };
    chart.addEventListener('click',point);
    get('pose-peak').addEventListener('click',()=>update(peak));
    scene.addEventListener('change',draw);
    comparison.forEach((b,i)=>b.addEventListener('click',()=>{mode=i;draw()}));
    dimension.forEach((b,i)=>b.addEventListener('click',()=>{metric=i;draw()}));
    draw();
    root.hidden=false;
}
