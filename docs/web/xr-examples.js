import {sitePath} from './site-path.js';
// Recorded stimuli from the signed Lens. Never synthesize intermediate
// positions, and never join a hand change or a jump to the next object.
function show(root){
    const data=JSON.parse(root.dataset.xrLab);
    const ui=name=>root.querySelector('[data-xr-'+name+']');
    const source=ui('selected'),plane=ui('plane'),step=ui('step'),map=ui('map');
    const prev=ui('prev'),next=ui('next');
    const mode={top:[2,4,'Right','Forward'],front:[2,3,'Right','Up'],side:[4,3,'Forward','Up']};
    const hands=[{id:1,title:'Left',ink:'#9fd3ff'},{id:2,title:'Right',ink:'#ffea75'}];
    const create=(tag,attrs={},label)=>{
        const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
        for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value);
        if(label!==undefined)item.textContent=label;
        map.append(item);
        return item;
    };
    const text=(x,y,value,attrs={})=>create('text',{x,y,fill:'#b4c1d8','font-size':16,...attrs},value);
    let run;
    function draw(){
        const check=run.results[step.valueAsNumber-1],rows=run.input;
        const [u,v,horizontal,vertical]=mode[plane.value];
        // Maintain a common scale on the two axes so circles remain round.
        const axis=i=>{
            const values=rows.map(r=>r[i]);
            return [Math.min(...values),Math.max(...values)];
        };
        const [x0,x1]=axis(u),[y0,y1]=axis(v);
        const scale=Math.min(364/Math.max(150,x1-x0),150/Math.max(140,y1-y0));
        const x=n=>220+(n-(x0+x1)/2)*scale;
        const y=n=>123-(n-(y0+y1)/2)*scale;
        const pos=r=>[x(r[u]),y(r[v])];
        const space=[10,20,50,100,200,500,1000,2000].find(n=>n*scale>=38)||5000;
        const grid=(x1,y1,x2,y2,k)=>create('line',{x1,y1,x2,y2,stroke:k?'#1e293f':'#43516a'});
        map.replaceChildren();
        const cx=(x0+x1)/2,cy=(y0+y1)/2;
        for(let col=Math.floor((cx-220/scale)/space)+1;x(col*space)<440;col++)
            grid(x(col*space),0,x(col*space),252,col);
        for(let line=Math.floor((cy-136/scale)/space)+1;y(line*space)>0;line++)
            grid(0,y(line*space),440,y(line*space),line);
        text(14,24,'↑ '+vertical);
        text(426,24,horizontal+' →',{'text-anchor':'end'});
        text(14,237,'Grid '+space/10+' cm');
        text(426,237,'Frame '+check.at,{'text-anchor':'end'});
        const timing=run.frames+' frames · '+run.mb+' MB · '+run.rate+' fps';
        ui('values').replaceChildren();
        for(const {id,title,ink} of hands){
            const seen=rows.filter(r=>r[1]===id&&r[0]<=check.at);
            if(!seen.length)continue;
            const path=seen.map((row,i)=>{
                const prev=seen[i-1];
                const jump=!prev||row[0]-prev[0]>1||Math.hypot(...row.slice(2,5).map((n,k)=>n-prev[k+2]))>140;
                return (jump?'M':'L')+pos(row).map(n=>n.toFixed(2)).join(' ');
            }).join(' ');
            create('path',{d:path,stroke:ink,'stroke-width':3,'stroke-linejoin':'round',fill:'none',opacity:'.68'});
            const last=seen.at(-1),[sx,sy]=pos(seen[0]),[px,py]=pos(last);
            create('circle',{cx:sx,cy:sy,r:3,fill:ink,opacity:'.65'});
            const dot={stroke:ink,fill:last[5]?ink:'#0d1220','stroke-width':3};
            if(id===1)create('circle',{...dot,cx:px,cy:py,r:8});
            else create('path',{...dot,d:'M'+px+' '+(py-10)+'l10 10 -10 10 -10 -10Z'});
            const value=document.createElement('div');
            const still=last[0]<check.at?' at frame '+last[0]:'';
            const roll=last[6]?' · '+last[6]+'°':'';
            const cm=last.slice(2,5).map(n=>(n/10).toFixed(1)).join(', ');
            value.textContent=title+' '+(last[5]?'pinched':'open')+still+' · ('+cm+') cm'+roll;
            value.style.color=ink;
            ui('values').append(value);
        }
        ui('title').textContent=check.label;
        ui('index').textContent='Check '+check.order+' of '+run.checks;
        const fmt=n=>typeof n==='number'?String(Number(n.toPrecision(5))):n;
        const v0=check.value;
        const kind=Array.isArray(v0)?check.label==='aim'?'Direction':'Unity position':'Recorded value';
        ui('result').textContent=kind+' · '+(Array.isArray(v0)?v0.map(fmt).join(', '):fmt(v0));
        ui('stats').textContent=timing;
        ui('proof').href=sitePath('/reports/station')+run.id+'.json';
        prev.disabled=check.order===1;
        next.disabled=check.order===run.checks;
        map.setAttribute('aria-label',run.name+' · '+check.label+' · '+ui('values').textContent);
        step.setAttribute('aria-valuetext',ui('index').textContent+' · '+check.label);
    }
    function choose(){
        run=data.find(r=>r.id===source.value);
        step.max=run.checks;
        step.value=run.initial+1;
        plane.value=run.plane;
        draw();
    }
    source.addEventListener('change',choose);
    plane.addEventListener('change',draw);
    step.addEventListener('input',draw);
    prev.addEventListener('click',()=>{step.stepDown();draw()});
    next.addEventListener('click',()=>{step.stepUp();draw()});
    choose();
}
document.querySelectorAll('[data-xr-lab]').forEach(show);
