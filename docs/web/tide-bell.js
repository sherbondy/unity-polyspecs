import {polyScene,polyMath,polyDecode,doc,program,waves} from 'polyspecs:harbor';
import {raster} from './flat.js';
import {onScreen} from './on-screen.js';

const bytes=src=>Uint8Array.from(atob(src),c=>c.charCodeAt(0));
const {v,sub,scale,add,mul,rotate,dot}=polyMath();
const world=(pose,p)=>add(pose.p,rotate(pose.q,mul(pose.s,p)));

// The game sees a real input action. Only the camera, hand poses, audio
// output and drawing surface belong to the manual. Reuse the depth buffer
// for the stationary parts of the dial.
function harborView(canvas,state,course){
    const {w,h,image,ctx,depth,color,ink,face}=raster(canvas);
    const surface=state.world(course.$node),normal=rotate(surface.q,v(0,1,0));
    const focal=w*1.87,cx=.5*w,cy=.5*h-.137*w;
    const project=p=>[cx+focal*p.x/p.z,cy-focal*p.y/p.z,focal/p.z];
    function point(x,y){
        const dir=v((x*w-cx)/focal,(cy-y*h)/focal,1);
        return scale(dir,dot(surface.p,normal)/dot(dir,normal));
    }
    const motion=[];
    for(const n of state.nodes){
        let root=n;
        while(root&&root!==course.$node)root=state.map[root.parent];
        if(!root)continue;
        for(const part of n.parts||[]){
            const {vertices,indices}=polyDecode(doc.meshes[part.mesh],bytes);
            const pts=[],paint=ink(part.color);
            for(let i=0;i<vertices.length;i+=8)pts.push(v(vertices[i],vertices[i+1],-vertices[i+2]));
            const projected=new Float32Array(pts.length*3);
            function draw(){
                if(!n.visible||!state.active(n))return;
                const pose=state.world(n);
                for(let i=0;i<pts.length;i++){
                    const [x,y,z]=project(world(pose,pts[i]));
                    projected[3*i]=x;
                    projected[3*i+1]=y;
                    projected[3*i+2]=z;
                }
                for(let i=0;i<indices.length;i+=3)
                    face(projected,3*indices[i],3*indices[i+1],3*indices[i+2],paint);
            }
            if(n===root||course.bells.some(b=>b.$node===n))draw();
            else motion.push(draw);
        }
    }
    const background=color.slice(),water=depth.slice();
    const uv=p=>{const [x,y]=project(p);return [x/w,y/h]};
    function draw(target,slot,held){
        color.set(background);
        depth.set(water);
        for(const paint of motion)paint();
        ctx.putImageData(image,0,0);
        if(!target)return;
        const [x,y]=project(target);
        const x0=slot===1?w*.12:w*.88,y0=h*.947;
        ctx.save();
        ctx.lineCap='round';
        ctx.strokeStyle=held?'#fff7d3':'#a3ffe4';ctx.lineWidth=held?4:2.5;
        if(!held)ctx.setLineDash([4,10]);
        ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x,y);ctx.stroke();
        ctx.setLineDash([]);ctx.fillStyle=ctx.strokeStyle;
        ctx.beginPath();ctx.arc(x0,y0,7,0,Math.PI*2);ctx.fill();
        ctx.beginPath();ctx.arc(x,y,held?8:14,0,Math.PI*2);ctx.stroke();
        ctx.restore();
    }
    return {point,uv,draw};
}

// The three local, mono PCM files come from TideBellBuilder. Schedule
// them only on the actual PlayOneShot callback after explicit opt-in.
function speakers(button){
    let context,muted=true;
    const clips=new Map(),playing=new Set();
    function silence(){
        for(const source of playing)source.stop();
        playing.clear();
    }
    if(!window.AudioContext)button.hidden=true;
    button.addEventListener('click',async()=>{
        try{
            if(!context){
                context=new AudioContext();
                waves.forEach((source,i)=>{
                    const raw=bytes(source),view=new DataView(raw.buffer);
                    const clip=doc.voices.clips[i],buffer=context.createBuffer(1,clip.samples,clip.frequency);
                    const samples=buffer.getChannelData(0);
                    for(let j=0;j<samples.length;j++)samples[j]=view.getInt16(44+2*j,true)/32768;
                    clips.set(clip.track,buffer);
                });
            }
            if(muted)await context.resume();
            else silence();
            muted=!muted;
            button.textContent=muted?'Sound off':'Sound on';
            button.setAttribute('aria-pressed',String(!muted));
        }catch{
            button.textContent='No audio';
            button.disabled=true;
        }
    });
    function audio(node,id,on,gain){
        if(!on||muted||context?.state!=='running')return;
        const source=context.createBufferSource(),volume=context.createGain();
        source.buffer=clips.get(id);
        volume.gain.value=gain;
        source.connect(volume).connect(context.destination);
        source.addEventListener('ended',()=>playing.delete(source),{once:true});
        playing.add(source);source.start();
    }
    return {audio,silence};
}

