// The generated data is a small, verified subset of the two recordings.
// Row: observation, mm, hovering, selected, button downs, ups and clicks.
for(const panel of document.querySelectorAll('[data-poke]')){
    const data=JSON.parse(panel.dataset.poke);
    const get=q=>panel.querySelector(q);
    const mode=get('select'), scrub=get('input');
    const prev=get('[data-prev]'), next=get('[data-next]');
    const cues=Array.from(panel.querySelectorAll('[data-cue]'));
    const move=(q,x)=>get(q).setAttribute('transform','translate('+x+' 0)');
    const set=(q,s)=>get(q).textContent=s;
    function counters(q,row,prior){
        get(q).querySelectorAll('b').forEach((el,k)=>{
            el.textContent=row[4+k];
            el.toggleAttribute('data-fired',row[4+k]>(prior?.[4+k]??0));
        });
    }
    function show(i){
        const id=mode.selectedIndex, ray=id===2;
        const [unity,lens]=data.map(d=>d[id]);
        i=Math.max(0,Math.min(unity.length-1,i));
        const [sample,pos,over,select,down,up,click]=unity[i];
        const simulated=lens[i];
        scrub.value=i+1;
        prev.disabled=i===0;
        next.disabled=i===unity.length-1;
        set('output',(i+1)+' / '+unity.length);
        const point=x=>ray?76.5+(x+600)*.091:300-x;
        move(ray?'[data-aim]':'[data-tip]',point(pos));
        get(ray?'[data-hit]':'[data-second]').setAttribute('cx',point(simulated[1]));
        const pressed=down>up;
        const stage=over?(select?'Selected':'Hover'):'Outside';
        const gap=ray?'Ray X '+pos/1000+' m':pos+' mm to surface';
        set('[data-readout]',gap);
        set('[data-contact]',stage+'  ·  '+(pressed?'Pointer held':'Pointer up'));
        get('svg').setAttribute('aria-label',(ray?'Ray. ':'Poke. ')+gap+'. '+stage);
        panel.dataset.over=String(!!over);
        panel.dataset.pressed=String(pressed&&!!over);
        counters('[data-player]',unity[i],unity[i-1]);
        counters('[data-lens]',simulated,lens[i-1]);
        for(const button of cues)button.setAttribute('aria-pressed',String(Number(button.value)===i));
        const line=simulated.some((v,j)=>v!==unity[i][j])?'The readings differ here.':
            click&&id===1?'Down, up and click arrived together. Lifting the tip adds no second click.':
            click?'The pointer was released over the button. Unity and the Simulator each fired one click.':
            up?'Release outside delivered pointer up without a click.':
            pressed&&!over?'The ray left the button. The button still owns the press until release.':
            pressed&&!select?'Selection ended. Step forward to see pointer up and click.':
            pressed?'The button received pointer down in both runs. No click yet.':
            select?'The tip selected the button. Step forward to see the pointer events.':
            over?'The button is under the pointer. Hover alone does not click.':
            'The tip is outside the hover region. No events have fired.';
        set('[role=status]','Observation '+sample+' · '+line);
        scrub.setAttribute('aria-valuetext','Step '+(i+1)+' of '+unity.length+', '+stage+', '+gap);
    }
    function reset(){
        const id=mode.selectedIndex, rows=data[0][id], ray=id===2;
        const at=col=>rows.findIndex(r=>r[col]);
        const indices=[at(2),at(3),at(4),at(5),rows.findIndex((r,i)=>i>at(2)&&!r[2])];
        scrub.max=rows.length;
        get('[data-probe]').setAttribute('visibility',ray?'hidden':'visible');
        get('[data-beam]').setAttribute('visibility',ray?'visible':'hidden');
        set('[data-view]',ray?'Front view':'Side view');
        cues.forEach((b,k)=>{
            b.value=indices[k];
            b.hidden=(k===1&&ray)||(k===3&&id===1);
            b.textContent=k===2&&id===1?'Down + click':['Hover','Select','Down','Up','Exit'][k];
        });
        // Ray exit precedes pointer up, so order the shortcuts chronologically.
        cues.slice().sort((a,b)=>a.value-b.value).forEach(b=>b.parentElement.append(b));
        show(ray?at(5):at(4));
    }
    cues.forEach(b=>b.addEventListener('click',()=>show(Number(b.value))));
    mode.addEventListener('change',reset);
    scrub.addEventListener('input',()=>show(scrub.valueAsNumber-1));
    prev.addEventListener('click',()=>show(scrub.valueAsNumber-2));
    next.addEventListener('click',()=>show(scrub.valueAsNumber));
    for(const el of [mode,scrub,...cues])el.disabled=false;
    reset();
}
