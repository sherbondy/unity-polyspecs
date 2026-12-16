import {onScreen} from './on-screen.js';
// Browser adapter for the reviewed Unity export. The C# program owns the
// route, thresholds, state transitions and feedback. No camera permission.
import {doc,program,polyScene,polyDecode,polyMath,rehearsal} from 'polyspecs:updraft';
import {raster} from './flat.js';

const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const {add,v,mul,rotate}=polyMath();
const css=c=>'rgb('+[c.r,c.g,c.b].map(a=>Math.round(a*255)).join(',')+')';
const names=['Heading','Lift','Launch','Reset'];
const labels={Heading:'Wind',Lift:'Lift',Launch:'Fly',Reset:'Reset'};
const camera=doc.origin[2];

// Project the exported mesh triangles and TextMesh labels. Static scenery
// shares a depth buffer with the moving instrument parts. Only the balloon
// needs directional shading. This preview approximates the studio lighting.
function valley(canvas,s){
    const {ctx,depth,color,ink,face,image,w,h}=raster(canvas);
    const eye=s.map[doc.camera],scale=w*(-camera)/1.905;
    const unit=z=>scale/(z-camera);
    const screen=p=>[w*.5+p.x*unit(p.z),h*.5-p.y*unit(p.z)];
    const background=[],moving=[],labels=[];
    for(const n of s.nodes){
        let root=n;
        while(s.map[root.parent])root=s.map[root.parent];
        if(root.name!=='Updraft')continue;
        if(n.label){labels.push(n);continue}
        for(const part of n.parts||[]){
            const {vertices,indices}=polyDecode(doc.meshes[part.mesh],bytes);
            const points=[],normal=[],inkBase=ink(part.color);
            for(let i=0;i<vertices.length;i+=8){
                points.push(v(vertices[i],vertices[i+1],-vertices[i+2]));
                if(part.lit)normal.push(v(vertices[i+3],vertices[i+4],-vertices[i+5]));
            }
            const projected=new Float32Array(points.length*3);
            const fixed=/^(Outpost valley|Pier \d|Post|Map \d|Launch pad|Flight deck|Compass|Lift rail|Fly post|Reset post)$/.test(n.name);
            (fixed?background:moving).push(()=>{
                if(!n.visible||!s.active(n)||(n.levelOwner&&!s.levels.accepts(n,eye)))return;
                const pose=s.world(n);
                for(let i=0,k=0;i<points.length;i++){
                    const p=add(pose.p,rotate(pose.q,mul(pose.s,points[i]))),a=unit(p.z);
                    projected[k++]=w*.5+p.x*a;
                    projected[k++]=h*.5-p.y*a;
                    projected[k++]=a;
                }
                for(let i=0;i<indices.length;i+=3){
                    let paint=inkBase;
                    if(part.lit){
                        const a=rotate(pose.q,normal[indices[i]]);
                        const f=.71+.42*Math.max(0,-.41*a.x+.55*a.y-.72*a.z),c=part.color;
                        paint=ink({r:Math.min(1,c.r*f),g:Math.min(1,c.g*f),b:Math.min(1,c.b*f)});
                    }
                    face(projected,3*indices[i],3*indices[i+1],3*indices[i+2],paint);
                }
            });
        }
    }
    depth.fill(-Infinity);
    color.fill(ink({r:11/255,g:24/255,b:40/255}));
    background.forEach(draw=>draw());
    const valley=color.slice(),hills=depth.slice();
    function draw(){
        color.set(valley);depth.set(hills);
        moving.forEach(draw=>draw());
        ctx.putImageData(image,0,0);
        ctx.textAlign='center';ctx.textBaseline='middle';
        for(const node of labels){
            if(!s.active(node))continue;
            const p=s.world(node).p,[x,y]=screen(p);
            ctx.fillStyle=css(node.label.color);
            ctx.font='520 '+Math.max(22,node.label.size*unit(p.z))+'px Geist,sans-serif';
            ctx.fillText(node.label.text,x,y,node.name==='Guide'?.78*w:w);
        }
    }
    return {w,h,unit,screen,draw};
}

