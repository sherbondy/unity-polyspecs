import {polyScene,doc,program} from 'polyspecs:picker';

const box=document.querySelector('[data-picker]');
if(box){
    const field=name=>box.querySelector('[data-picker-'+name+']');
    const saved=new Map();
    const store={getString:k=>saved.get(k),putString:(k,v)=>saved.set(k,v),has:k=>saved.has(k),
        getAllKeys:()=>Array.from(saved.keys()),remove:k=>saved.delete(k)};
    const s=polyScene(doc,program,{store});
    const driver=s.find('Buttons').scripts[0],p=driver.picker;
    const tick=(frames=1)=>{for(let i=0;i<frames;i++)s.tick(1/60)};
    const labels={space:'Space',q:'Q',left:'Left pinch',right:'Right pinch'};
    const pads=Array.from(box.querySelectorAll('[data-inject]'));
    const controls=Array.from(box.querySelectorAll('[data-picker-command]'));
    const prefersReduced=matchMedia('(prefers-reduced-motion: reduce)');
    let storedLabel=null,clock=0,last=0;
    s.actions.setKeys([]);
    tick();
    const paint=message=>{
        field('control').textContent=p.caption;
        field('path').textContent=p.action.bindings[0].path;
        field('state').textContent=p.waiting?'Listening':'Ready';
        box.dataset.waiting=p.waiting?'true':'false';
        box.querySelector('[data-launches]').textContent=String(p.launches);
        for(const b of pads)b.dataset.bound=String(p.caption===labels[b.dataset.inject]);
        controls[0].textContent=p.waiting?'Cancel':'Change control';
        for(const b of controls.slice(1))b.disabled=!!p.waiting||b.dataset.pickerCommand==='4'&&storedLabel===null;
        if(message)field('note').textContent=message;
    };
    // While waiting, keep the exported timeout advancing even on a quiet page.
    // Pointer and key edges are fed as discrete frames through the same bridge.
    function idle(now){
        clock=0;
        if(!p.waiting)return;
        if(now-last>=16){s.tick(Math.min(.1,(now-last)/1000));last=now}
        if(p.waiting)clock=requestAnimationFrame(idle);
        else paint('Timed out. '+p.caption+' is still bound.');
    }
    function act(command){
        cancelAnimationFrame(clock);
        driver.command=command;tick();
        if(command===3)storedLabel=p.caption;
        if(p.waiting){last=performance.now();clock=requestAnimationFrame(idle)}
        paint(({1:'Choose a key or pinch within ten seconds.',2:'Canceled. '+p.caption+' is still bound.',
            3:'Saved '+storedLabel+' for this page session.',4:'Reloaded '+p.caption+'.',
            5:'Restored Space.'+(storedLabel?' Reload brings back '+storedLabel+'.':'')})[command]);
    }
    function sample(id,held){
        if(id==='space'||id==='q')s.actions.setKeys(held?[id]:[]);
        else s.spatial.update({slot:id==='left'?1:2,x:.5,y:.5,held,mode:1,strength:+held,point:[0,0,1]});
    }
    function press(id){
        const count=p.launches,waiting=p.waiting;
        sample(id,true);tick(6);sample(id,false);tick();
        if(waiting){
            paint('Bound '+p.caption+'. Press it again to launch.');
        }else if(p.launches===count)paint(labels[id]+' is unbound. Try '+p.caption+'.');
        else{
            paint('Launched with '+p.caption+'. Total '+p.launches+'.');
            if(!prefersReduced.matches)box.querySelector('.flight-ship').animate([
                {transform:'translateY(0)',opacity:1},{transform:'translateY(-58px)',opacity:0,offset:.44},
                {transform:'translateY(42px)',opacity:0,offset:.45},{transform:'translateY(0)',opacity:1}
            ],{duration:470,easing:'ease-in-out'});
        }
    }
    for(const button of pads)button.addEventListener('click',()=>press(button.dataset.inject));
    for(const button of controls)button.addEventListener('click',()=>act(p.waiting?2:Number(button.dataset.pickerCommand)));
    box.addEventListener('keydown',e=>{
        if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
        if(e.key==='Escape'&&p.waiting){e.preventDefault();act(2)}
        else if(e.key.toLowerCase()==='q'){e.preventDefault();press('q')}
    });
    paint('Use Space to launch, or change the binding.');
}
