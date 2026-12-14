// The sample methods, transform hierarchy, camera and album run locally.
// Canvas supplies the unlit color surface. No hardware camera is opened.
import {polyScene,polyMath,polyDecode,polyScreenMapping,doc,program,rehearsal} from 'polyspecs:fieldnotes';
import {gameScreen} from '../../tools/game-screen.mjs';
import {raster} from './flat.js';

const {v,add,mul,rotate}=polyMath();
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function camera(canvas,s,g){
    const {w,h,ctx,image,color,depth,ink,face}=raster(canvas);
    const background=[],moving=[];
    const sky=color.slice(),hills=depth.slice();
    let cached='';
    for(const n of s.nodes){
        if(n.layer!==28||!n.parts)continue;
        for(const part of n.parts){
            const {vertices,indices}=polyDecode(doc.meshes[part.mesh],decode);
            const points=[],paint=ink(part.color);
            for(let i=0;i<vertices.length;i+=8)points.push(v(vertices[i],vertices[i+1],-vertices[i+2]));
            const pts=new Float32Array(points.length*3);
            const layer=n.name==='Forest'?background:moving;
            layer.push((eye,unit)=>{
                const t=s.world(n);
                for(let i=0,k=0;i<points.length;i++){
                    const p=add(t.p,rotate(t.q,mul(t.s,points[i])));
                    pts[k++]=w*.5+(p.x-eye.x)*unit;
                    pts[k++]=h*.5-(p.y-eye.y)*unit;
                    pts[k++]=eye.z-p.z;
                }
                for(let i=0;i<indices.length;i+=3)face(pts,indices[i]*3,indices[i+1]*3,indices[i+2]*3,paint);
            });
        }
    }
    return {
        draw(){
            const n=g.viewfinder.$node,eye=s.world(n).p,unit=.5*h/n.projection.size;
            const key=[eye.x,eye.y,unit].join('/');
            if(cached!==key){
                cached=key;
                color.fill(ink({r:1,g:.6,b:.49}));depth.fill(-Infinity);
                for(const layer of background)layer(eye,unit);
                sky.set(color);hills.set(depth);
            }else{
                color.set(sky);depth.set(hills);
            }
            for(const layer of moving)layer(eye,unit);
            ctx.putImageData(image,0,0);
        },
        read(t){
            if(t!==g.live||t.width!==w||t.height!==h)throw Error('Unexpected camera target');
            return image.data;
        }
    };
}

