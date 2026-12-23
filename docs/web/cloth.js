import {sitePath} from './site-path.js';
// The positions are the original player floats and the signed int16 values
// read from the Lens render mesh. Playback selects complete recorded frames.
const cols=13,rows=11,count=cols*rows,frames=110;
const topology=[];
for(let y=0;y<rows-1;y++)for(let x=0;x<cols-1;x++){
    const j=y*cols+x;
    topology.push([j,j+1,j+cols],[j+cols,j+1,j+cols+1]);
}

function decode(bytes,option){
    if(bytes.byteLength!==frames*count*18)throw Error('Cloth record length');
    const data=new DataView(bytes),samples=[];
    let peak=-1,frame,vertex;
    for(let f=1;f<=frames;f++){
        const positions=[];
        let sum=0,high=0,max=0;
        for(let j=0;j<count;j++){
            const p=((f-1)*count+j)*18;
            const unity=[0,4,8].map(k=>data.getFloat32(p+k,true));
            const lens=[12,14,16].map(k=>data.getInt16(p+k,true)/32767);
            const gap=1000*Math.hypot(...unity.map((x,k)=>x-lens[k]));
            if(!Number.isFinite(gap))throw Error('Invalid cloth vertex');
            if(gap>peak){peak=gap;frame=f;vertex=j}
            if(gap>high){high=gap;max=j}
            sum+=gap;
            positions.push({unity,lens,gap});
        }
        samples.push({positions,high,max,mean:sum/count});
    }
    if(+peak.toFixed(7)!==Number(option.dataset.peak)||frame!==Number(option.dataset.frame)||
        vertex!==Number(option.dataset.vertex))throw Error('Mismatched cloth recording');
    return {samples,range:Math.max(.03,Math.ceil(peak*100)/100)};
}

function paint(canvas,row,angle,mode,range){
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    const a=angle*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a);
    const points=row.positions.map(p=>{
        const [x,y,z]=p[mode==='unity'?'unity':'lens'];
        const rx=x*cs+z*sn,rz=z*cs-x*sn;
        const ty=(y+.06)*.98-rz*.199,depth=rz*.98+(y+.06)*.199;
        const scale=h*.905/(1+depth*.11);
        return {x:w*.5+rx*scale,y:h*.51-ty*scale,z:depth*scale,gap:p.gap};
    });
    ctx.clearRect(0,0,w,h);
    const faces=topology.map(t=>{
        const [a,b,c]=t.map(i=>points[i]);
        const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
        const ex=c.x-a.x,ey=c.y-a.y,ez=c.z-a.z;
        const u=dy*ez-dz*ey,v=dz*ex-dx*ez,n=dx*ey-dy*ex;
        const light=Math.min(1,Math.abs((-.56*u-.45*v+.695*n)/(Math.hypot(u,v,n)||1)));
        const color=mode==='lens'?[16+82*light,103+126*light,113+89*light]:
            [63+140*light,77+147*light,112+138*light];
        return {a,b,c,z:a.z+b.z+c.z,color};
    }).sort((a,b)=>b.z-a.z);
    const heat=mm=>{
        const t=Math.min(1,mm/range);
        return 'rgb('+(36+t*219)+','+(130+t*92)+','+(179-t*122)+')';
    };
    // Use real deformations at the same scale in both views. Only the
    // distance colour range changes by sheet. Keep mesh edges legible.
    ctx.lineJoin='round';
    for(const {a,b,c,color} of faces){
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.closePath();
        ctx.fillStyle=mode==='gap'?heat((a.gap+b.gap+c.gap)/3):'rgb('+color.join(',')+')';
        ctx.fill();ctx.lineWidth=1.8;ctx.strokeStyle=ctx.fillStyle;ctx.stroke();
        ctx.lineWidth=1.35;ctx.strokeStyle='rgba(6,22,27,.28)';ctx.stroke();
    }
    for(const p of points.slice(0,cols)){
        ctx.beginPath();ctx.arc(p.x,p.y,7.7,0,Math.PI*2);
        ctx.fillStyle='#ffdf44';ctx.fill();ctx.lineWidth=3.1;ctx.strokeStyle='#18200e';ctx.stroke();
    }
    if(mode==='gap'){
        const p=points[row.max];
        ctx.beginPath();ctx.arc(p.x,p.y,12,0,Math.PI*2);
        ctx.strokeStyle='#09171f';ctx.lineWidth=9;ctx.stroke();
        ctx.strokeStyle='white';ctx.lineWidth=4;ctx.stroke();
    }
}

