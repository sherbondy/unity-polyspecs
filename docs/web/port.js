async function portReplay(root){
    const find=k=>root.querySelector('[data-'+k+']');
    const slider=find('release'),clock=find('time'),button=find('drop'),stats=find('summary');
    const presets=[...root.querySelectorAll('[data-at]')];
    const res=await fetch('/reports/port-motion.json');
    if(!res.ok)throw Error('Missing motion data');
    const {rows,hz,comparison}=await res.json();
    const reference=find('unity-pose');
    const x=mm=>330+mm/2,y=mm=>170-mm/2;
    const move=(px,py,angle=0)=>'translate('+x(px)+' '+y(py)+') rotate('+(-angle/10)+')';
    const impact=find('impacts');
    const path=find('trajectory');
    let raf,release;
    const pose=frame=>{
        const [tx,hx,hy,cx,cy,angle]=frame;
        find('trolley').setAttribute('transform',move(tx,275));
        find('hook').setAttribute('transform',move(hx,hy));
        find('cable').setAttribute('d','M'+x(tx)+' '+y(275)+'L'+x(hx)+' '+y(hy));
        find('crate').setAttribute('transform',move(cx,cy,angle));
    };
    const stop=()=>{
        cancelAnimationFrame(raf);
        raf=undefined;
        button.textContent='Replay drop';
        reference.setAttribute('opacity','1');
        impact.setAttribute('opacity','1');
        pose(release.path[release.contacts[0][0]]);
    };
    const show=index=>{
        release=rows[index];
        slider.value=String(index);
        const {t,aligned,path:frames,contacts,estimate,result}=release;
        for(const p of presets)p.setAttribute('aria-pressed',String(Number(p.dataset.at)===t));
        clock.value=(t/1000).toFixed(2)+' s';
        slider.setAttribute('aria-valuetext',(t/1000).toFixed(2)+' seconds');
        const start=frames[0],step=contacts[0][0],end=frames[step];
        const offset=Math.abs(end[3]+323);
        reference.setAttribute('transform',move(...release.unity));
        find('ghost').setAttribute('transform',move(start[3],start[4],start[5]));
        path.setAttribute('d',frames.slice(0,step+1).map((p,i)=>(i?'L':'M')+x(p[3])+' '+y(p[4])).join(' '));
        find('hint').setAttribute('fill',aligned?'#63e6c0':'#ffbd72');
        find('hint').setAttribute('transform','translate('+x(estimate)+' 0)');
        impact.replaceChildren();
        const touched=new Set();
        for(const [at,dock,px,py] of contacts){
            if(at!==step)break;
            touched.add('0'+dock);
            const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
            dot.setAttribute('cx',x(px));dot.setAttribute('cy',y(py));dot.setAttribute('r','5.3');
            impact.append(dot);
        }
        const outcome=result+' · '+(aligned?'Mint guide':'Amber guide')+' · '+(touched.size===1?'Dock ':'Docks ')+[...touched].sort().join(' + ');
        const precise=value=>value===0?'0':value<.001?'<0.001':value.toFixed(3);
        find('offset').textContent=(offset/10).toFixed(1)+' cm';
        find('gap').textContent=precise(release.errorMm)+' mm';
        find('angle-gap').textContent=precise(release.angleErrorDegrees)+'°';
        stats.textContent=outcome;
        find('harbor').setAttribute('aria-label',outcome+' at '+clock.value);
        stop();
    };
    const replay=()=>{
        if(raf!==undefined){stop();return}
        const frames=release.path,last=release.contacts[0][0];
        const start=performance.now();
        button.textContent='Skip to landing';
        reference.setAttribute('opacity','0');
        impact.setAttribute('opacity','0');
        const tick=t=>{
            // Six times slower than the recorded simulation. Interpolate
            // only the picture. All measurements refer to the solver step.
            const f=Math.max(0,(t-start)*hz/6000);
            if(f>=last){stop();return}
            const i=Math.floor(f),next=frames[i+1];
            pose(frames[i].map((v,k)=>v+(next[k]-v)*(f-i)));
            raf=requestAnimationFrame(tick);
        };
        tick(start);
    };
    show(rows.findIndex(r=>r.t===2360));
    slider.max=String(rows.length-1);
    slider.disabled=button.disabled=false;
    for(const btn of presets)btn.addEventListener('click',()=>show(rows.findIndex(r=>r.t===Number(btn.dataset.at))));
    find('largest-gap').addEventListener('click',()=>show(rows.findIndex(r=>r.t===comparison.largestAtMs)));
    slider.addEventListener('input',()=>show(+slider.value));
    // Animation only follows an explicit press, including when reduced
    // motion is set. All presets and keyboard scrubbing stay static.
    button.addEventListener('click',replay);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
}
for(const root of document.querySelectorAll('[data-port-replay]'))portReplay(root).catch(()=>{
    root.querySelector('[data-summary]').textContent='Could not load the trace. Open the recorded releases below.';
});
