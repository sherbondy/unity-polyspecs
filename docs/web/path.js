function replay(root){
    const frames=JSON.parse(root.dataset.series);
    const scale=+root.dataset.scale;
    const points=[...root.querySelectorAll('[data-point]')];
    const plan=frames.map(row=>row.map(([x,y])=>[(330+x*504/scale).toFixed(2),(165-y*504/scale).toFixed(2)]));
    controls(root,frames.length,i=>{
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
        root.querySelector('[data-playhead]').setAttribute('transform','translate('+(26+608*i/(frames.length-1))+' 0)');
    });
}
function courier(root){
    const frames=JSON.parse(root.dataset.series),physics=JSON.parse(root.dataset.physics);
    const scale=+root.dataset.scale;
    const xy=(data,j)=>data.map(row=>[(330+477*row[j]/scale).toFixed(3),(290-477*row[j+1]/scale).toFixed(3)]);
    const route=xy(frames,3),guide=xy(frames,0),track=xy(physics,2),body=xy(physics,0);
    const get=key=>root.querySelector('[data-'+key+']');
    const steps=[...root.querySelectorAll('[data-skip]')];
    const dot=(key,[x,y])=>{get(key).setAttribute('cx',x);get(key).setAttribute('cy',y)};
    const error=(a,n)=>Math.hypot(...a.slice(0,n).map((v,j)=>v-a[j+n]))/scale*1e6;
    controls(root,frames.length,i=>{
        const pose=frames[i],k=pose[7],step=physics[k];
        dot('unity-route',guide[i]);dot('export-route',route[i]);
        get('unity-track').setAttribute('transform','translate('+body[k]+')');
        get('export-track').setAttribute('transform','translate('+track[k]+')scale('+step[4]+' 1)');
        get('route').setAttribute('points',route.slice(0,i+1).join(' '));
        get('track').setAttribute('points',track.slice(0,k+1).join(' '));
        get('route-delta').textContent=error(pose,3).toFixed(3)+' µm';
        get('body-delta').textContent=error(step,2).toFixed(3)+' µm';
        get('step').textContent=k+' / '+(physics.length-1);
        get('facing').textContent=step[4]>0?'Right':'Left';
        for(const el of steps)el.toggleAttribute('data-current',+el.dataset.skip===i+1);
    });
}
function controls(root,count,render){
    const slider=root.querySelector('input'),button=root.querySelector('[data-replay]'),hz=+root.dataset.rate;
    let animation=0;
    function pause(){
        cancelAnimationFrame(animation);animation=0;
        button.classList.remove('playing');
        button.setAttribute('aria-label','Play replay');
    }
    function paint(){
        const i=+slider.value-1;
        render(i);
        root.querySelector('[data-counter]').textContent=String(i+1).padStart(3,'0')+' / '+count;
        slider.setAttribute('aria-valuetext','Frame '+(i+1)+' of '+count+', '+((i+1)/hz).toFixed(2)+' seconds');
    }
    for(const jump of root.querySelectorAll('[data-skip]'))jump.addEventListener('click',()=>{
        pause();slider.value=jump.dataset.skip;paint();
    });
    slider.addEventListener('input',()=>{pause();paint()});
    button.addEventListener('click',()=>{
        if(animation)return pause();
        if(slider.value===slider.max)slider.value=1;
        const start=performance.now(),at=+slider.value;
        function step(t){
            slider.value=Math.min(count,at+Math.floor(Math.max(0,t-start)*hz/1000));
            paint();
            if(+slider.value>=count)pause();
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
for(const item of document.querySelectorAll('[data-courier]'))courier(item);
