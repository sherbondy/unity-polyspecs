import {sitePath} from './site-path.js';
function mountJobsViewer(root){
    const data=JSON.parse(root.dataset.seekLab);
    const el=name=>root.querySelector('[data-seek-'+name+']');
    const source=el('stage'),actor=el('index'),step=el('step'),map=el('map');
    const prev=el('prev'),next=el('next');
    const point=(x,y)=>x.toFixed(1)+', '+y.toFixed(1);
    const choice=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    function draw(){
        const run=data[Number(source.value)-1];
        const [frame,pts,hits]=run.snapshots[Number(step.value)];
        const index=Number(actor.value),selected=pts[index],goal=hits?.[index];
        const all=run.snapshots.flatMap(d=>d[1]);
        const xMin=Math.min(...all.map(p=>p[0])),xMax=Math.max(...all.map(p=>p[0]));
        const zMin=Math.min(...all.map(p=>p[1])),zMax=Math.max(...all.map(p=>p[1]));
        const scale=Math.min(398/(xMax-xMin),264/(zMax-zMin));
        const X=x=>220+(x-(xMax+xMin)/2)*scale;
        const Y=z=>151-(z-(zMax+zMin)/2)*scale;
        const path=(i,j)=>'M'+X(pts[i][0])+' '+Y(pts[i][1])+'L'+X(pts[j][0])+' '+Y(pts[j][1]);
        let svg='';
        for(let x=Math.ceil(xMin/10)*10;x<=xMax;x+=10)svg+='<path class="gl-grid" d="M'+X(x)+' 0v302"/>';
        for(let z=Math.ceil(zMin/10)*10;z<=zMax;z+=10)svg+='<path class="gl-grid" d="M0 '+Y(z)+'h440"/>';
        if(hits){
            for(const [i,j] of hits.entries())if(i!==index)svg+='<path class="seek-edge" d="'+path(i,j)+'"/>';
            svg+='<path class="seek-edge selected" d="'+path(index,goal)+'"/>';
        }
        for(const [i,[x,z]] of pts.entries()){
            const a=i===index||i===goal;
            svg+='<g transform="translate('+X(x)+' '+Y(z)+')" class="seek-'+(i<20?'dot':'gem')+(a?' chosen':'')+'">';
            if(a)svg+='<circle r="10" class="seek-ring"/>';
            svg+=i<20?'<circle r="4.3"/>':'<path d="M0-5 5 0 0 5-5 0Z"/>';
            svg+='</g>';
        }
        map.innerHTML=svg;
        const id='Seeker '+(index+1);
        const dist=hits?choice(selected,pts[goal]).toFixed(2)+' m to target':'Actor positions only';
        el('at').textContent='Frame '+frame+' / '+run.summary.frames;
        el('distance').textContent=dist;
        el('coords').textContent=id+' · '+point(...selected)+' m';
        const {exact,choices,points}=run.summary;
        el('stats').textContent=choices?exact+' / '+choices+' exact matches':points+' positions compared';
        el('proof').href=sitePath('/reports/seek')+run.stage+'.json';
        map.setAttribute('aria-label',run.name+', frame '+frame+'. '+id+' at '+point(...selected)+' metres. '+
            (hits?'Target at '+point(...pts[goal])+' metres. ':'')+dist);
        step.setAttribute('aria-valuetext','Frame '+frame);
        prev.disabled=step.value===step.min;
        next.disabled=step.value===step.max;
    }
    for(const a of [actor,source])a.addEventListener('change',draw);
    step.addEventListener('input',draw);
    prev.addEventListener('click',()=>{step.stepDown();draw()});
    next.addEventListener('click',()=>{step.stepUp();draw()});
    draw();
}
document.querySelectorAll('[data-seek-lab]').forEach(mountJobsViewer);
