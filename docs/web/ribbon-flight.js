// Draw captured triangles in the XY plane, with their recorded colors and UVs.
// Only the UV mode introduces a synthetic texture. Never interpolate across steps.
function projection(mesh,width,height){
    return mesh.points.map(([x,y,...p])=>[width*(.5+x/.7),height*.5-(y+.001)*width/.7,...p]);
}
const srgb=Array.from({length:256},(_,i)=>{
    const x=i/255;
    return Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));
});
function paint(image,p,q,r,pattern){
    const {width:w,height:h,data}=image;
    const dx=q[0]-p[0],dy=q[1]-p[1],ex=r[0]-p[0],ey=r[1]-p[1],d=dx*ey-dy*ex;
    if(Math.abs(d)<1e-5)return;
    const x0=Math.max(0,Math.floor(Math.min(p[0],q[0],r[0])));
    const x1=Math.min(w,Math.ceil(Math.max(p[0],q[0],r[0])));
    const y0=Math.max(0,Math.floor(Math.min(p[1],q[1],r[1])));
    const y1=Math.min(h,Math.ceil(Math.max(p[1],q[1],r[1])));
    for(let y=y0;y<y1;y++){
        const v=y+.5-p[1];
        for(let x=x0;x<x1;x++){
            const u=x+.5-p[0],b=(u*ey-v*ex)/d,c=(dx*v-dy*u)/d,a=1-b-c;
            if(a<0||b<0||c<0)continue;
            const i=4*(x+y*w);
            if(pattern){
                const s=a*p[6]+b*q[6]+c*r[6],t=a*p[7]+b*q[7]+c*r[7];
                const checker=(Math.floor(4*s)+Math.floor(2*t))&1;
                data[i]=checker?255:83;
                data[i+1]=checker?230:105;
                data[i+2]=checker?103:222;
                data[i+3]=255;
                continue;
            }
            for(let k=2;k<5;k++)data[i+k-2]=srgb[Math.round(a*p[k]+b*q[k]+c*r[k])];
            data[i+3]=Math.round(a*p[5]+b*q[5]+c*r[5]);
        }
    }
}
function stage(canvas){
    const ctx=canvas.getContext('2d'),{width,height}=canvas;
    const image=ctx.createImageData(width,height);
    return (frame,mode)=>{
        image.data.fill(0);
        const meshes=frame.meshes.map(m=>({points:projection(m,width,height),indices:m.indices}));
        for(const {points,indices} of meshes)for(let i=0;i<indices.length;i+=3)
            paint(image,points[indices[i]],points[indices[i+1]],points[indices[i+2]],mode===2);
        ctx.putImageData(image,0,0);
        if(mode!==1)return;
        ctx.lineJoin='round';
        for(const {points,indices} of meshes){
            ctx.beginPath();
            for(let i=0;i<indices.length;i+=3){
                for(let k=0;k<3;k++){
                    const [x,y]=points[indices[i+k]];
                    if(k)ctx.lineTo(x,y);
                    else ctx.moveTo(x,y);
                }
                ctx.closePath();
            }
            ctx.strokeStyle='#11162c';
            ctx.lineWidth=3.5;
            ctx.stroke();
            ctx.strokeStyle='#ccebf9';
            ctx.lineWidth=1.5;
            ctx.stroke();
            ctx.fillStyle='#fff';
            for(const [x,y] of points){
                ctx.beginPath();
                ctx.arc(x,y,4,0,Math.PI*2);
                ctx.fill();
            }
        }
    };
}
function study(root){
    const get=name=>root.querySelector(name),frames=JSON.parse(get('[data-frames]').textContent);
    const range=get('input'),play=get('[data-play]'),surfaces=root.querySelectorAll('[data-surface]');
    const canvas=get('canvas'),draw=stage(canvas),note=get('[data-note]'),steppers=root.querySelectorAll('[data-step]');
    let current=range.valueAsNumber,mode=0,timer=null;
    function show(index){
        current=index;
        const f=frames[index];
        draw(f,mode);
        range.value=index;
        range.setAttribute('aria-valuetext','Tick '+f.tick+', '+f.title);
        canvas.setAttribute('aria-label','Tick '+f.tick+', '+surfaces[mode].textContent+'. '+f.note);
        get('[data-at]').textContent='Tick '+String(f.tick).padStart(2,'0');
        get('[data-uv]').textContent=f.uv;
        get('[data-empty]').hidden=!!f.vertices;
        get('[data-title]').textContent=f.title;
        get('[data-stats]').textContent=f.particles+' particles · '+f.vertices+' trail vertices';
        note.textContent=f.note;
        for(const btn of steppers)btn.disabled=index+Number(btn.dataset.step)<0||index+Number(btn.dataset.step)>=frames.length;
        for(const btn of surfaces)btn.setAttribute('aria-pressed',Number(btn.dataset.surface)===mode);
    }
    function pause(){
        clearInterval(timer);
        timer=null;
        play.textContent='Play';
        note.setAttribute('aria-live','polite');
    }
    play.addEventListener('click',()=>{
        if(timer!==null)return pause();
        if(current===frames.length-1)show(0);
        play.textContent='Pause';
        note.setAttribute('aria-live','off');
        timer=setInterval(()=>{
            show(current+1);
            if(current===frames.length-1)pause();
        },1400);
    });
    range.addEventListener('input',()=>{pause();show(range.valueAsNumber)});
    for(const btn of steppers)btn.addEventListener('click',()=>{pause();show(current+Number(btn.dataset.step))});
    for(const btn of surfaces)btn.addEventListener('click',()=>{mode=Number(btn.dataset.surface);show(current)});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
    show(current);
}
document.querySelectorAll('[data-trail-study]').forEach(study);
