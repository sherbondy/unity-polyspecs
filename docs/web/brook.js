// Run the sample's reviewed methods and baked tiles locally. Only the input
// adapters, HTML buttons and canvas presentation are specific to this page.
import {polyScene,polyMath,polyDecode,doc,program,rehearsal} from 'polyspecs:brook';

const {v,add,mul,rotate}=polyMath();
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const world=(pose,p)=>add(pose.p,rotate(pose.q,mul(p,pose.s)));
const designWidth=19,designHeight=10.5,eye=-doc.origin[2];
const project=p=>{
    const depth=eye/(eye+p.z);
    return [.5+p.x*depth/designWidth,.5+(1.1-p.y*depth)/designHeight,depth];
};

// The pond has flat colours. Cache a depth buffer for the islands and
// rasterize only moving parts on top. This also works without WebGL.
function view(canvas,s,g){
    const {width:w,height:h}=canvas;
    const ctx=canvas.getContext('2d');
    const image=ctx.createImageData(w,h);
    const color=new Uint32Array(image.data.buffer),depth=new Float32Array(w*h);
    const pixel=c=>Math.round(c*255);
    const ink=c=>pixel(c.r)|(pixel(c.g)<<8)|(pixel(c.b)<<16)|(255<<24);
    function face(pts,i,j,k,paint){
        const ax=pts[i],ay=pts[i+1],az=pts[i+2];
        const bx=pts[j],by=pts[j+1],bz=pts[j+2],cx=pts[k],cy=pts[k+1],cz=pts[k+2];
        const u=by-cy,t=cx-bx,r=cy-ay,l=ax-cx;
        const area=u*(ax-cx)+t*(ay-cy);
        if(Math.abs(area)<.00001)return;
        const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),right=Math.min(w-1,Math.max(ax,bx,cx));
        const top=Math.max(0,Math.ceil(Math.min(ay,by,cy))),bottom=Math.min(h-1,Math.max(ay,by,cy));
        const dx=u/area,dy=r/area;
        for(let y=top;y<=bottom;y++){
            let a=(u*(left-cx)+t*(y-cy))/area,b=(r*(left-cx)+l*(y-cy))/area;
            for(let x=left,o=w*y+left;x<=right;x++,o++,a+=dx,b+=dy){
                if(a<-.00001||b<-.00001||a+b>1.00001)continue;
                const z=cz+a*(az-cz)+b*(bz-cz);
                if(z>depth[o]){depth[o]=z;color[o]=paint}
            }
        }
    }
    const layers=[];
    for(const n of s.nodes){
        if(!n.parts||n.ui)continue;
        let root=n;
        while(root&&root!==g.board.$node)root=s.map[root.parent];
        if(!root)continue;
        for(const part of n.parts){
            const {vertices,indices}=polyDecode(doc.meshes[part.mesh],decode);
            const points=[];
            for(let i=0;i<vertices.length;i+=8)points.push(v(vertices[i],vertices[i+1],-vertices[i+2]));
            const pts=new Float32Array(points.length*3),paint=ink(part.color);
            const draw=()=>{
                if(!n.visible||!s.active(n))return;
                const pose=s.world(n);
                for(let i=0;i<points.length;i++){
                    const [x,y,z]=project(world(pose,points[i]));
                    pts[3*i]=x*w;pts[3*i+1]=y*h;pts[3*i+2]=z;
                }
                for(let i=0;i<indices.length;i+=3)face(pts,indices[i]*3,indices[i+1]*3,indices[i+2]*3,paint);
            };
            if(n.name==='Three moss islands'||n.name==='Landing pads')draw();else layers.push(draw);
        }
    }
    const islands=color.slice(),under=depth.slice();
    const board=s.world(g.board.$node),raw=doc.navMesh.assets[0],wire=new Path2D();
    for(let i=0;i<raw.indices.length;i++){
        const offset=raw.indices[i]*3;
        const [x,y]=project(world(board,v(raw.vertices[offset],raw.vertices[offset+1]+.1,raw.vertices[offset+2])));
        if(i%3===0)wire.moveTo(x*w,y*h);else wire.lineTo(x*w,y*h);
        if(i%3===2)wire.closePath();
    }
    return show=>{
        color.set(islands);depth.set(under);
        for(const draw of layers)draw();
        ctx.putImageData(image,0,0);
        if(show){
            ctx.fillStyle='#a1aaff48';ctx.strokeStyle='#d1e8ffdc';ctx.lineWidth=w*.0016;
            ctx.fill(wire);ctx.stroke(wire);
        }
        const p=g.trail.$node.line.points;
        if(p.length>1){
            ctx.beginPath();ctx.lineJoin='round';ctx.lineCap='round';
            p.forEach((item,i)=>{
                const [x,y]=project(item);
                if(i)ctx.lineTo(x*w,y*h);else ctx.moveTo(x*w,y*h);
            });
            ctx.lineWidth=w*.011;ctx.strokeStyle='#1e294cbb';ctx.stroke();
            ctx.lineWidth=w*.0055;ctx.strokeStyle='#fff6cb';ctx.stroke();
        }
    };
}