const root=document.querySelector('[data-updraft]');
if(root)mount(root);
function mount(root){
    const get=q=>root.querySelector(q),canvas=get('canvas');
    const s=polyScene(doc,program,{bytes}),game=s.find('Updraft').scripts[0];
    const controls=Object.fromEntries(names.map(id=>[id,get('[data-key="'+id+'"]')]));
    const points=new Map(),hands=[1,2].map(i=>get('[data-hand="'+i+'"]'));
    const run=get('[data-run]'),result=get('[data-result]');
    const modes=Array.from(root.querySelectorAll('.up-source button'));
    const calm=matchMedia('(prefers-reduced-motion:reduce)');
    let mode='ray',before=null,summary='',visible=false,frame=0,last=0,dirty=true,settle=.2;
    const tick=(dt=1/60)=>{s.tick(dt);dirty=true};
    tick();tick();
    const view=valley(canvas,s);
    const slots=[s.find('Left pointer').pointer,s.find('Right pointer').pointer];
    function write(el,text){if(el.textContent!==text)el.textContent=text}
    function paint(){
        view.draw();
        for(const [id,prop] of [['Heading','heading'],['Lift','lift']]){
            const gauge=game[prop],button=controls[id];
            const value=gauge.value+1,goal=gauge.target+1;
            const field=get(prop==='lift'?'[data-lift]':'[data-wind]');
            write(field,value+' → '+goal);
            field.dataset.match=String(value===goal);
            button.setAttribute('aria-valuenow',value);
            button.setAttribute('aria-valuetext','Stop '+value+' of 5, target '+goal);
        }
        const ready=game.readyKey.$node.active;
        controls.Launch.setAttribute('aria-disabled',String(!ready));
        const high=s.levels.accepts(s.find('Stitched envelope'),s.map[doc.camera]);
        write(get('[data-detail]'),high?'LOD 0':'LOD 1');
        for(let i=0;i<2;i++){
            const p=slots[i],control=p.selected||p.hovered;
            const state=p.selected?p.poke?'poke':'pinch':'hover';
            const label=control?labels[control.$node.name]+' · '+state:'idle';
            write(hands[i],(i?'Right · ':'Left · ')+label);
            hands[i].dataset.active=String(!!control);
        }
        write(result,summary||game.message.$node.label.text);
        dirty=false;
    }
    function submit(slot,p,down,poke=mode==='poke'){
        const r=[p.x,p.y,p.z-camera],m=Math.hypot(...r);
        const point=poke?[p.x,p.y,p.z-(down?0:.05)]:[slot===1?-.25:.25,-.65,-1.5];
        const joints=[];
        for(let i=0;i<26;i++){
            const d=i<2?-.11:(i-2)%5<4?.02*((i-2)%5-3):-.11;
            joints.push(point[0],point[1],point[2]+d,0,0,0,1);
        }
        s.spatial.update({slot,mode:1,x:.5,y:.5,held:down&&!poke,strength:+(down&&!poke),
            ray:[0,0,camera,...r.map(v=>v/m)],point,joints,mask:67108863,estimated:2,rotation:[0,0,0,1]});
        settle=.36;wake();
    }
    function clear(slot){
        s.spatial.update({slot,cancel:true});settle=.36;wake();
    }
    function cancel(){
        points.clear();clear(1);clear(2);tick();
    }
    function moveTo(id,value,down){
        const p=s.world(s.find(id)).p,a=(value-2)*31*Math.PI/180;
        const dx=id==='Heading'?.112*Math.sin(a):id==='Lift'?.09*(value-2):0;
        const dy=id==='Heading'?.112*Math.cos(a):0;
        submit(2,{x:p.x+dx,y:p.y+dy,z:p.z-.052},down);tick();
    }
    function choose(id,value){
        if(before)return;
        summary='';cancel();
        moveTo(id,value,false);moveTo(id,value,true);moveTo(id,value,false);
        clear(2);tick();paint();
    }
    function connect(id,el){
        const center=s.world(s.find(id)).p;
        const shape=doc.nodes.find(n=>n.name===id).shapes[0].size;
        const z=center.z-shape[2]/2+.005;
        const projected=view.screen({...center,z}),scale=view.unit(z);
        const x=projected[0]/view.w,y=projected[1]/view.h;
        const width=shape[0]*scale/view.w,height=shape[1]*scale/view.h;
        Object.assign(el.style,{left:100*(x-width/2)+'%',top:100*(y-height/2)+'%',width:100*width+'%',height:100*height+'%'});
        function aim(e){
            const rect=canvas.getBoundingClientRect();
            return {x:((e.clientX-rect.left)/rect.width-.5)*view.w/scale,
                y:(.5-(e.clientY-rect.top)/rect.height)*view.h/scale,z};
        }
        el.addEventListener('pointerdown',e=>{
            if(e.button!==0||before||points.size>=2)return;
            e.preventDefault();
            const slot=Array.from(points.values()).includes(2)?1:2;
            points.set(e.pointerId,slot);el.setPointerCapture(e.pointerId);
            summary='';submit(slot,aim(e),true);tick();paint();
        });
        el.addEventListener('pointermove',e=>{
            if(before)return;
            const slot=points.get(e.pointerId);
            if(slot)submit(slot,aim(e),true);
            else if(e.pointerType==='mouse'&&!points.size)submit(2,aim(e),false);
        });
        el.addEventListener('pointerleave',e=>{
            if(!before&&e.pointerType==='mouse'&&!points.size)clear(2);
        });
        el.addEventListener('pointerup',e=>{
            const slot=points.get(e.pointerId);
            if(!slot||before)return;
            const p=aim(e);
            submit(slot,p,true);tick();submit(slot,p,false);tick();
            points.delete(e.pointerId);
            if(e.pointerType!=='mouse')clear(slot);
            paint();
        });
        function lost(e){
            const slot=points.get(e.pointerId);
            if(slot){points.delete(e.pointerId);clear(slot);tick()}
        }
        el.addEventListener('lostpointercapture',lost);
        el.addEventListener('pointercancel',lost);
        if(id==='Launch'||id==='Reset'){
            el.addEventListener('click',e=>{if(e.detail===0)choose(id,2)});
        }else el.addEventListener('keydown',e=>{
            const n=id==='Heading'?game.heading.value:game.lift.value;
            const next={ArrowLeft:n-1,ArrowRight:n+1,ArrowDown:n-1,ArrowUp:n+1,Home:0,End:4}[e.key];
            if(next===undefined)return;
            e.preventDefault();choose(id,Math.min(4,Math.max(0,next)));
        });
    }
    for(const id of names)connect(id,controls[id]);

    function stop(text){
        before=null;summary=text;
        write(run,'Run two-hand test');
        get('.up-keys').inert=false;
        for(const button of modes)button.disabled=false;
        cancel();paint();
    }
    run.addEventListener('click',()=>{
        if(before){stop('Test stopped. Resume play or press Reset.');return}
        choose('Reset',2);
        get('.up-keys').inert=true;
        for(const button of modes)button.disabled=true;
        write(run,'Stop test');
        before=rehearsal(()=>stop('Passed · cancelled drag, midair reset and three deliveries'));
        last=0;wake();
    });
    for(const button of modes)button.addEventListener('click',()=>{
        cancel();
        mode=button.dataset.mode;
        for(const b of modes)b.setAttribute('aria-pressed',String(b===button));
    });
    window.addEventListener('keydown',e=>{
        if(e.key!=='Escape')return;
        if(before){stop('Test stopped. Resume play or press Reset.');return}
        if(points.size){cancel();summary='Tracking lost · the last committed stops are restored';paint()}
    });
    window.addEventListener('blur',()=>{if(!before)cancel()});
    function render(now){
        frame=0;
        if(!visible||document.hidden)return;
        // Slow the input portions of the rehearsal so the hover, press
        // and cancellation frames are visible. Physics stays time based.
        const interval=before&&!game.flying?96:1000/(game.flying||points.size?50:28);
        if(!last||now-last>=interval-1){
            const dt=last?Math.min(.099,(now-last)/1000):1/60;
            last=now;
            if(before){
                try{before(s,data=>s.spatial.update(data))}
                catch(error){stop('Test interrupted. Press Reset to try again.');throw error}
            }
            tick(dt);settle=Math.max(0,settle-dt);
            if(dirty)paint();
        }
        if(!calm.matches||settle>0||game.flying||before||points.size||dirty)wake();
    }
    function wake(){
        if(!frame&&visible&&!document.hidden)frame=requestAnimationFrame(render);
    }
    onScreen(root,value=>{
        visible=value;
        if(!visible&&!before)cancel();
        if(visible){last=0;settle=.14;wake()}
    });
    document.addEventListener('visibilitychange',()=>{last=0;wake()});
    calm.addEventListener('change',wake);
    paint();
    document.fonts?.ready.then(()=>{settle=.14;wake()});
}
