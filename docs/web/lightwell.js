// This view sends synthetic XRI input and reads the result back from the
// exported game. It has no puzzle layouts, hint algorithm or win condition.
import {onScreen} from './on-screen.js';
import {doc,program,polyScene} from 'polyspecs:well';

const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const write=(el,text)=>{if(el.textContent!==text)el.textContent=text};
const fixed=label=>label.$node.label.text;

// Match the four shared meshes, in the order assigned by the scene builder.
const paths=['M50 50V-4','M50 -4V50H104','M50 -4V104','M50 -4V104M50 50H104'];
const sun='<g stroke="var(--sun)" stroke-width="6" stroke-linecap="round">'+
    Array.from({length:8},(_,i)=>'<path d="M50 12v6" transform="rotate('+45*i+' 50 50)"/>').join('')+
    '</g><circle cx="50" cy="50" r="22" fill="var(--sun)"/>';
const star='<path d="M50 12V88M12 50H88" stroke="var(--stars)" stroke-width="6" stroke-linecap="round"/>'+
    '<path d="M50 21L79 50 50 79 21 50Z" stroke="var(--stars)" stroke-width="4" stroke-linejoin="round" fill="#1e1c36"/>'+
    '<path class="well-core" d="M50 34L66 50 50 66 34 50Z" fill="currentColor"/>';
function cellHTML(icon){
    return '<svg viewBox="0 0 100 100" fill="none" aria-hidden="true">'+
        '<g data-wire><path stroke="currentColor" stroke-width="15"/><circle cx="50" cy="50" r="11" fill="currentColor"/></g>'+
        icon+'<path data-empty d="M50 44L56 50 50 56 44 50Z" fill="#686387"/></svg>';
}