const host=document.querySelector('[data-brook]');
if(host)mount(host);
function mount(root){
    const get=name=>root.querySelector('[data-'+name+']');
    const lilies=Array.from(root.querySelectorAll('[data-lily]'));
    const swap=get('swap'),reset=get('reset'),replay=get('run'),hold=get('hold'),step=get('next'),floor=get('floor');
    const status=get('message');
    const text=(el,t)=>{if(el.textContent!==t)el.textContent=t};
    const period=1/60,reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let s,g,draw,trace,clock=0,delta=0,id=0,tail=0,lastDraw=0,crossings=0;
    let mesh=false,paused=false,visible=false,auto=false,inside=false,selected=null;
    function update(){
        const moving=!!g.travelling;
        text(get('hint'),g.prompt.$node.label.text);
        text(get('count'),g.score.$node.label.text);
        text(get('gate'),g.east?'Right':'Left');
        text(get('path'),g.won?'Home':inside?'On link':moving?'Walking':g.preview<0?'Ready':
            g.trail.$node.line.points.length?'Complete':'Partial');
        text(get('crossings'),String(crossings));
        text(reset,g.resetLabel.$node.label.text);
        text(hold,paused?'Resume':'Pause');
        text(replay,auto?'Stop test run':'Watch test run');
        root.dataset.at=String(g.at);root.dataset.collected=String(g.gathered);
        root.dataset.won=String(!!g.won);root.dataset.replay=String(auto);
        root.dataset.paused=String(paused);root.dataset.moving=String(moving);
        for(const key of lilies){
            const i=+key.dataset.lily;
            key.dataset.caught=String(i>0&&!g.insects[i-1].$node.active);
            key.disabled=auto||moving||!!g.won;
        }
        swap.disabled=auto||!g.swap.interactable;
        reset.disabled=auto;
        hold.disabled=!moving&&!auto;
        step.disabled=!paused;
        draw(mesh);
    }
    function advance(){
        if(auto)trace(s,p=>s.spatial.update(p));
        s.tick(period);
        const on=!!g.frog.arc;
        if(on&&!inside)crossings++;
        inside=on;
        if(!g.travelling&&!auto)paused=false;
    }
    function loop(now){
        id=0;
        if(document.hidden||!visible||paused)return;
        delta+=clock?Math.min(.1,(now-clock)*.001):period;
        clock=now;
        while(delta>=period){
            advance();
            delta-=period;
            if(g.travelling||auto)tail=48;else tail--;
        }
        if(now-lastDraw>=30||tail<=0){update();lastDraw=now}
        if(g.travelling||auto||tail>0||!reduced.matches)id=requestAnimationFrame(loop);
    }
    function resume(){
        if(!id&&visible&&!paused&&!document.hidden){
            clock=0;delta=0;id=requestAnimationFrame(loop);
        }
    }
    function fresh(){
        if(id)cancelAnimationFrame(id);
        id=0;clock=0;delta=0;tail=0;crossings=0;inside=false;selected=null;paused=false;
        s=polyScene(structuredClone(doc),program,{});
        for(let i=0;i<3;i++)s.tick(period);
        g=s.find('Glowbrook').scripts[0];
        for(const key of lilies){
            const [x,y]=project(s.world(g.keys[+key.dataset.lily].key.$node).p);
            key.style.left=x*100+'%';key.style.top=y*100+'%';
        }
        draw=view(root.querySelector('canvas'),s,g);
        if(auto)trace=rehearsal(message=>{
            if(message.endsWith(' PASS')){
                auto=false;paused=false;
                text(status,'Test passed. Four crossings, three lights, home and reset.');
            }
        });
        update();resume();
    }
    function send(key,pressed=false){
        const item=key===swap?g.swap:key===reset?g.reset:g.keys[+key.dataset.lily].key;
        const p=s.world(item.$node).p;
        s.spatial.update({slot:2,x:.5,y:.5,held:pressed,strength:+pressed,ray:[0,0,-eye,p.x,p.y,p.z+eye]});
        advance();
    }
    function leave(key){
        if(auto||selected!==key)return;
        selected=null;s.spatial.update({slot:2,cancel:true});advance();update();
    }
    for(const key of [...lilies,swap,reset]){
        const enter=()=>{
            if(!auto&&!key.disabled&&!g.travelling&&selected!==key){selected=key;send(key);update()}
        };
        key.onpointerenter=enter;key.onfocus=enter;
        key.onpointerleave=()=>leave(key);key.onblur=()=>leave(key);
        key.onclick=()=>{
            if(auto||key.disabled)return;
            selected=key;
            for(const down of [false,true,false])send(key,down);
            selected=null;s.spatial.update({slot:2,cancel:true});advance();
            if(key===reset){crossings=0;inside=false;paused=false}
            text(status,'Hover or focus a lily to inspect the route. Press Enter to travel.');
            tail=150;update();resume();
        };
    }
    floor.onclick=()=>{
        mesh=!mesh;floor.setAttribute('aria-pressed',String(mesh));text(floor,mesh?'Hide NavMesh':'Show NavMesh');update();
    };
    replay.onclick=()=>{
        auto=!auto;
        text(status,auto?'Replaying the ray and poke test.':'Test stopped. Choose a lily or watch a fresh run.');
        fresh();
    };
    hold.onclick=()=>{paused=!paused;update();resume()};
    step.onclick=()=>{if(paused){advance();update();resume()}};
    fresh();
    new IntersectionObserver(entries=>{
        visible=entries[0].isIntersecting;
        if(visible)resume();
    }).observe(root);
    document.addEventListener('visibilitychange',resume);
}
