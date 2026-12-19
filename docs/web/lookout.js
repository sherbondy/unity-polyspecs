for(const panel of document.querySelectorAll('[data-lookout]')){
    const samples=JSON.parse(panel.dataset.lookout);
    const get=selector=>panel.querySelector(selector);
    const all=selector=>Array.from(panel.querySelectorAll(selector));
    const depths=[-2,1,2,4,8];
    const steps=[
        [0,0,[],'The camera looks along +Z. With no distance limits, the camera rectangle determines visibility.'],
        [0,0,[.5,1.5,3.5],'The outer limit hides the 8 m marker. The 4 m marker still touches the last band.'],
        [10,0,[.5,1.5,3.5],'Pan the camera 10 m to the right. The distance origin stays put, so the band numbers stay the same.'],
        [10,-1,[.5,1.5,3.5],'Move the distance origin back 1 m. The 4 m marker changes bands even though it stays out of view.'],
        [0,-1,[1,2,Infinity],'Return the camera and extend the final band to infinity. Only the marker behind the camera stays hidden.']
    ];
    let step=1,marker=4;
    function draw(){
        const [x,z,limits,explanation]=steps[step];
        const depth=depths[marker];
        const distance=Math.max(0,Math.abs(depth-z)-.5);
        for(const b of all('[data-view-step]'))b.setAttribute('aria-pressed',String(Number(b.dataset.viewStep)===step));
        for(const b of all('[data-depth]'))b.setAttribute('aria-pressed',String(Number(b.dataset.depth)===marker));
        get('[data-tag]').setAttribute('transform','translate(0 '+(202-depth*18)+')');
        get('[data-tag-label]').textContent=(depth<0?'−2':depth)+' m · band '+(samples[1][step][marker]&127);
        get('[data-viewer]').setAttribute('transform','translate('+x*18+' 0)');
        get('[data-origin]').setAttribute('transform','translate(119 '+(202-z*18)+')');
        for(const [i,ring] of all('[data-limit]').entries())ring.setAttribute('r',Number.isFinite(limits[i])?limits[i]*18:0);
        for(const [i,dot] of all('[data-sphere]').entries()){
            dot.classList.toggle('lc-selected',i===marker);
            dot.classList.toggle('lc-visible',!!(samples[1][step][i]&128));
        }
        get('[data-camera-x]').textContent=x+' m';
        get('[data-origin-z]').textContent=(z<0?'−1':'0')+' m';
        get('[data-limits]').textContent=limits.length?limits.map(k=>Number.isFinite(k)?k:'∞').join(' · '):'None';
        get('[data-description]').textContent=explanation;
        for(const [i,cell] of all('[data-reading]').entries()){
            const n=samples[i][step][marker];
            cell.textContent=(n&128?'Visible':'Hidden')+' · band '+(n&127);
            cell.classList.toggle('lc-shown',!!(n&128));
        }
        const cause=x?'The marker is outside the shifted view.':depth<0?'The marker is behind the camera.':
            limits.length&&distance>limits.at(-1)?'The nearest edge is beyond the last limit.':
            limits.includes(distance)?'The near edge is exactly on the band boundary.':'The marker is in view.';
        get('[data-detail]').textContent=distance+' m from the origin to the sphere. '+cause;
    }
    for(const b of all('[data-view-step]'))b.addEventListener('click',()=>{step=Number(b.dataset.viewStep);draw()});
    for(const b of all('[data-depth]'))b.addEventListener('click',()=>{marker=Number(b.dataset.depth);draw()});
    for(const dot of all('[data-sphere]'))dot.addEventListener('click',()=>{marker=Number(dot.dataset.sphere);draw()});
    draw();
    panel.hidden=false;
}
