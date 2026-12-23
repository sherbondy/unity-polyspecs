import {sitePath} from './site-path.js';
const root=document.querySelector('[data-volume-lab]');
async function load(){
    const $=q=>root.querySelector(q);
    const response=await fetch(sitePath('/reports/volume-colors.json'));
    if(!response.ok)throw Error('Missing samples');
    const data=await response.json();
    const profile=$('[data-profile]'),step=$('[data-effect]'),offset=$('[data-grade-point]'),peak=$('[data-peak-point]');
    const grid=$('[data-swatches]'),cells=[],modes=[...root.querySelectorAll('[data-grade-pair]')];
    const values=[...root.querySelectorAll('.color-comparison output')];
    const readout=$('[data-readout]'),legend=$('[data-legend]');
    let mode='input',selected=9;
    const color=a=>'rgb('+a.join(' ')+')';
    const position=index=>(3-Math.floor(index/6))*6+index%6;
    function render(){
        const row=data[profile.value],s=Number(step.value),tap=Number(offset.value);
        const before=row.unity[0],unity=row.unity[s],lens=row.simulator[s];
        for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.gradePair===mode));
        const label=mode==='unity'?'Unity on the left · Simulator on the right':mode==='input'?'Unfiltered on the left · Simulator on the right':'Absolute RGB differences at 40× brightness';
        legend.textContent=label;
        let largest=0,best=0;
        for(let i=0;i<unity.length;i++){
            const diff=Math.abs(unity[i]-lens[i]);
            if(diff>largest){largest=diff;best=Math.floor(i/3)}
        }
        peak.disabled=largest===0;
        peak.textContent=largest?'Find peak · '+largest+' / 255':'All 72 points match';
        peak.onclick=()=>{
            selected=position(Math.floor(best/3));
            offset.value=String(best%3);
            render();cells[selected].focus({preventScroll:true});
        };
        for(let i=0;i<24;i++){
            const b=cells[i],j=position(i)*3+tap;
            const [x,y]=row.points[j];
            const rgb=[before,unity,lens].map(a=>a.slice(j*3,j*3+3));
            const delta=rgb[1].map((v,c)=>Math.abs(v-rgb[2][c]));
            const a=rgb[mode==='input'?0:1],z=rgb[2],checked=selected===i;
            b.style.background=mode==='error'?color(delta.map(v=>Math.min(255,v*40))):
                'linear-gradient(115deg,'+color(a)+' 49.5%,'+color(z)+' 50.5%)';
            b.setAttribute('aria-label','Pixel '+x+', '+y+'. Unity '+rgb[1].join(', ')+'. Simulator '+z.join(', '));
            b.setAttribute('aria-checked',String(checked));
            b.tabIndex=checked?0:-1;
            if(checked){
                values.forEach((out,k)=>{
                    out.textContent=rgb[k].join(' ');
                    out.parentElement.querySelector('i').style.backgroundColor=color(rgb[k]);
                });
                readout.textContent='Pixel ('+x+', '+y+') · RGB error '+delta.join(' ');
            }
        }
    }
    for(let i=0;i<24;i++){
        const b=document.createElement('button');
        b.type='button';b.setAttribute('role','radio');
        b.onclick=()=>{selected=i;render()};
        b.onkeydown=e=>{
            const x=i%6,delta={ArrowRight:x<5?1:0,ArrowLeft:x>0?-1:0,
                ArrowDown:i<18?6:0,ArrowUp:i>=6?-6:0,Home:-i,End:23-i}[e.key];
            if(delta===undefined)return;
            e.preventDefault();
            selected=i+delta;render();cells[selected].focus();
        };
        grid.appendChild(b);cells.push(b);
    }
    for(const node of [profile,step,offset])node.onchange=render;
    for(const button of modes)button.onclick=()=>{mode=button.dataset.gradePair;render()};
    render();
    root.dataset.ready='1';
}
if(root)load().catch(()=>{
    root.querySelector('[data-legend]').textContent='Unable to load measurements. Use the linked reports below.';
    for(const el of root.querySelectorAll('button,select'))el.disabled=true;
});
