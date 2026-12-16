import {onScreen} from './on-screen.js';
import {raster} from './flat.js';
import {doc,program,polyScene,polyDecode,polyMath,rehearsal} from 'polyspecs:breakwater';

// The exported C# scene owns all moves, cargo, interactions and soundings.
// This adapter only supplies hands, a canvas and a few readouts.
const {v,v2,vec,ar,unit,add,mul,scale,sub,inv,rotate,clamp}=polyMath();
const eye=vec(doc.origin),look=inv(vec(doc.rotation));
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const css=c=>'rgb('+ar(c).slice(0,3).map(x=>Math.round(x*255)).join(',')+')';
const labels=['1','2','3','Hint','Sail','Reset'];

async function sampler(data){
    const img=new Image();
    img.src='data:image/png;base64,'+data;
    await img.decode();
    const pic=document.createElement('canvas'),w=pic.width=img.width,h=pic.height=img.height;
    const ctx=pic.getContext('2d');
    ctx.drawImage(img,0,0);
    const rgb=ctx.getImageData(0,0,w,h).data;
    return (u,v)=>{
        const i=(Math.min(h-1,Math.floor((1-clamp(v))*h))*w+Math.min(w-1,Math.floor(clamp(u)*w)))*4;
        return {r:rgb[i]/255,g:rgb[i+1]/255,b:rgb[i+2]/255};
    };
}
function unpack(part){
    const {vertices:packed,indices}=polyDecode(doc.meshes[part.mesh],bytes);
    const vertices=[],uv=[];
    for(let i=0;i<packed.length;i+=8){
        vertices.push(v(packed[i],packed[i+1],-packed[i+2]));
        uv.push(v2(packed[i+6],packed[i+7]));
    }
    return {vertices,indices,uv};
}
async function harbor(canvas,s){
    const {ctx,color,depth,image,face,ink,w,h}=raster(canvas);
    const focal=h*.5/Math.tan(doc.fov*Math.PI/360);
    function screen(p){
        const q=rotate(look,sub(p,eye)),k=focal/q.z;
        return [w*.5+q.x*k,h*.5-q.y*k,k];
    }
    const textures=new Map();
    await Promise.all(Object.entries(doc.textures).map(async ([k,data])=>textures.set(k,await sampler(data))));
    const backdrop=[],live=[],signs=[];
    for(const n of s.nodes){
        let root=n;
        while(s.map[root.parent])root=s.map[root.parent];
        if(root.name!=='Breakwater')continue;
        if(n.label){signs.push(n);continue}
        const fixed=['Breakwater quay','Harbor sign','Bay','Panel'].includes(n.name);
        for(const part of n.parts||[]){
            // The game changes heights in place. Hold the original array
            // references for this fixed-resolution terrain as the brush runs.
            const field=n.drawMesh?.mesh;
            const {vertices,indices,uv}=field?{...field,indices:field.parts[0].indices}:unpack(part);
            const pts=new Float32Array(3*vertices.length);
            const sample=textures.get(part.texture);
            const swatches=[];
            for(let i=0;i<indices.length;i+=3){
                const a=uv[indices[i]],b=uv[indices[i+1]],c=uv[indices[i+2]];
                const tint=sample?sample((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3):part.color;
                swatches.push(field?tint:ink(tint));
            }
            (fixed?backdrop:live).push(()=>{
                if(!n.visible||!s.active(n))return;
                const pose=s.world(n);
                for(let i=0;i<vertices.length;i++){
                    const p=add(pose.p,rotate(pose.q,mul(pose.s,vertices[i])));
                    const [x,y,z]=screen(p);
                    pts[3*i]=x;pts[3*i+1]=y;pts[3*i+2]=z;
                }
                for(let i=0;i<indices.length;i+=3){
                    const a=indices[i],b=indices[i+1],c=indices[i+2];
                    let paint=swatches[i/3];
                    if(field){
                        const m=field.normals[a];
                        const f=.58+.54*Math.max(0,.80*m.y-.45*m.x-.39*m.z);
                        paint=ink({r:clamp(f*paint.r),g:clamp(f*paint.g),b:clamp(f*paint.b)});
                    }
                    face(pts,3*a,3*b,3*c,paint);
                }
            });
        }
    }
    depth.fill(-Infinity);color.fill(ink({r:16/255,g:38/255,b:57/255}));
    backdrop.forEach(draw=>draw());
    const quay=color.slice(),horizon=depth.slice();
    function draw(){
        color.set(quay);depth.set(horizon);
        live.forEach(draw=>draw());
        ctx.putImageData(image,0,0);
        ctx.textAlign='center';ctx.textBaseline='middle';
        for(const n of signs){
            if(!s.active(n))continue;
            const [x,y,k]=screen(s.world(n).p);
            ctx.fillStyle=css(n.label.color);
            ctx.font='530 '+Math.max(23,n.label.size*k)+'px Geist,sans-serif';
            ctx.fillText(n.label.text,x,y,n.name==='Radio'?.78*w:w);
        }
    }
    return {draw,screen,w,h};
}

const root=document.querySelector('[data-breakwater]');
if(root)mount(root).catch(error=>{
    root.querySelector('[data-result]').textContent='Could not load the scene. Reload or open the Unity sample below.';
    throw error;
});
async function mount(root){
    const get=q=>root.querySelector(q);
    const s=polyScene(doc,program,{bytes}),game=s.find('Breakwater').scripts[0];
    const panel=get('.up-keys'),run=get('[data-run]'),result=get('[data-result]');
    const moves=get('[data-moves]');
    const modes=Array.from(root.querySelectorAll('[data-mode]'));
    const readings=Array.from(root.querySelectorAll('[data-depth]'));
    const controls=labels.map((_,i)=>get('[data-key="'+i+'"]'));
    const pointers=['Left','Right'].map(id=>s.find(id+' pointer').pointer);
    const hands=[1,2].map(i=>get('[data-hand="'+i+'"]'));
    const calm=matchMedia('(prefers-reduced-motion:reduce)');
    const points=new Map();
    let frame=0,visible=false,last=0,mode='ray',summary='',script=null,settle=.5;
    const tick=(dt=1/60)=>s.tick(dt);
    tick();tick();
    const view=await harbor(get('canvas'),s);
    const targets=game.keys.map((key,i)=>{
        const node=key.$node,pose=s.world(node);
        const dims=doc.nodes.find(n=>n.name===node.name).shapes[0].size;
        const forward=rotate(pose.q,v(0,0,1));
        const point=sub(pose.p,scale(forward,dims[2]/2-.0035));
        const [x,y,k]=view.screen(point),w=dims[0]*k,h=dims[1]*k;
        Object.assign(controls[i].style,{left:(x-w/2)*100/view.w+'%',top:(y-h/2)*100/view.h+'%',
            width:w*100/view.w+'%',height:h*100/view.h+'%'});
        return {point,forward,ray:[...ar(eye),...ar(unit(sub(point,eye)))]};
    });
    function write(el,text){if(el.textContent!==text)el.textContent=text}
    function paint(){
        view.draw();
        readings.forEach((el,i)=>{
            const p=v(.36*(i-1),0,0);
            const height=s.call('Terrain','SampleHeight',game.shore,[p])+s.world(game.shore.$node).p.y+.12;
            const text=(height>=0?'+':'−')+Math.abs(height).toFixed(3);
            write(el,text);el.dataset.match=String(!game.raised[i].$node.active);
        });
        game.keys.forEach((key,i)=>{
            controls[i].dataset.lit=String(key.ring.$node.active);
            controls[i].dataset.focus=String(key.focusing.length>0);
            controls[i].setAttribute('aria-disabled',String(i!==5&&(game.sailing||game.won&&i!==4)));
        });
        const sail=game.sail.$node.label.text;
        controls[4].dataset.ready=String(game.keys[4].ready.$node.active);
        controls[4].setAttribute('aria-label',sail);write(controls[4].firstChild,sail);
        pointers.forEach((pointer,i)=>{
            const target=pointer.selected||pointer.hovered;
            const id=target?game.keys.indexOf(target):-1;
            const state=pointer.selected?pointer.poke?'poke':'pinch':'hover';
            write(hands[i],(i?'Right · ':'Left · ')+(id<0?'idle':labels[id]+' · '+state));
            hands[i].dataset.active=String(id>=0);
        });
        root.dataset.trips=game.crossings;root.dataset.turns=game.turns;
        write(moves,game.turns+(game.turns===1?' flip':' flips'));
        write(result,summary||game.prompt.$node.label.text);
    }
    function submit(slot,id,down){
        const {forward,point,ray}=targets[id],poke=mode==='poke',held=down&&!poke;
        const tip=poke?sub(point,scale(forward,down?0:.055)):v(slot===1?-.29:.29,.13,-1.64);
        const joints=[];
        for(let i=0;i<26;i++){
            const d=i<2?-.11:(i-2)%5<4?.02*((i-2)%5-3):-.11;
            joints.push(...ar(add(tip,scale(forward,d))),0,0,0,1);
        }
        s.spatial.update({slot,x:.5,y:.5,held,mode:1,ray,point:ar(tip),rotation:[0,0,0,1],
            strength:+held,joints,mask:67108863,estimated:2});
        settle=.48;wake();
    }
    function clear(slot){
        s.spatial.update({slot,cancel:true});settle=.48;wake();
    }
    function cancel(){
        points.clear();clear(1);clear(2);tick();
    }
    function key(id){
        if(script||points.size)return;
        summary='';submit(2,id,false);tick();submit(2,id,true);tick();
        submit(2,id,false);tick();clear(2);tick();paint();
    }
    controls.forEach((el,id)=>{
        el.addEventListener('pointerenter',e=>{
            if(script||points.size||e.pointerType!=='mouse')return;
            submit(2,id,false);
        });
        el.addEventListener('pointerleave',e=>{
            if(!script&&!points.size&&e.pointerType==='mouse')clear(2);
        });
        el.addEventListener('pointerdown',e=>{
            if(script||e.button!==0||points.size>=2)return;
            e.preventDefault();summary='';
            const slot=Array.from(points.values()).includes(2)?1:2;
            points.set(e.pointerId,slot);el.setPointerCapture(e.pointerId);
            submit(slot,id,false);tick();submit(slot,id,true);tick();paint();
        });
        el.addEventListener('pointerup',e=>{
            const slot=points.get(e.pointerId);
            if(!slot||script)return;
            points.delete(e.pointerId);
            const r=el.getBoundingClientRect();
            if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){
                clear(slot);
            }else{
                submit(slot,id,false);tick();
                if(e.pointerType!=='mouse')clear(slot);
            }
            tick();paint();
        });
        function lost(e){
            const slot=points.get(e.pointerId);
            if(slot){points.delete(e.pointerId);clear(slot);tick();paint()}
        }
        el.addEventListener('pointercancel',lost);
        el.addEventListener('lostpointercapture',lost);
        el.addEventListener('click',e=>{if(e.detail===0)key(id)});
        el.addEventListener('focus',()=>{if(!script&&!points.size)submit(2,id,false)});
        el.addEventListener('blur',()=>{if(!script&&!points.size)clear(2)});
    });
    function stop(text){
        script=null;summary=text;
        write(run,'Run two-hand test');panel.inert=false;
        for(const button of modes)button.disabled=false;
        cancel();paint();
    }
    run.addEventListener('click',()=>{
        if(script){stop('Test stopped. Resume play or press Reset.');return}
        cancel();key(5);panel.inert=true;
        for(const button of modes)button.disabled=true;
        write(run,'Stop test');
        script=rehearsal(()=>stop('Passed · both hands, focus, cancellation, reset and three crossings'));
        last=0;wake();
    });
    for(const button of modes)button.addEventListener('click',()=>{
        cancel();mode=button.dataset.mode;
        for(const b of modes)b.setAttribute('aria-pressed',String(button===b));
    });
    window.addEventListener('keydown',e=>{
        if(e.key!=='Escape')return;
        if(script){stop('Test stopped. Resume play or press Reset.');return}
        if(points.size){cancel();summary='Selection cancelled. No keys changed.';paint()}
    });
    window.addEventListener('blur',()=>{if(!script)cancel()});
    function render(now){
        frame=0;
        if(!visible||document.hidden)return;
        const interval=script&&!game.sailing?75:1000/(game.sailing||points.size||game.moving?44:24);
        if(!last||now-last>=interval-1){
            const dt=last?Math.min(.099,(now-last)/1000):1/60;
            last=now;
            if(script){
                try{script(s,data=>s.spatial.update(data))}
                catch(e){stop('Test interrupted. Press Reset to retry.');throw e}
            }
            tick(dt);settle=Math.max(0,settle-dt);paint();
        }
        if(!calm.matches||settle>0||game.moving||game.sailing||script||points.size)wake();
    }
    function wake(){
        if(!frame&&visible&&!document.hidden)frame=requestAnimationFrame(render);
    }
    onScreen(root,value=>{
        visible=value;
        if(!visible&&!script)cancel();
        if(visible){last=0;settle=.25;wake()}
    });
    document.addEventListener('visibilitychange',()=>{last=0;wake()});
    calm.addEventListener('change',wake);
    paint();
    document.fonts?.ready.then(()=>{settle=.25;wake()});
}
