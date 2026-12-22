const el=document.querySelector('[data-flights]');
const one=s=>el.querySelector(s);
const plot=one('canvas');
const slider=one('input');
const status=one('[role=status]');
const view=one('[data-view]');
const select=one('[data-select]');
const back=one('[data-back]'),forward=one('[data-forward]');
const norm=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const heading=(a,b)=>2*Math.asin(Math.min(1,norm(a,b)*.5))*180/Math.PI;
const mint='#78f5d2',gold='#ffd95c';
function decode({format,frames,agents,source,data}){
    const raw=Uint8Array.from(atob(data),ch=>ch.charCodeAt(0));
    if(source!==el.dataset.source||format!==1||frames!==240||agents!==48||raw.length!==frames*agents*50)
        throw Error('Wrong flight data');
    const bytes=new DataView(raw.buffer);
    let i=0;
    function vector(){
        const v=Array.from({length:3},()=>{const x=bytes.getFloat32(i,true);i+=4;return x});
        if(!v.every(Number.isFinite))throw Error('Invalid point');
        return v;
    }
    const next=()=>({p:vector(),d:vector(),n:bytes.getUint8(i++)});
    return Array.from({length:frames},()=>Array.from({length:agents},()=>[next(),next()]));
}

function display(frames){
    const c=plot.getContext('2d');
    const stats=frames.map(rows=>rows.map(([a,b])=>({gap:norm(a.p,b.p),angle:heading(a.d,b.d)})));
    const views={};
    for(const axes of ['02','01','21']){
        const [x,y]=[...axes].map(Number);
        const limits=[Infinity,Infinity,-Infinity,-Infinity];
        for(const frame of frames)for(const pair of frame)for(const {p} of pair){
            limits[0]=Math.min(limits[0],p[x]);limits[1]=Math.min(limits[1],p[y]);
            limits[2]=Math.max(limits[2],p[x]);limits[3]=Math.max(limits[3],p[y]);
        }
        views[axes]=limits;
    }
    let frame=0,agent=0,points=[];
    const miss=q=>q.gap>.01||q.angle>1;
    const first=stats.findIndex(row=>row.some(miss));
    const split=one('[data-split]');
    if(first>=0){
        frame=first;
        agent=stats[first].findIndex(miss);
        split.disabled=false;
        split.onclick=()=>{
            select.value=stats[first].findIndex(miss);
            slider.value=first+1;
            render();
        };
    }else split.hidden=true;
    select.value=agent;
    slider.value=frame+1;
    slider.disabled=false;
    function render(){
        agent=Number(select.value);
        frame=Number(slider.value)-1;
        back.disabled=frame===0;
        forward.disabled=frame===frames.length-1;
        one('output').textContent=(frame+1)+' / '+frames.length;
        const pair=frames[frame][agent],q=stats[frame][agent];
        const gap=q.gap*1000;
        const matched=stats[frame].filter(x=>x.gap<=.01&&x.angle<=1).length;
        one('[data-met]').textContent=matched+' / '+frames[frame].length;
        one('[data-gap]').textContent=gap>1000?(gap/1000).toFixed(2)+' m':
            gap>0&&gap<.01?'<0.01 mm':gap.toFixed(2)+' mm';
        one('[data-angle]').textContent=q.angle>0&&q.angle<.001?'<0.001°':q.angle.toFixed(3)+'°';
        one('[data-count]').textContent=pair[0].n+' · '+pair[1].n;
        // All views keep their scale fixed while changing frames.
        const canvas=plot.getBoundingClientRect();
        if(!canvas.width||!canvas.height)return;
        const ratio=Math.min(2,window.devicePixelRatio||1);
        const w=canvas.width,h=canvas.height;
        plot.width=Math.round(w*ratio);plot.height=Math.round(h*ratio);
        c.scale(ratio,ratio);
        const [x,y]=Array.from(view.value,Number);
        const [lo,bot,hi,top]=views[view.value];
        const scale=Math.min((w-42)/(hi-lo),(h-42)/(top-bot));
        const project=p=>[(p[x]-(lo+hi)*.5)*scale+w*.5,((top+bot)*.5-p[y])*scale+h*.5];
        function path(coords,color,width=1,alpha=1){
            c.beginPath();
            for(let i=0;i<coords.length;i++){
                const [a,b]=coords[i];
                if(i)c.lineTo(a,b);else c.moveTo(a,b);
            }
            c.strokeStyle=color;c.lineWidth=width;c.globalAlpha=alpha;c.stroke();c.globalAlpha=1;
        }
        function arrow(record,r,color,solid){
            const [mx,my]=project(record.p);
            const a=Math.atan2(-record.d[y],record.d[x]);
            c.save();c.translate(mx,my);c.rotate(a);
            c.beginPath();c.moveTo(r,0);c.lineTo(-r*.7,r*.59);c.lineTo(-r*.36,0);
            c.lineTo(-r*.7,-r*.59);c.closePath();
            c.lineWidth=1.45;
            if(solid){c.fillStyle=color;c.fill()}else{c.strokeStyle=color;c.stroke()}
            c.restore();
        }
        const current=frames[frame];
        for(const record of current){
            if(record===pair)continue;
            arrow(record[0],4,'#b3ae7d',false);
            arrow(record[1],3.6,'#93b6b8',true);
        }
        points=current.map(pair=>project(pair[1].p));
        // Steering uses the preceding frame. Only connect agents that
        // qualified at that step, even if one has crossed the radius since.
        if(frame){
            const prev=frames[frame-1];
            for(let n=0;n<prev.length;n++)if(n!==agent&&norm(prev[n][1].p,prev[agent][1].p)<2.5){
                path([points[agent],points[n]],mint,.86,.6);
                arrow(current[n][1],4.3,mint,true);
            }
        }
        for(const side of [0,1]){
            const flight=frames.map(group=>project(group[agent][side].p));
            const shade=side?mint:gold;
            path(flight,shade,side?1.25:3.5,.22);
            path(flight.slice(0,frame+1),shade,side?1.5:3.75);
        }
        arrow(pair[0],10,gold,false);arrow(pair[1],7,mint,true);
        status.textContent='Agent '+(agent+1)+' · '+(frame/60).toFixed(2)+' s since first sample · '+
            (q.gap<=.01&&q.angle<=1?'Within tolerance':'Outside tolerance');
    }
    slider.oninput=select.onchange=view.onchange=render;
    back.onclick=()=>{slider.stepDown();render()};
    forward.onclick=()=>{slider.stepUp();render()};
    plot.onclick=e=>{
        const p=plot.getBoundingClientRect();
        const d=points.map(([a,b])=>Math.hypot(e.clientX-p.left-a,e.clientY-p.top-b));
        const closest=Math.min(...d);
        if(closest<25){select.value=d.indexOf(closest);render()}
    };
    new ResizeObserver(render).observe(plot);
    render();
}
async function load(){
    const r=await fetch(el.dataset.url);
    if(!r.ok)throw Error('Missing sample');
    display(decode(await r.json()));
}
load().catch(()=>{
    status.textContent='The flight paths could not be loaded. Refresh the page or open the recording below.';
});
