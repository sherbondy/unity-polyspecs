const mount=async root=>{
    const get=selector=>root.querySelector(selector);
    const output=(name,message)=>{get('[data-'+name+']').textContent=message};
    const track=get('[data-track]'),plane=get('[data-plane]'),range=get('input');
    const back=get('[data-prev]'),next=get('[data-next]'),status=get('[role=status]');
    const plot=get('.fl-plane canvas'),chart=get('.mv-arc canvas');
    const frameCount=240,width=58;
    const response=await fetch(root.dataset.url);
    if(!response.ok)throw Error('Missing recording');
    const data=await response.json();
    if(data.id!==root.dataset.id||data.format!==1)throw Error('Stale recording');
    const raw=Uint8Array.from(atob(data.pairs),c=>c.charCodeAt(0));
    if(raw.length!==2*frameCount*width*4)throw Error('Partial recording');
    const view=new DataView(raw.buffer);
    const [player,lens]=[0,1].map(side=>Array.from({length:frameCount},(_,frame)=>{
        const start=(side*frameCount+frame)*width;
        const row=Array.from({length:width},(_,i)=>view.getFloat32((start+i)*4,true));
        if(row[0]!==frame+1||!row.every(Number.isFinite))throw Error('Bad frame');
        return row;
    }));
    const takeoff=player.findIndex((row,i)=>i>=69&&!row[12]);
    const land=player.findIndex((row,i)=>i>takeoff&&row[12]);
    const arc=player.slice(takeoff,land).map(row=>row[3]);
    const peak=takeoff+arc.indexOf(Math.max(...arc));
    if(takeoff<69||land<=takeoff||peak<=takeoff||peak>=land)throw Error('No jump');
    const cues={start:51,takeoff,peak,land};
    const joint=i=>34+i*3;
    const marks=Array.from({length:8},(_,i)=>joint(i));
    const point=(ctx,p,r,second,color)=>{
        ctx.beginPath();
        if(second){
            ctx.moveTo(p[0],p[1]-r);ctx.lineTo(p[0]+r,p[1]);
            ctx.lineTo(p[0],p[1]+r);ctx.lineTo(p[0]-r,p[1]);ctx.closePath();
            ctx.fillStyle=color;ctx.fill();
        }else{
            ctx.strokeStyle=color;ctx.lineWidth=3;
            ctx.arc(...p,r,0,Math.PI*2);ctx.stroke();
        }
    };
    const path=(ctx,points,color,weight,dashed=false)=>{
        ctx.beginPath();ctx.lineWidth=weight;ctx.strokeStyle=color;
        ctx.setLineDash(dashed?[8,7]:[]);
        for(const [x,y] of points)ctx.lineTo(x,y);
        ctx.stroke();ctx.setLineDash([]);
    };
    function diagram(frame,part,axes){
        const [a,b]=axes,detail=part!==2,fields=detail?marks:[2];
        const bound=axis=>{
            let lo=Infinity,hi=-Infinity;
            for(const run of [player,lens])for(const row of run)for(const field of fields){
                const n=row[field+axis];lo=Math.min(lo,n);hi=Math.max(hi,n);
            }
            return [(lo+hi)/2,Math.max(.01,hi-lo)];
        };
        const [x,w]=bound(a),[y,h]=bound(b);
        const units=Math.min(716/w,436/h);
        const map=(row,at)=>[400+(row[at+a]-x)*units,260-(row[at+b]-y)*units];
        const c=plot.getContext('2d');
        c.clearRect(0,0,800,520);
        const scale=units>300 ? .1 : units>145 ? .25 : units>77 ? .5 : units>28 ? 1 : 2;
        path(c,[[42,475],[42,485],[42+units*scale,485],[42+units*scale,475]],'#b6c8db',2);
        c.font='21px system-ui';c.fillStyle='#bfccde';c.fillText(scale+' m',42,462);
        const line=[[1,0],[0,6,4],[0,7,5]];
        for(const [i,run] of [player,lens].entries()){
            const row=run[frame],color=i?'#73edcb':'#93caff';
            if(detail){
                for(const bones of line)path(c,bones.map(id=>map(row,joint(id))),color+'80',3);
                for(const field of fields)if(field!==part)point(c,map(row,field),i?5:8,!!i,color);
            }else path(c,run.map(r=>map(r,part)),color+'47',4);
            const past=run.slice(detail?Math.max(0,frame-15):0,frame+1);
            path(c,past.map(r=>map(r,part)),color,i?3:5,!!i);
        }
        point(c,map(player[frame],part),16,false,'#b4d9ff');
        point(c,map(lens[frame],part),10,true,'#73edcb');
        output('axis',(detail?'Local ':'World ')+'XYZ'[a]+' · '+'XYZ'[b]);
        output('span',detail?'Trail · '+Math.min(16,frame+1)+' frames':'Route · 4 s');
    }
    function height(frame){
        const c=chart.getContext('2d'),theme=getComputedStyle(root);
        const color=k=>theme.getPropertyValue('--'+k).trim();
        const heights=player.map(r=>r[3]);
        const low=Math.min(...heights),high=Math.max(...heights);
        const pointAt=(row,i)=>[6+i*988/(frameCount-1),72-64*(row[3]-low)/(high-low)];
        c.clearRect(0,0,1000,80);
        const x=pointAt(player[frame],frame)[0];
        c.fillStyle=color('bound');c.fillRect(6,5,x-6,70);
        path(c,player.map(pointAt),color('link'),4);
        path(c,lens.map(pointAt),color('text'),2,true);
        path(c,[[x,0],[x,80]],color('text'),2);
        c.fillStyle=color('text');c.beginPath();c.arc(...pointAt(lens[frame],frame),6,0,2*Math.PI);c.fill();
    }
    function sample(){
        const frame=+range.value-1,row=player[frame],other=lens[frame],id=+track.value;
        const field=id?joint(id-1):2;
        const name=track.selectedOptions[0].textContent;
        const gap=at=>{
            const mm=1000*Math.hypot(...[0,1,2].map(i=>row[at+i]-other[at+i]));
            return mm===0?'0 mm':mm<.01?'< 0.01 mm':mm.toFixed(2)+' mm';
        };
        const grounded=r=>r[12]?'Grounded':'Airborne';
        const axis=plane.value.split('').map(Number);
        output('state',grounded(row)===grounded(other)?grounded(row):'Different');
        output('root',gap(2));output('camera',gap(20));
        output('label',id?name+' gap':'Height');
        output('joint',id?gap(field):(other[3]-lens[29][3]).toFixed(2)+' m');
        diagram(frame,field,axis);height(frame);
        const desc=name+' · '+plane.selectedOptions[0].textContent+' · frame '+(frame+1);
        plot.setAttribute('aria-label',desc+' · '+gap(field)+' separation');
        range.setAttribute('aria-valuetext','Frame '+(frame+1)+' of 240');
        get('output').textContent=(frame+1)+' / 240';
        back.disabled=frame===0;next.disabled=frame===frameCount-1;
        status.textContent='Frame '+(frame+1)+' · Unity '+grounded(row).toLowerCase()+
            ' · Simulator '+grounded(other).toLowerCase()+' · '+name+' gap '+gap(field);
    }
    function move(frame){range.value=frame+1;sample()}
    for(const button of root.querySelectorAll('[data-cue]')){
        button.addEventListener('click',()=>move(cues[button.dataset.cue]));
        button.disabled=false;
    }
    back.addEventListener('click',()=>move(+range.value-2));
    next.addEventListener('click',()=>move(+range.value));
    track.addEventListener('change',()=>{
        plane.value=+track.value?'21':'02';
        plane.disabled=!+track.value;sample();
    });
    for(const control of [range,plane]){
        control.addEventListener('input',sample);control.disabled=false;
    }
    track.disabled=false;
    move(peak);
    const observer=new MutationObserver(sample);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-mode','class']});
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change',sample);
};
for(const root of document.querySelectorAll('[data-movement]'))mount(root).catch(()=>{
    root.querySelector('[role=status]').textContent='Could not load the recording. Reload the guide or open the linked Simulator report.';
});
