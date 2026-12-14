function replay(root){
    const frames=JSON.parse(root.dataset.series);
    const scale=+root.dataset.scale,hz=+root.dataset.rate;
    const slider=root.querySelector('input'),button=root.querySelector('[data-replay]');
    const points=[...root.querySelectorAll('[data-point]')];
    const plan=frames.map(row=>row.map(([x,y])=>[(330+x*504/scale).toFixed(2),(165-y*504/scale).toFixed(2)]));
    let animation=0;
    function pause(){
        cancelAnimationFrame(animation);animation=0;
        button.classList.remove('playing');
        button.setAttribute('aria-label','Play replay');
    }
    function paint(){
        const i=+slider.value-1;
        points.forEach(node=>{
            const [x,y]=plan[i][+node.dataset.point];
            node.setAttribute('cx',x);
            node.setAttribute('cy',y);
        });
        for(const line of root.querySelectorAll('[data-tail],[data-line]')){
            const j=+(line.dataset.tail||1);
            const begin=j===1?0:Math.max(0,i-15);
            line.setAttribute('points',plan.slice(begin,i+1).map(row=>row[j].join(',')).join(' '));
        }
        const row=frames[i];
        const delta=Math.max(...[0,2,4,6].map(j=>Math.hypot(...row[j].map((v,k)=>v-row[j+1][k]))/scale));
        root.querySelector('[data-delta]').textContent=(delta*1e6).toFixed(3)+' µm';
        root.querySelector('[data-counter]').textContent=String(i+1).padStart(3,'0')+' / '+frames.length;
        root.querySelector('[data-playhead]').setAttribute('transform','translate('+(26+608*i/(frames.length-1))+' 0)');
        slider.setAttribute('aria-valuetext','Frame '+(i+1)+' of '+frames.length+', '+((i+1)/hz).toFixed(2)+' seconds');
    }
    slider.addEventListener('input',()=>{pause();paint()});
    button.addEventListener('click',()=>{
        if(animation)return pause();
        if(slider.value===slider.max)slider.value=1;
        const start=performance.now(),at=+slider.value;
        function step(t){
            slider.value=Math.min(frames.length,at+Math.floor(Math.max(0,t-start)*hz/1000));
            paint();
            if(+slider.value>=frames.length)pause();
            else animation=requestAnimationFrame(step);
        }
        button.setAttribute('aria-label','Pause replay');
        button.classList.add('playing');
        animation=requestAnimationFrame(step);
    });
    window.addEventListener('pagehide',pause);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
    paint();
}
for(const item of document.querySelectorAll('[data-path-study]'))replay(item);
