for(const panel of document.querySelectorAll('[data-control-demo]')){
    const get=name=>panel.querySelector('[data-'+name+']');
    const samples=JSON.parse(get('samples').textContent);
    const prev=get('prev'),next=get('next'),select=get('step-select');
    const jumps=panel.querySelectorAll('[data-jump]');
    const fields=[
        ['Menu',r=>r.menu?'Open':'Closed'],['Prompt',r=>r.prompt||'—'],['Focus',r=>r.focus||'—'],
        ['Sensitivity',r=>r.sliderValue?r.sliderValue/1000:'—'],['Fire path',r=>r.firePath],['Move keys',r=>r.moveKeys],
        ['Move (x, y)',r=>'('+r.x/1000+', '+r.y/1000+')'],['Firing',r=>r.firing?'Yes':'No'],
        ['Shot seen',r=>r.shot?'Yes':'No'],['Reset events',r=>r.resetNotifications],['UI updates',r=>r.resetRefreshes]
    ];
    const names=['Up','Left','Down','Right'];
    const focus={'Sensitivity/Slider':'Sensitivity','MoveRebind/TriggerRebindButton':'Move','InteractRebind/TriggerRebindButton':'Fire'};
    const match=({unity,lens})=>Object.keys(unity).every(k=>unity[k]===lens[k])&&Object.keys(unity).length===Object.keys(lens).length;
    const matches=samples.filter(match).length;
    get('match').textContent=matches+' / '+samples.length+' matches';
    function update(at){
        if(!Number.isInteger(at)||at<0||at>=samples.length)return;
        const sample=samples[at],{unity:r,lens,label,note}=sample;
        select.selectedIndex=at;prev.disabled=at===0;next.disabled=at+1===samples.length;
        for(const b of jumps)b.setAttribute('aria-pressed',String(+b.dataset.jump===at));
        const current=r.moveDisplay.split('/');
        const active=[r.y>0,r.x<0,r.y<0,r.x>0];
        panel.querySelectorAll('[data-key]').forEach((cap,i)=>{
            cap.textContent=current[i];
            cap.setAttribute('aria-label',names[i]+' '+current[i]);
            cap.classList.toggle('is-held',active[i]);
            cap.classList.toggle('is-next',r.overlay&&r.prompt.toLowerCase().includes("'"+names[i].toLowerCase()+"'"));
        });
        get('fire').textContent=r.fireDisplay;
        get('fire').classList.toggle('is-held',r.firing);
        get('fire').classList.toggle('is-next',r.overlay&&r.prompt.includes('Button'));
        get('owner').textContent=r.uiEnabled?'UI map':'Gameplay';
        let value=r.shot?'Shot fired':r.y>0?'Up':r.x>0?'Right':'At rest';
        let detail='Move  ('+r.x/1000+', '+r.y/1000+')';
        if(r.menu){
            value=r.overlay?'Listening':r.resetNotifications?'Defaults':focus[r.focus]||'Settings';
            detail=r.prompt||(r.resetNotifications?r.resetNotifications+' events · '+r.resetRefreshes+' updates':
                   r.sliderValue?'Sensitivity  '+(r.sliderValue/1000).toFixed(1):'Gameplay paused');
        }
        get('response').textContent=value;
        get('detail').textContent=detail;
        get('step').textContent=(at+1)+' / '+samples.length+' · '+label;
        get('note').textContent=match(sample)?note:'The captures disagree at this step. Inspect the values.';
        get('values').replaceChildren(...fields.map(([title,pick])=>{
            const row=document.createElement('div');
            row.setAttribute('role','row');
            for(const [i,text] of [title,pick(r),pick(lens)].entries()){
                const item=document.createElement('span');
                item.setAttribute('role',i?'cell':'rowheader');item.textContent=text;
                row.append(item);
            }
            return row;
        }));
    }
    prev.addEventListener('click',()=>update(select.selectedIndex-1));
    next.addEventListener('click',()=>update(select.selectedIndex+1));
    select.addEventListener('change',()=>update(select.selectedIndex));
    for(const b of jumps)b.addEventListener('click',()=>update(+b.dataset.jump));
    update(select.selectedIndex);
}