function clothReplay(root){
    const select=root.querySelector('[data-sheet]'),canvas=root.querySelector('canvas');
    const scrub=root.querySelector('[data-scrub]'),orbit=root.querySelector('[data-orbit]');
    const play=root.querySelector('[data-play]'),status=root.querySelector('[data-loading]');
    const peak=root.querySelector('button[data-peak]'),controls=root.querySelector('fieldset');
    const surfaces=[...root.querySelectorAll('[data-surface]')];
    const mean=root.querySelector('[data-mean]'),max=root.querySelector('[data-max]');
    const stamp=root.querySelector('[data-stamp]'),angle=root.querySelector('[data-angle]');
    const ramp=root.querySelector('[data-ramp]'),scale=root.querySelector('[data-scale]');
    const cache=new Map();
    let recording,animation,mode='lens',loadIndex=0;
    const mm=x=>x.toFixed(3)+' mm';
    function draw(){
        if(!recording)return;
        const f=Number(scrub.value),row=recording.samples[f-1];
        paint(canvas,row,+orbit.value,mode,recording.range);
        mean.textContent=mm(row.mean);max.textContent=mm(row.high);
        stamp.textContent=f+' / '+frames;
        angle.textContent=orbit.value+'°';
        scrub.setAttribute('aria-valuetext','Frame '+f+' of '+frames);
        orbit.setAttribute('aria-valuetext',orbit.value+' degrees');
        ramp.hidden=mode!=='gap';
        scale.textContent=recording.range.toFixed(2)+' mm';
        canvas.setAttribute('aria-label',select.selectedOptions[0].textContent+', '+(mode==='gap'?'distance':mode)+
            ' view. Frame '+f+'. Maximum distance '+mm(row.high)+' at vertex '+row.max+'.');
    }
    function stop(){
        cancelAnimationFrame(animation);animation=0;
        play.textContent='Play';
    }
    function choose(){
        stop();
        for(const b of surfaces)b.setAttribute('aria-pressed',String(mode===b.dataset.surface));
        draw();
    }
    for(const b of surfaces)b.addEventListener('click',()=>{mode=b.dataset.surface;choose()});
    play.addEventListener('click',()=>{
        if(animation){stop();return}
        const start=performance.now(),initial=+scrub.value===frames?1:+scrub.value;
        play.textContent='Pause';
        const tick=t=>{
            // Three seconds of playback per second of simulation time.
            const f=Math.min(frames,initial+Math.floor(Math.max(0,t-start)/60));
            if(f!==+scrub.value){scrub.value=f;draw()}
            if(f===frames)stop();else animation=requestAnimationFrame(tick);
        };
        animation=requestAnimationFrame(tick);
    });
    peak.addEventListener('click',()=>{scrub.value=select.selectedOptions[0].dataset.frame;mode='gap';choose()});
    scrub.addEventListener('input',()=>{stop();draw()});
    orbit.addEventListener('input',draw);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
    async function load(){
        stop();recording=null;controls.disabled=true;
        const id=++loadIndex,option=select.selectedOptions[0];
        status.hidden=false;status.textContent='Loading recorded positions…';
        canvas.style.visibility='hidden';
        try{
            let data=cache.get(option.value);
            if(!data){
                const res=await fetch(sitePath('/reports/cloth/sheet-')+Number(option.value)+'.bin');
                if(!res.ok)throw Error('Missing recording');
                data=decode(await res.arrayBuffer(),option);
                cache.set(option.value,data);
            }
            if(loadIndex!==id)return;
            recording=data;scrub.value=option.dataset.frame;
            peak.title='Frame '+option.dataset.frame+', vertex '+option.dataset.vertex;
            draw();
            status.hidden=true;canvas.style.visibility='';controls.disabled=false;
        }catch{
            if(loadIndex!==id)return;
            recording=null;status.textContent='Recording unavailable. Try another sheet or read the table below.';
            mean.textContent=max.textContent=stamp.textContent=angle.textContent='—';
            ramp.hidden=true;
        }
    }
    select.addEventListener('change',load);
    load();
}
for(const root of document.querySelectorAll('[data-cloth]'))clothReplay(root);