function mount(root){
    const get=key=>root.querySelector(key),all=key=>Array.from(root.querySelectorAll(key));
    const canvas=get('canvas'),again=get('[data-again]'),status=get('[data-call]');
    const sound=speakers(get('[data-chimes]'));
    const state=polyScene(doc,program,{bytes,audio:sound.audio});
    state.tick(1/60);state.tick(1/60);
    const game=state.find('Harbor').scripts.find(c=>c.$type.endsWith('.TideBell'));
    const course=game.course,view=harborView(canvas,state,course);
    const pos=c=>state.world(c.$node).p;
    const slots=all('[data-slot]'),buttons=all('[data-bell]'),lights=all('.tide-steps i');
    let slot=1,target=null,pointer=null,pulse=0,forget=false,lastLit=-1;
    let raf=0,previous=0,visible=false,remaining=0;
    const still=matchMedia('(prefers-reduced-motion: reduce)');
    const done=()=>course.lit===course.bells.length;
    function send(held){
        const origin=v(slot===1?-.08:.08,.01,.13);
        const dir=sub(target,origin),[x,y]=view.uv(target);
        state.spatial.update({slot,x,y:1-y,held,strength:+held,mode:1,
            ray:[origin.x,origin.y,origin.z,dir.x,dir.y,dir.z]});
    }
    function ui(){
        if(lastLit===course.lit)return;
        lastLit=course.lit;
        lights.forEach((lamp,i)=>{
            lamp.toggleAttribute('data-lit',i<lastLit);
            lamp.toggleAttribute('data-next',i===lastLit);
        });
        get('[data-course]').textContent=done()?'Harbor lit':'Tide Bell';
        status.textContent=done()?'All three bells lit':lastLit+' / 3 · Aim for the '+['left','middle','right'][lastLit]+' bell';
        root.dataset.lit=String(lastLit);
        const moveFocus=done()&&buttons.includes(document.activeElement);
        const replayFocus=!done()&&document.activeElement===again;
        again.hidden=!done();
        for(const el of buttons)el.hidden=done();
        if(moveFocus)again.focus({preventScroll:true});
        if(replayFocus)buttons[0].focus({preventScroll:true});
    }
    function run(now){
        raf=0;
        if(!visible||document.hidden)return;
        // Always send both edges of a short tap, even if they fall inside
        // the same display interval. A held drag can continuously steer.
        const dt=previous?Math.max(.001,Math.min(.05,(now-previous)/1000)):1/60;
        previous=now;
        const held=pointer!==null||pulse>0;
        if(target)send(held);
        if(pulse>0)pulse--;
        state.tick(dt);
        ui();
        view.draw(target,slot,held);
        if(!held&&forget)clearRay();
        remaining-=dt;
        if(held||remaining>0||!still.matches)schedule();
        else previous=0;
    }
    function schedule(){
        if(!raf&&visible&&!document.hidden)raf=requestAnimationFrame(run);
    }
    function wake(seconds=.12){remaining=Math.max(remaining,seconds);schedule()}
    function clearRay(){
        state.spatial.update({slot,cancel:true});
        target=null;pointer=null;pulse=0;forget=false;
    }
    function place(e){
        const r=canvas.getBoundingClientRect();
        forget=false;
        target=view.point((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);
        wake(pointer===null ? .12 : 2.35);
    }
    function click(c){
        if(pointer!==null)return;
        target=pos(c);pulse=2;forget=true;wake(2.35);
    }
    for(const [i,el] of buttons.entries()){
        const bell=course.bells[i];
        const [x,y]=view.uv(pos(bell));
        el.style.left=x*100+'%';el.style.top=y*100+'%';
        el.addEventListener('focus',()=>{if(pointer===null&&!pulse){target=pos(bell);wake()}});
        el.addEventListener('blur',()=>{if(pointer===null&&!pulse){clearRay();wake()}});
        el.addEventListener('click',()=>click(bell));
    }
    again.addEventListener('click',()=>click(course));
    canvas.addEventListener('pointerdown',e=>{
        if(pointer!==null||e.button!==0)return;
        pointer=e.pointerId;
        canvas.setPointerCapture(pointer);
        forget=false;pulse=2;place(e);
    });
    canvas.addEventListener('pointermove',e=>{
        if(pointer===e.pointerId||pointer===null&&!pulse&&e.pointerType==='mouse')place(e);
    });
    canvas.addEventListener('pointerup',e=>{
        if(pointer!==e.pointerId)return;
        place(e);pointer=null;forget=e.pointerType!=='mouse';wake(2.35);
    });
    canvas.addEventListener('pointerleave',()=>{
        if(pointer===null){forget=true;wake()}
    });
    for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
        if(pointer===e.pointerId){clearRay();wake(2.35)}
    });
    for(const option of slots)option.addEventListener('click',()=>{
        if(pointer!==null)return;
        clearRay();
        slot=Number(option.dataset.slot);
        for(const b of slots)b.setAttribute('aria-pressed',String(option===b));
        target=pos(done()?course:course.bells[course.lit]);
        wake();
    });
    function visibility(){
        if(visible&&!document.hidden){previous=0;wake(2.35);return}
        if(raf)cancelAnimationFrame(raf);
        raf=0;clearRay();sound.silence();
    }
    document.addEventListener('visibilitychange',visibility);
    onScreen(root,on=>{visible=on;visibility()});
    still.addEventListener('change',()=>wake(2.35));
    ui();view.draw(null,slot,false);
}
const board=document.querySelector('[data-tide]');
if(board)mount(board);
