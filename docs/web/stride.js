import {onScreen} from './on-screen.js';
import {sideView} from './stride-view.js';
import {polyScene,polyMath,polyDecode,doc,program,rehearsal} from 'polyspecs:stride';

const root=document.querySelector('[data-stride]');
if(root)mount(root);

// Send a hover, press and release through the exported XRI interactable.
// Use the cap's face in the tilted console as the ray destination.
function select(s,g,index){
    const c=s.world(g.keys[index].$node).p;
    const x=c.x,y=c.y+.275637356*.052-.51,z=c.z-.961261696*.052+2.84;
    const d=Math.hypot(x,y,z),slot=1;
    for(const held of [false,true,false]){
        s.spatial.update({slot,x:.5,y:.5,held,mode:1,ray:[0,.51,-2.84,x/d,y/d,z/d],
            point:[-.36,.09,-1.69],rotation:[0,0,0,1],strength:+held});
        s.tick(1/60);
    }
    s.spatial.update({slot,cancel:true});
}

function mount(root){
    const get=k=>root.querySelector(k),buttons=Array.from(root.querySelectorAll('[data-runner]'));
    const watch=get('[data-watch]'),pause=get('[data-pause]'),step=get('[data-step]'),bones=get('[data-bones]');
    const log=get('[data-log]'),text=(e,t)=>{if(e.textContent!==t)e.textContent=t};
    const stepSize=1/60,bytes=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
    let s,g,render,before=null,paused=false,visible=false,frame=0,stamp=0,bank=0,held=0,overlay=false;
    const racing=()=>!!(before||(!g.complete&&(g.mintMoving||g.amberMoving)));
    function draw(){
        render(overlay);
        text(get('[data-prompt]'),g.instructions.$node.label.text);
        text(get('[data-clock]'),g.clock.$node.label.text);
        const distance=a=>(a.$node.p.x+.866).toFixed(3)+' m';
        text(get('[data-mint]'),distance(g.mint));
        text(get('[data-amber]'),distance(g.amber));
        get('.stride-dial i').style.left=((g.indicator.$node.p.x+.344)/.688*100).toFixed(2)+'%';
        const band=.2/(2*g.lead)*100;
        get('.stride-dial b').style.left=(50-band)+'%';
        get('.stride-dial b').style.width=2*band+'%';
        root.dataset.zone=!!g.window.$node.active;
        root.dataset.running=racing();
        root.dataset.paused=paused;
        root.dataset.replay=!!before;
        root.dataset.won=!!g.won;
        root.dataset.time=g.elapsed.toFixed(3);
        for(const [lane,b] of buttons.entries()){
            b.disabled=lane<2&&!!(before||paused||(lane===0?g.mintMoving:g.amberMoving));
        }
        pause.disabled=!racing();step.disabled=!paused;
        text(pause,paused?'Resume':'Pause');
        text(watch,before?'Stop test run':'Watch test run');
        bones.setAttribute('aria-pressed',String(overlay));
    }
    function fresh(){
        s=polyScene(structuredClone(doc),program,{bytes});
        s.tick(stepSize);s.tick(stepSize);
        g=s.find('Stride Sync').scripts.find(r=>r.$type.endsWith('.StrideSync'));
        render=sideView(get('canvas'),s,doc,data=>polyDecode(data,bytes),polyMath());
        before=null;paused=false;held=0;
    }
    function advance(){
        if(before){
            // Keep the finish visible long enough to read it before the reset.
            if(g.complete&&held++<75)return;
            before(s,x=>s.spatial.update(x));
        }
        s.tick(stepSize);
        if(g.complete&&!before){
            text(log,g.instructions.$node.label.text+' · '+g.clock.$node.label.text+'. Reset for another race.');
            paused=false;
        }
    }
    function loop(now){
        frame=0;
        if(!visible||document.hidden||paused||!racing())return;
        bank+=Math.min(.1,(now-stamp)/1000);stamp=now;
        try{
            if(bank>=stepSize){
                while(bank>=stepSize&&racing()){advance();bank-=stepSize}
                draw();
            }
        }catch(error){
            before=null;paused=true;draw();
            text(log,'The replay stopped. Reset or use the Unity project.');
            throw error;
        }
        if(racing())frame=requestAnimationFrame(loop);
    }
    function wake(){
        if(frame)cancelAnimationFrame(frame);
        stamp=performance.now();bank=0;frame=0;
        if(visible&&!document.hidden&&racing()&&!paused)frame=requestAnimationFrame(loop);
    }
    function reset(){
        if(before)fresh();else {select(s,g,2);paused=false}
        text(log,'Release Mint, then Amber. Aim for a gap of 200 ms or less.');
        draw();wake();
    }
    for(const [lane,b] of buttons.entries())b.onclick=()=>{
        if(lane===2){reset();return}
        select(s,g,lane);
        text(log,g.instructions.$node.label.text+'.');
        draw();wake();
    };
    watch.onclick=()=>{
        if(before){reset();return}
        fresh();
        before=rehearsal(message=>{
            if(!message.endsWith('finish and reset PASS'))return;
            text(log,'Passed. Canceled pinch, ray launch, direct poke, photo finish and reset.');
            before=null;paused=false;
        });
        text(log,'Replaying the simulator hand inputs. Pause to inspect either walker.');
        draw();wake();
    };
    pause.onclick=()=>{paused=!paused;draw();wake()};
    step.onclick=()=>{if(paused){if(g.complete)held=75;advance();draw()}};
    bones.onclick=()=>{overlay=!overlay;draw()};
    fresh();draw();
    onScreen(root,show=>{visible=show;wake()});
    document.addEventListener('visibilitychange',wake);
}
