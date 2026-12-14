import {polyScene,polyDecode,doc,program,rehearsal} from 'polyspecs:rail';

const player=document.querySelector('[data-rail]');
if(player)mount(player);

// Each part of this particular sample is a flat XY mesh. Project the actual
// exported vertices with the current Unity transforms. These paths are cached
// for a frame-independent 2D view, including browsers without WebGL.
function renderer(canvas,s){
    const ctx=canvas.getContext('2d');
    const groups=[],decode=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
    for(const n of s.nodes){
        if(!n.parts||n.ui)continue;
        let root=n;
        while(s.map[root.parent])root=s.map[root.parent];
        if(root.name!=='Pocket Rail')continue;
        for(const part of n.parts){
            if(!doc.meshes[part.mesh])continue;
            const {vertices:v,indices}=polyDecode(doc.meshes[part.mesh],decode);
            const paths=new Map();
            for(let j=0;j<indices.length;j+=3){
                const i=indices[j]*8,depth=Math.round(-v[i+2]*1e5)/1e5;
                if(!paths.has(depth))paths.set(depth,new Path2D());
                const path=paths.get(depth),b=indices[j+1]*8,c=indices[j+2]*8;
                path.moveTo(v[i],v[i+1]);path.lineTo(v[b],v[b+1]);path.lineTo(v[c],v[c+1]);path.closePath();
            }
            const css='rgb('+['r','g','b'].map(k=>Math.round(part.color[k]*255)).join(',')+')';
            for(const [depth,path] of paths)groups.push({n,path,css,depth:s.world(n).p.z+depth});
        }
    }
    groups.sort((a,b)=>b.depth-a.depth);
    return ()=>{
        ctx.resetTransform();
        const w=canvas.width,h=canvas.height,unit=w/1.35;
        ctx.clearRect(0,0,w,h);
        ctx.translate(w*.5,h*.5+.025*unit);
        ctx.scale(unit,-unit);
        for(const {n,path,css} of groups){
            if(!n.visible||!s.active(n))continue;
            const pose=s.world(n);
            ctx.save();
            ctx.translate(pose.p.x,pose.p.y);
            ctx.rotate(2*Math.atan2(pose.q.z,pose.q.w));
            ctx.scale(pose.s.x,pose.s.y);
            ctx.fillStyle=css;ctx.fill(path);
            ctx.restore();
        }
    };
}

function mount(root){
    const get=sel=>root.querySelector(sel);
    const keys=Array.from(root.querySelectorAll('[data-line]'));
    const live=get('[data-rail-status]'),demo=get('[data-demo]'),pause=get('[data-pause]'),step=get('[data-step]');
    let s,g,render,before,auto=false,paused=false,visible=false,finished=false;
    let stamp=0,bank=0,frame=0,tail=0,score=-1,turn=-1;
    const period=1/60;
    const text=(el,t)=>{if(el.textContent!==t)el.textContent=t};
    function announce(t){text(live,t)}
    function draw(){
        render();
        text(get('.rail-hint'),g.prompt.$node.label.text);
        text(get('[data-rail-count]'),g.score.$node.label.text);
        text(get('[data-time]'),g.progress.toFixed(3)+' s');
        text(get('[data-bright]'),g.blend.toFixed(2));
        text(get('[data-dark]'),(1-g.blend).toFixed(2));
        get('.rail-bar div').style.width=(100*g.blend)+'%';
        root.dataset.delivered=g.delivered;
        root.dataset.playing=!!g.running;
        root.dataset.paused=paused;
        root.dataset.replay=auto;
        for(const key of keys){
            const action=key.dataset.line;
            if(action==='reset')text(key,g.resetLabel.$node.label.text);
            else key.setAttribute('aria-pressed',String(!!g[action+'Light'].$node.active));
            key.disabled=auto;
        }
        pause.disabled=!g.running&&!auto;step.disabled=!paused;
        text(pause,paused?'Resume':'Pause');
        text(demo,auto?'Stop test run':'Watch test run');
        if(!auto&&!finished&&(score!==g.delivered||turn!==g.loops)){
            const n=g.delivered;
            announce(g.won?'Five parcels delivered. Press Again to reset.':n===0&&!g.running?
                'Tab to a line and press Space to switch.':n+' of 5 collected. '+(turn!==g.loops?'Try missed parcels on this loop.':''));
        }
        score=g.delivered;turn=g.loops;
    }
    function submit(key,held){
        const p=s.world(g[key].$node).p;
        s.spatial.update({slot:0,x:.5,y:.5,held,strength:+held,ray:[0,0,-2.15,p.x,p.y,2.15+p.z]});
    }
    function advance(){
        if(auto)before(s,data=>s.spatial.update(data));
        s.tick(period);
    }
    function wake(){
        if(!frame&&!paused&&visible&&!document.hidden&&(g.running||auto||tail>0)){
            stamp=0;frame=requestAnimationFrame(loop);
        }
    }
    function loop(now){
        frame=0;
        if(paused||!visible||document.hidden)return;
        bank+=stamp?Math.min(.1,(now-stamp)*.001):period;
        stamp=now;
        while(bank>=period){
            advance();bank-=period;
            if(!g.running&&!auto)tail--;else tail=48;
        }
        draw();
        if(!paused&&(g.running||auto||tail>0))frame=requestAnimationFrame(loop);
    }
    function fresh(){
        if(frame)cancelAnimationFrame(frame);
        frame=0;stamp=0;tail=0;bank=0;
        paused=false;score=-1;turn=-1;finished=false;
        s=polyScene(structuredClone(doc),program,{});
        for(let i=0;i<3;i++)s.tick(period);
        g=s.find('Pocket Rail').scripts[0];
        render=renderer(get('canvas'),s);
        draw();
    }
    for(const key of keys){
        key.addEventListener('click',()=>{
            if(auto)return;
            const line=key.dataset.line;
            finished=false;
            if(line==='reset'){paused=false;score=-1}
            // Actuate the actual Unity UI control. C# receives the click.
            for(const held of [false,true,false]){submit(line,held);s.tick(period)}
            tail=42;
            draw();wake();
        });
    }
    demo.onclick=()=>{
        auto=!auto;
        fresh();
        if(auto){
            announce('Replaying far pinch, direct poke and reset.');
            before=rehearsal(msg=>{
                if(!msg.endsWith(' PASS'))return;
                auto=false;paused=false;finished=true;
                announce('Test passed. Five deliveries and a reset.');
            });
            wake();
        }
    };
    pause.onclick=()=>{paused=!paused;draw();wake()};
    step.onclick=()=>{if(paused){advance();draw()}};
    fresh();
    new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;wake()}).observe(root);
    document.addEventListener('visibilitychange',wake);
}
