const root=document.querySelector('[data-timeline]');
const el=sel=>root.querySelector(sel);
const slider=el('input'),target=el('[data-object]'),view=el('[data-view]');
const canvas=el('canvas'),ctx=canvas.getContext('2d');
const status=el('[role=status]');
function decode({format,source,frames,data}){
    const n=target.options.length;
    const array=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    if(format!==1||source!==root.dataset.source||frames!==Number(slider.max)||
        array.byteLength!==frames*(9+n*8)*4)throw Error('Invalid Timeline');
    const binary=new DataView(array.buffer);
    let offset=0;
    function table(stride){
        return Array.from({length:frames},()=>Array.from({length:stride},()=>{
            const q=binary.getFloat32(offset,true);
            offset+=4;
            if(!Number.isFinite(q))throw Error('Invalid sample');
            return q;
        }));
    }
    const clock=table(9);
    return {clock,tracks:Array.from({length:n},()=>table(8))};
}

function draw(track,idx){
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(w<1||h<1)return;
    const dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);
    canvas.height=Math.round(h*dpr);
    ctx.scale(dpr,dpr);
    const [x,y]=Array.from(view.value,Number);
    // Both paths share the same axes and fixed world scale for the entire take.
    const bounds=k=>{
        const axis=track.flatMap(p=>[p[k],p[k+3]]);
        const low=Math.min(...axis),high=Math.max(...axis);
        return [(low+high)*.5,Math.max(.01,high-low)];
    };
    const [cx,sx]=bounds(x),[cy,sy]=bounds(y);
    const scale=Math.max(.01,Math.min((w-64)/sx,(h-62)/sy));
    const xy=(p,off)=>[w*.5+(p[off+x]-cx)*scale,h*.5-(p[off+y]-cy)*scale];
    const gold='#ffd95c',mint='#78f5d2';
    ctx.lineCap='round';
    for(const off of [0,3]){
        ctx.strokeStyle=off?mint:gold;
        ctx.lineWidth=off?1.75:4;
        for(const end of [track.length,idx+1]){
            ctx.globalAlpha=end===track.length?.19:.87;
            ctx.beginPath();
            for(let j=0;j<end;j++)ctx.lineTo(...xy(track[j],off));
            ctx.stroke();
        }
    }
    ctx.globalAlpha=1;
    ctx.beginPath();ctx.arc(...xy(track[idx],0),8,0,Math.PI*2);
    ctx.lineWidth=2.5;ctx.strokeStyle=gold;ctx.stroke();
    ctx.beginPath();ctx.arc(...xy(track[idx],3),4.25,0,Math.PI*2);
    ctx.fillStyle=mint;ctx.fill();
    const ideal=w*.2/scale;
    const power=10**Math.floor(Math.log10(ideal));
    const bar=power*[5,2,1].find(q=>q*power<=ideal);
    ctx.lineWidth=1.25;ctx.strokeStyle='#aebccc';
    ctx.beginPath();ctx.moveTo(16,h-14);ctx.lineTo(16+scale*bar,h-14);ctx.stroke();
    const metric=bar<.01?[bar*1000,'mm']:bar<1?[bar*100,'cm']:[bar,'m'];
    ctx.fillStyle='#c7d3df';ctx.font='11px system-ui';
    ctx.fillText(Number(metric[0].toPrecision(3))+' '+metric[1],16,h-22);
}

function ruler(selector,values){
    const strip=el(selector);
    strip.replaceChildren();
    let start=0;
    for(let end=1;end<=values.length;end++){
        if(end<values.length&&values[start]===values[end])continue;
        const run=document.createElement('i');
        run.style.flexGrow=String(end-start);
        run.style.opacity=String(values[start]);
        strip.append(run);
        start=end;
    }
}
function distance(x,unit){
    if(!x)return '0'+unit;
    if(x<.001)return '<0.001'+unit;
    return x.toFixed(3)+unit;
}
function show({clock,tracks}){
    const frame=()=>Number(slider.value)-1;
    const selected=()=>tracks[Number(target.value)];
    const back=el('[data-back]'),forward=el('[data-forward]');
    const activity=()=>clock.map(row=>(row[2]>>Number(target.value))&1);
    const nested=clock.map(row=>Number(row[3]===1));
    const signal=clock.findIndex(r=>r[4]!==clock[0][4]);
    const start=nested.indexOf(1);
    const name=()=>target.selectedOptions[0].textContent;
    function render(){
        const i=frame(),track=selected();
        const [main,sub,mask,child,volume,mainB,subB,volumeB,interval]=clock[i];
        const active=((mask>>Number(target.value))&1)!==0;
        back.disabled=i===0;
        forward.disabled=i===clock.length-1;
        el('output').textContent=(i+1)+' / '+clock.length;
        el('[data-distance]').textContent=distance(track[i][6],' mm');
        el('[data-angle]').textContent=distance(track[i][7],'°');
        el('[data-active]').textContent=active?'Active':'Inactive';
        el('[data-clock]').textContent='Director · '+main.toFixed(3)+' s';
        el('[data-sub]').textContent=child===1?sub.toFixed(3)+' s':'Paused';
        el('[data-dt]').textContent=interval.toFixed(2)+' ms';
        root.style.setProperty('--cursor',(i+.5)/clock.length*100+'%');
        const vol=Math.round(volume*100)+'%';
        status.textContent=name()+' · '+(active?'active':'inactive')+' · Volume '+vol+
            (main===mainB&&sub===subB&&volume===volumeB?' · Clocks and volume match.':
            ' · Simulator '+mainB.toFixed(4)+' s, nested '+subB.toFixed(4)+' s, volume '+Math.round(volumeB*100)+'%.');
        slider.setAttribute('aria-valuetext','Frame '+(i+1)+' of '+clock.length+', '+main.toFixed(2)+' seconds');
        draw(track,i);
    }
    function go(i){slider.value=i+1;render()}
    function peak(){
        const track=selected();
        return track.reduce((j,v,i)=>v[6]>track[j][6]?i:j,0);
    }
    function choose(){
        ruler('[data-activity]',activity());
        el('[data-peak]').disabled=!selected()[peak()][6];
        render();
    }
    function jump(id,get){
        const b=el(id);
        b.disabled=get()<0;
        b.onclick=()=>go(get());
    }
    jump('[data-child]',()=>start);
    jump('[data-signal]',()=>signal);
    jump('[data-peak]',peak);
    ruler('[data-nested]',nested);
    ruler('[data-volume]',clock.map(row=>row[4]));
    for(const strip of root.querySelectorAll('.tl-ruler div')){
        strip.onclick=e=>{
            const box=strip.getBoundingClientRect();
            go(Math.floor((e.clientX-box.left)*clock.length/box.width));
        };
    }
    slider.disabled=view.disabled=target.disabled=false;
    back.onclick=()=>go(frame()-1);
    forward.onclick=()=>go(frame()+1);
    slider.oninput=render;
    view.onchange=render;
    target.onchange=choose;
    slider.value=peak()+1;
    choose();
    new ResizeObserver(()=>draw(selected(),frame())).observe(canvas);
}
async function load(){
    const r=await fetch(root.dataset.url);
    if(!r.ok)throw Error('Missing Timeline');
    show(decode(await r.json()));
}
load().catch(()=>{
    status.textContent='Could not load the recording. Open the Timeline report below to check the measurements.';
});