function submit(s,target,poke,age){
    const p=s.world(target.$node).p;
    if(!poke){
        s.spatial.update({slot:1,x:.5,y:.5,held:age===1,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
        return;
    }
    const point=[p.x,p.y,p.z-[.085,.034,.008,-.004,.045,.13][age]],joints=[];
    for(let i=0;i<26;i++){
        const depth=i>=2&&(i-2)%5<4?.02*((i-2)%5-3):-.11;
        joints.push(p.x,p.y,point[2]+depth,0,0,0,1);
    }
    s.spatial.update({slot:1,x:.5,y:.5,mode:1,held:false,point,rotation:[0,0,0,1],strength:0,
        joints,mask:67108863,estimated:2,ray:[0,0,-2,0,1,0]});
}

function mount(root){
    const one=q=>root.querySelector(q);
    const s=polyScene(doc,program,{bytes}),game=s.find('Lightwell').scripts.find(c=>c.$type.endsWith('.Lightwell'));
    const board=one('.well-board'),modes=Array.from(root.querySelectorAll('[data-mode]'));
    const status=one('[data-status]'),hint=one('[data-action="hint"]'),stars=one('[data-stars]');
    const cells=[],controls=[],pending=[];
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let visible=false,frame=0,last=0,elapsed=0,rest=0,active,mode='ray',previous=-1;
    function bind(el,target){
        const focus=target.$node.scripts.find(c=>c.$type.endsWith('.SpecsFocus'));
        controls.push({el,focus});
        el.addEventListener('click',()=>{
            if(pending.length>=12)return;
            if(target===game.reset)pending.length=0;
            pending.push({target,poke:mode==='poke',age:0});
            wake();
        });
    }
    for(let y=4;y>=0;y--)for(let x=0;x<5;x++){
        const i=y*5+x,el=document.createElement('button'),tile=game.tiles[i];
        el.type='button';
        el.className='well-cell';el.dataset.cell=i;el.disabled=true;
        el.toggleAttribute('data-fixed',!tile);
        el.innerHTML=cellHTML(tile?'':i===10?sun:star);
        const wire=el.querySelector('[data-wire]');
        const cell={i,el,tile,wire,path:wire.querySelector('path'),empty:el.querySelector('[data-empty]'),x,y};
        if(tile)bind(el,tile);
        cells[i]=cell;
        board.appendChild(el);
    }
    for(const button of root.querySelectorAll('[data-action]')){
        bind(button,game[button.dataset.action]);
        button.disabled=false;
    }
    for(const b of modes)b.addEventListener('click',()=>{
        mode=b.dataset.mode;
        for(const x of modes)x.setAttribute('aria-pressed',String(x===b));
    });
    board.addEventListener('keydown',e=>{
        const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
        const current=cells[Number(e.target.dataset.cell)];
        if(!current||!d||e.altKey||e.ctrlKey||e.metaKey)return;
        e.preventDefault();
        const {x,y}=current;
        for(let step=1;step<5;step++){
            const nx=(x+step*d[0]+5)%5,ny=(y+step*d[1]+5)%5;
            const b=cells[ny*5+nx].el;
            if(!b.disabled){b.focus();return}
        }
    });
    function draw(){
        const won=game.lamps===3,wasOnBoard=board.contains(document.activeElement);
        let powered=0;
        for(const {i,el,tile,wire,empty,path,x,y} of cells){
            const node=game.wires[i].$node,shown=s.active(node);
            el.disabled=!tile||!shown||won;
            const live=shown&&node.parts[0]?.material===game.warm;
            el.toggleAttribute('data-live',live);
            el.toggleAttribute('data-blank',!shown);
            el.toggleAttribute('data-mark',game.marked===i);
            wire.setAttribute('visibility',shown?'visible':'hidden');
            empty.setAttribute('visibility',shown?'hidden':'visible');
            if(!shown){el.setAttribute('aria-label','Empty');continue}
            if(live)powered++;
            const shape=game.shapes.indexOf(s.meshes.getMesh(node,false));
            if(shape<0)throw Error('Missing path mesh '+i);
            const angle=-Math.atan2(node.q.z,node.q.w)*360/Math.PI;
            path.setAttribute('d',paths[shape]);
            wire.setAttribute('transform','rotate('+(reduced.matches?Math.round(angle/90)*90:angle)+' 50 50)');
            const directions=['up','right','down','left'].filter((v,k)=>game.ports[i]&(1<<k)).join(' and ');
            el.setAttribute('aria-label',(tile?'Path':i===10?'Sun':'Star')+' at row '+(5-y)+', column '+(x+1)+
                ', '+directions+(live?', powered':', off')+(game.marked===i?', hinted':''));
        }
        for(const {el,focus} of controls){
            el.toggleAttribute('data-over',focus.entry>0);
            el.toggleAttribute('data-down',focus.compression>0);
        }
        write(one('[data-stage]'),fixed(game.stageLabel));
        write(stars,fixed(game.progress));
        write(status,fixed(game.prompt)+(game.marked>=0?' · Row '+(5-Math.floor(game.marked/5))+', col '+(game.marked%5+1):''));
        write(hint,fixed(game.action));
        write(one('[data-depth]'),String(game.moves));
        write(one('[data-powered]'),String(powered));
        if(won&&previous!==3&&wasOnBoard)hint.focus({preventScroll:true});
        previous=game.lamps;
        root.dataset.ready='';
        root.toggleAttribute('data-settled',!active&&!pending.length&&!game.animating&&rest<=0);
    }
    function tick(){
        if(!active)active=pending.shift();
        if(active){
            const {target,poke,age}=active;
            if(age===(poke?6:3)||!s.active(target.$node)){
                s.spatial.update({slot:1,cancel:true});active=null;
            }else{
                submit(s,target,poke,age);active.age++;
            }
            rest=.4;
        }
        s.tick(1/60);
        rest-=1/60;
    }
    function render(now){
        frame=0;
        elapsed+=last?Math.min(.1,(now-last)/1000):1/60;
        last=now;
        while(elapsed>=1/60){tick();elapsed-=1/60}
        draw();
        if(active||pending.length||game.animating||rest>0)wake();
        else last=elapsed=0;
    }
    function wake(){if(visible&&!document.hidden&&!frame)frame=requestAnimationFrame(render)}
    function suspend(){cancelAnimationFrame(frame);frame=last=elapsed=0}
    onScreen(root,show=>{visible=show;if(show)wake();else suspend()});
    document.addEventListener('visibilitychange',()=>document.hidden?suspend():wake());
    window.addEventListener('pagehide',suspend);
    window.addEventListener('pageshow',wake);
}
const root=document.querySelector('[data-lightwell]');
if(root)mount(root);
