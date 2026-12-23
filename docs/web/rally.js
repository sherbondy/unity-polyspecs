import {sitePath} from './site-path.js';
async function mount(root){
    const query=selector=>root.querySelector(selector);
    const each=selector=>Array.from(root.querySelectorAll(selector));
    const result=await fetch(sitePath('/reports/rally-motion.json'));
    if(!result.ok)throw Error('No recorded braking trials');
    const data=await result.json();
    const slider=query('input'),play=query('[data-drive]'),summary=query('[data-summary]'),zone=query('[data-zone]');
    const parts=[query('[data-body]'),query('[data-front]'),query('[data-rear]')];
    const arrow=query('[data-position]');
    let mode='loaded',animation=0;
    const shift=(node,x,y,theta=0)=>node.setAttribute('transform','translate('+x+' '+y+') rotate('+theta+')');
    const x=mm=>640+mm/10,y=mm=>360-mm/10;
    function paint(frame,score){
        parts.forEach((part,i)=>shift(part,x(frame[i*3]),y(frame[i*3+1]),-frame[i*3+2]/10));
        shift(arrow,x(frame[0]),y(frame[1])-48);
        zone.setAttribute('fill',score?'#63f3c0':'#ffca63');
    }
    function reset(){
        if(animation)cancelAnimationFrame(animation);
        animation=0;
        play.textContent='Play approach';
    }
    function render(animate=false){
        reset();
        const t=+slider.value,index=(t-1200)/data.stepMs;
        const trial=data[mode],row=trial.stops[index],step=t/data.stepMs;
        const [ms,mm,,park,,,,score,,error]=row;
        const start=trial.forward[step],stop=trial.braking[index];
        const needle=x(start[0]);
        const distance=(mm-data.centerMm)/10;
        query('[data-brake-time]').textContent=(ms/1000).toFixed(2)+' s';
        slider.setAttribute('aria-valuetext',(ms/1000).toFixed(2)+' seconds');
        query('[data-speed]').textContent=(start[4]/1000).toFixed(2)+' m/s';
        query('[data-offset]').textContent=(distance>0?'+':'')+distance.toFixed(1)+' cm';
        query('[data-difference]').textContent=(error<.001?'<0.001':error.toFixed(3))+' mm';
        shift(query('[data-marker]'),needle,174);
        query('[data-stop-line]').setAttribute('d','M'+needle+' 199 V'+(y(start[2])-50));
        for(const b of each('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
        for(const b of each('[data-brake]'))b.setAttribute('aria-pressed',String(+b.dataset.brake===t));
        const verdict=score?'Parked. Both runs scored '+(park/1000).toFixed(2)+' s after braking.':
            (distance<0?'Short of the stop. Try braking later.':'Past the stop. Try braking earlier.');
        summary.textContent=verdict;
        if(!animate){paint(stop.at(-1),score);return}
        play.textContent='Stop replay';
        const startTime=performance.now();
        summary.textContent='Driving to stop 01…';
        let braking=false;
        function frame(now){
            const at=Math.max(0,Math.floor((now-startTime)/data.stepMs));
            if(at>step+stop.length){
                animation=0;
                render();return;
            }
            if(at>=step&&!braking){
                braking=true;
                summary.textContent='Braking at '+(t/1000).toFixed(2)+' s…';
            }
            paint(at<=step?trial.drive[at]:stop[at-step-1],score&&at>=step+park/data.stepMs);
            animation=requestAnimationFrame(frame);
        }
        animation=requestAnimationFrame(frame);
    }
    for(const b of each('[data-mode]'))b.addEventListener('click',()=>{mode=b.dataset.mode;render()});
    for(const b of each('[data-brake]'))b.addEventListener('click',()=>{slider.value=b.dataset.brake;render()});
    slider.disabled=play.disabled=false;
    slider.addEventListener('input',()=>render());
    play.addEventListener('click',()=>render(!animation));
    render();
}
for(const lab of document.querySelectorAll('[data-rally]'))mount(lab).catch(()=>{
    lab.querySelector('[data-summary]').textContent='Replay unavailable. The recorded measurements are linked below.';
});