function mount(root){
    const get=k=>root.querySelector('[data-'+k+']');
    const all=k=>Array.from(root.querySelectorAll('[data-'+k+']'));
    const birds=all('bird'),prints=all('print'),shutter=get('shutter'),wide=get('wide'),reset=get('reset');
    const grid=get('grid'),guide=root.querySelector('.fn-grid'),status=get('status'),motion=get('motion'),run=get('run');
    const frame=root.querySelector('.fn-focus'),flash=root.querySelector('.fn-flash');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const text=(el,next)=>{if(el.textContent!==next)el.textContent=next};
    let s,g,target,hand,trace,playing=false,paused=false,visible=false,handle=0,last=0,tail=0;
    const period=1/30;
    function refresh(){
        target.draw();
        const size=g.viewfinder.$node.projection.size;
        text(get('size'),size.toFixed(2));
        text(get('pixels'),s.targets.allocated.toLocaleString('en-US'));
        text(get('score'),g.score.$node.label.text);
        text(get('hint'),g.prompt.$node.label.text);
        text(reset,g.resetLabel.$node.label.text);
        text(run,playing?'Stop test':'Watch test run');
        text(motion,paused?'Resume':'Pause');
        frame.hidden=!g.reticle.$node.active;
        flash.style.opacity=reduced.matches||!g.flash.$node.visible?'0':String(g.flash.$node.parts[0].color.a);
        wide.disabled=paused||playing||g.focus<0;
        shutter.disabled=paused||playing||!g.ready;
        reset.disabled=playing;
        for(let i=0;i<birds.length;i++){
            const mark=g.subjects[i],button=birds[i];
            button.hidden=!mark.$node.active;button.disabled=playing||paused;
            if(mark.$node.active){
                const p=s.world(mark.$node).p;
                button.style.left=(50+100*p.x/11.52)+'%';
                button.style.top=(50-100*(p.y-1.36)/6.48)+'%';
                button.classList.toggle('fn-hover',g.hover===i);
            }
            const sheet=prints[i],canvas=sheet.querySelector('canvas'),photo=g.album[i];
            canvas.hidden=!photo;
            if(!photo){delete canvas.dataset.id;continue}
            if(canvas.dataset.id===photo.id)continue;
            const data=new ImageData(new Uint8ClampedArray(photo.cpu),photo.width,photo.height);
            canvas.getContext('2d').putImageData(data,0,0);
            canvas.dataset.id=photo.id;
        }
    }
    function tick(){
        if(playing)trace(s,hand.send);
        s.tick(period);
        s.targets.passes();
    }
    function loop(now){
        handle=0;
        if(document.hidden||!visible||paused)return;
        if(!last||now-last>=31){
            last=now;
            tick();refresh();
            tail--;
        }
        if(playing||tail>0||!reduced.matches)handle=requestAnimationFrame(loop);
    }
    function resume(){
        tail=27;
        if(!handle&&visible&&!paused&&!document.hidden)handle=requestAnimationFrame(loop);
    }
    function resetGame(auto=false){
        playing=auto;paused=false;
        s=polyScene(structuredClone(doc),program,{readTexture:t=>target.read(t)});
        hand=gameScreen(s,polyScreenMapping);
        for(let i=0;i<4;i++)s.tick(period);
        g=s.find('Field Notes').scripts[0];
        target=camera(get('live'),s,g);
        for(const p of prints)delete p.querySelector('canvas').dataset.id;
        text(status,auto?'Testing ray and poke input, focus, capture and reset.':'Click, tap or press Enter to choose a bird. Each print adds 36,864 pixels.');
        if(auto)trace=rehearsal(message=>{
            if(message.endsWith(' PASS')){
                playing=false;
                text(status,'Passed. Three different portraits stayed frozen until reset.');
            }
        });
        refresh();resume();
    }
    function control(el,which){
        function aim(){
            if(playing||paused||el.disabled||el.hidden)return;
            hand.aim(which());tick();refresh();resume();
        }
        function leave(){
            if(playing||paused)return;
            hand.send({slot:2,cancel:true});tick();refresh();resume();
        }
        el.addEventListener('pointerenter',aim);
        el.addEventListener('focus',aim);
        el.addEventListener('pointerleave',leave);
        el.addEventListener('blur',leave);
        el.addEventListener('click',()=>{
            if(playing||el.disabled||el.hidden)return;
            paused=false;
            for(const pressed of [false,true,false]){hand.aim(which(),pressed);tick()}
            leave();
            if(g.complete)text(status,'All three captured. The birds still move in the viewfinder.');
            else if(g.focus<0&&!g.count)text(status,'Click, tap or press Enter to choose a bird. Each print adds 36,864 pixels.');
        });
    }
    for(let i=0;i<birds.length;i++)control(birds[i],()=>g.subjects[i].key);
    control(wide,()=>g.wide);control(shutter,()=>g.shutter);control(reset,()=>g.reset);
    grid.onclick=()=>{
        guide.hidden=!guide.hidden;
        grid.setAttribute('aria-pressed',String(!guide.hidden));
        text(grid,guide.hidden?'Show thirds':'Hide thirds');
    };
    motion.onclick=()=>{paused=!paused;refresh();resume()};
    run.onclick=()=>resetGame(!playing);
    document.addEventListener('visibilitychange',resume);
    reduced.addEventListener('change',resume);
    new IntersectionObserver(([item])=>{
        visible=item.isIntersecting;
        if(visible)resume();
    }).observe(root);
    resetGame();
}

const root=document.querySelector('[data-field-notes]');
if(root)mount(root);
