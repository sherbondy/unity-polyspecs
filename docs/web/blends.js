import {polyBlendSpace} from 'polyspecs:blends';

for(const root of document.querySelectorAll('[data-blend-study]')){
    const one=s=>root.querySelector(s);
    const all=s=>Array.from(root.querySelectorAll(s));
    const solve=polyBlendSpace();
    const {points,steps,samples}=JSON.parse(one('[data-weights]').textContent);
    const types=['SimpleDirectional2D','FreeformDirectional2D','FreeformCartesian2D'];
    const trees=types.map((type,i)=>({type,children:points.slice(0,i?7:5).map(point=>({point}))}));
    const graph=one('svg'),marker=one('.bs-pointer'),dots=all('[data-clip]'),bars=all('[data-bar]');
    const mode=one('select'),sliders=all('input'),presets=all('[data-point]'),record=one('[data-match]');
    const rays=points.map(([x,y],i)=>{
        const line=document.createElementNS('http://www.w3.org/2000/svg','line');
        line.setAttribute('x1',120+x*80);
        line.setAttribute('y1',194-y*80);
        line.style.stroke=dots[i].style.color;
        one('.bs-rays').append(line);
        return line;
    });
    const same=(a,b)=>Math.abs(a-b)<1e-7;
    function update(){
        const k=Number(mode.value),tree=trees[k];
        const [x,y]=sliders.map(input=>Number(input.value));
        const u=120+x*80,v=194-y*80;
        const match=steps.findIndex(([a,b])=>same(x,a)&&same(y,b));
        const weights=new Array(tree.children.length).fill(0);
        solve(tree,x,y,weights);
        marker.setAttribute('transform','translate('+u+' '+v+')');
        for(const [i,dot] of dots.entries()){
            const show=i<weights.length;
            const bar=bars[i],ray=rays[i],value=weights[i]||0;
            dot.style.display=show?'':'none';
            bar.hidden=!show;
            if(!show||!value)ray.style.display='none';
            else{
                ray.style.display='';
                ray.setAttribute('x2',u);ray.setAttribute('y2',v);
                ray.setAttribute('stroke-width',String(1+value*4));
                ray.style.opacity=.4+.5*value;
            }
            dot.querySelector('circle').setAttribute('r',String(10+value*10));
            bar.querySelector('output').textContent=Number((value*100).toFixed(1))+'%';
            bar.querySelector('b').style.width=value*100+'%';
        }
        for(const input of sliders)input.nextElementSibling.textContent=Number(input.value).toFixed(3);
        for(const button of presets)button.setAttribute('aria-pressed',String(match===Number(button.dataset.point)));
        const agrees=match>=0&&samples[k][match].every((n,i)=>Math.abs((weights[i]||0)*100000-n)<=1);
        const label=match<0?'Calculated here':agrees?'Unity + Simulator match':'Check recorded weights';
        if(record.textContent!==label)record.textContent=label;
        record.classList.toggle('bs-checked',agrees);
    }
    function move(x,y){
        sliders[0].value=x;sliders[1].value=y;
        update();
    }
    function drag(e){
        if(!graph.hasPointerCapture(e.pointerId))return;
        const r=graph.getBoundingClientRect();
        move(((e.clientX-r.left)*340/r.width-120)/80,(194-(e.clientY-r.top)*330/r.height)/80);
    }
    graph.addEventListener('pointerdown',e=>{
        if(e.button!==0||!e.isPrimary)return;
        graph.setPointerCapture(e.pointerId);
        drag(e);
    });
    graph.addEventListener('pointermove',drag);
    sliders.forEach(s=>s.addEventListener('input',update));
    mode.addEventListener('change',update);
    for(const button of presets)button.addEventListener('click',()=>move(...steps[Number(button.dataset.point)]));
    update();
}
