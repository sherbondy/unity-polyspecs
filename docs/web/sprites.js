// The background is a real Unity capture. The two comparisons come from
// signed Lenses at the same camera coordinates. Never resample the PNG.
for(const root of document.querySelectorAll('[data-sprite-study]')){
    const query=s=>root.querySelector(s),all=s=>Array.from(root.querySelectorAll(s));
    const {frames,points,f,point}=JSON.parse(query('[data-sprite-record]').textContent);
    const buttons=all('[data-ss-frame]'),images=all('.ss-plane img'),stage=query('.ss-plane');
    const dots=all('circle'),picker=query('input'),swatches=all('.ss-colors>div');
    let current=f,selected=point;
    const values=p=>frames[current].samples.map(row=>row.slice(3*p,3*p+3));
    const difference=([ref,...rows])=>rows.map(row=>Math.max(...row.map((v,k)=>Math.abs(v-ref[k]))));
    function choose(p){
        dots[selected].classList.remove('chosen');
        selected=p;
        dots[p].classList.add('chosen');
        picker.value=String(p+1);
        picker.setAttribute('aria-valuetext','Point '+(p+1)+' of '+points.length);
        query('[data-ss-number]').textContent=(p+1)+' / '+points.length;
        const rgb=values(p);
        for(const [i,node] of swatches.entries()){
            node.querySelector('i').style.backgroundColor='rgb('+rgb[i].join(',')+')';
            node.querySelector('output').textContent=rgb[i].join(' ');
        }
        const [first,second]=difference(rgb);
        query('[data-ss-gap]').textContent='Peak RGB error · Default '+first+' · Linear '+second;
    }
    for(const [i,button] of buttons.entries())button.addEventListener('click',()=>{
        current=i;
        for(let j=0;j<frames.length;j++){
            buttons[j].setAttribute('aria-pressed',String(j===i));
            images[j].hidden=j!==i;
        }
        query('[data-ss-clock]').textContent='· Frame '+frames[i].frame;
        choose(selected);
    });
    stage.addEventListener('click',e=>{
        const box=stage.getBoundingClientRect();
        const x=1024*(e.clientX-box.left)/box.width,y=768*(e.clientY-box.top)/box.height;
        const distance=points.map(([a,b])=>(a+.5-x)**2+(b+.5-y)**2);
        choose(distance.indexOf(Math.min(...distance)));
    });
    query('[data-ss-worst]').addEventListener('click',()=>{
        const list=points.map((_,i)=>Math.max(...difference(values(i))));
        choose(list.indexOf(Math.max(...list)));
    });
    picker.addEventListener('input',()=>choose(picker.valueAsNumber-1));
    choose(selected);
}
