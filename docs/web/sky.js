import {polyScene,polyScreenMapping,doc,program,rehearsal} from 'polyspecs:sky';
import {panelInput} from './sky-input.js';

const panel=document.querySelector('[data-sky]');
if(panel)mount(panel);

function mount(panel){
    const el=q=>panel.querySelector(q);
    const canvas=el('canvas'),ctx=canvas.getContext('2d',{alpha:false});
    const button=el('[data-sky-demo]'),reset=el('.sky-reset'),status=el('.sky-live');
    const restart=el('[data-sky-restart]'),hint=el('[data-sky-hint]');
    const mode=el('[data-sky-kind]'),dials=[el('.west'),el('.east')];
    const readings=[el('[data-west]'),el('[data-east]')],score=el('[data-score]');
    const active=new Map(),cache=new WeakMap();
    let s,g,controls,game,input,run,frame=0,until=0,previous=0,lastScore=-1,pause=0;
    const set=(node,text)=>{if(node.textContent!==text)node.textContent=text};
    const rgba=(r,g,b,a)=>'rgba('+Math.round(r*255)+','+Math.round(g*255)+','+Math.round(b*255)+','+a+')';
    const color=c=>rgba(c.r,c.g,c.b,c.a);
    // Sky Dial emits flat untextured triangles. Accumulate adjacent faces of
    // the same color in a single path so their shared edges stay seamless.
    function paths(picture){
        if(cache.has(picture))return cache.get(picture);
        const {indices,vertices:v,stride}=picture,batches=[];
        let last,path;
        for(let i=0;i<indices.length;i+=3){
            const a=indices[i]*stride,b=indices[i+1]*stride,c=indices[i+2]*stride;
            const paint=rgba(v[a+8],v[a+9],v[a+10],v[a+11]);
            if(last!==paint){
                last=paint;path=new Path2D();batches.push({path,paint});
            }
            path.moveTo(v[a],-v[a+1]);path.lineTo(v[b],-v[b+1]);path.lineTo(v[c],-v[c+1]);path.closePath();
        }
        cache.set(picture,batches);
        return batches;
    }
    function draw(){
        const scale=300/doc.ortho;
        ctx.setTransform(2,0,0,2,0,0);
        ctx.textAlign='center';ctx.textBaseline='middle';
        for(const n of controls){
            if(!n.active||!n.ui.draw)continue;
            const {p}=s.world(n),part=n.parts[0],label=n.label;
            ctx.save();ctx.translate(480+p.x*scale,300-p.y*scale);
            if(part.picture){
                for(const {paint,path} of paths(part.picture)){ctx.fillStyle=paint;ctx.fill(path)}
            }else if(part.displayColor?.a){
                ctx.fillStyle=color(part.displayColor);
                ctx.fillRect(n.rect[0],-n.rect[1]-n.rect[3],n.rect[2],n.rect[3]);
            }
            if(label?.text){
                ctx.fillStyle=color(label.displayColor);
                ctx.font='600 '+label.size+'px Geist, sans-serif';
                ctx.fillText(label.text,0,1,n.rect[2]);
            }
            ctx.restore();
        }
        game.forEach((d,i)=>{
            const a=Math.round(d.angle)%360,t=Math.round(d.goal);
            set(readings[i],a+'° / '+t+'°');
            dials[i].setAttribute('aria-valuenow',a);
            dials[i].setAttribute('aria-valuetext',a+' degrees, target '+t+' degrees, '+d.label.text);
            dials[i].setAttribute('aria-disabled',String(!!run||!!d.locked));
        });
        set(score,g.flight.links+' / 3');
        set(hint,g.message.text);
        if(lastScore!==g.flight.links){
            lastScore=g.flight.links;panel.dataset.links=lastScore;
            set(status,lastScore===3?'All three links complete. Reset to play again.':lastScore+' links complete. West target '+game[0].goal+' degrees, east target '+game[1].goal+' degrees.');
        }
    }
    function start(demo){
        cancelAnimationFrame(frame);frame=0;active.clear();
        s=polyScene(structuredClone(doc),program,{});
        g=s.find('Sky Dial').scripts[0];
        input=panelInput(s,polyScreenMapping);
        for(let i=0;i<4;i++)s.tick(1/60);
        controls=s.nodes.filter(n=>n.ui&&n.parts?.length).sort((a,b)=>a.order-b.order);
        game=[g['<Left>k__BackingField'],g['<Right>k__BackingField']];
        lastScore=-1;pause=0;
        run=demo?rehearsal(message=>{
            if(!message.endsWith('restart PASS'))return;
            run=null;panel.dataset.running='false';
            set(mode,'Test passed');set(button,'Watch again');
            set(status,'All three links and reset passed. Your turn.');
            restart.disabled=reset.disabled=false;
        }):null;
        panel.dataset.running=String(demo);restart.disabled=reset.disabled=demo;
        set(mode,demo?'Simulator input trace':'Play here');
        set(button,demo?'Stop test run':'Watch test run');
        draw();wake();
    }
    function wake(){
        const now=performance.now();until=now+850;
        if(!frame&&!document.hidden){previous=now;frame=requestAnimationFrame(step)}
    }
    function step(now){
        frame=0;
        if(document.hidden)return;
        if(run){
            // Pause between scores. No additional input or ticks during
            // the pause. The same 60 Hz trace also runs in Lens Studio.
            if(now>=pause&&now-previous>=30){
                previous=now;run(s,input.submit);s.tick(1/60);
                if(lastScore!==g.flight.links)pause=now+(g.flight.links===3?1500:580);
                draw();
            }
        }else if(now-previous>=14){
            s.tick(Math.min(.067,(now-previous)/1000));previous=now;draw();
        }
        if(run||now<until||(!game[0].locked&&g.elapsed>0))frame=requestAnimationFrame(step);
    }
    function commit(){s.tick(1/120);draw();wake()}
    function send(e,down){
        const slot=active.get(e.pointerId);
        if(!slot)return;
        const r=canvas.getBoundingClientRect();
        input.point(slot,960*(e.clientX-r.left)/r.width,600*(e.clientY-r.top)/r.height,down);
    }
    function release(e,cancel){
        const slot=active.get(e.pointerId);
        if(!slot)return;
        if(!cancel){send(e,false);commit()}
        input.cancel(slot);active.delete(e.pointerId);commit();
    }
    canvas.addEventListener('pointerdown',e=>{
        if(run||e.button!==0||active.size>=2)return;
        const used=[...active.values()];
        active.set(e.pointerId,used.includes(1)?2:1);
        canvas.setPointerCapture(e.pointerId);
        send(e,true);commit();
    });
    canvas.addEventListener('pointermove',e=>{
        if(!active.has(e.pointerId))return;
        send(e,true);commit();
    });
    canvas.addEventListener('pointerup',e=>release(e,false));
    for(const type of ['lostpointercapture','pointercancel'])canvas.addEventListener(type,e=>release(e,true));
    button.addEventListener('click',()=>start(!run));
    function tap(x,y){
        if(run||active.size)return;
        input.point(1,x,y,true);commit();
        input.point(1,x,y,false);commit();
        input.cancel(1);commit();
    }
    for(const control of [reset,restart])control.addEventListener('click',()=>tap(844,44));
    dials.forEach((node,i)=>node.addEventListener('keydown',e=>{
        const direction={ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1,PageUp:6,PageDown:-6}[e.key];
        if(!direction&&e.key!=='Home'&&e.key!=='End')return;
        e.preventDefault();
        if(run||active.size||game[i].locked)return;
        const a=(e.key==='Home'?0:e.key==='End'?359:game[i].angle+direction*(e.shiftKey?15:5))*Math.PI/180;
        tap((i?716:244)+Math.cos(a)*123,282+Math.sin(a)*123);
    }));
    function blur(){
        for(const pointerId of active.keys())release({pointerId},true);
    }
    window.addEventListener('blur',blur);
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden){blur();cancelAnimationFrame(frame);frame=0}
        else wake();
    });
    start(false);
    document.fonts.ready.then(draw);
}
