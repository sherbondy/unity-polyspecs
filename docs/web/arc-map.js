import {sitePath} from './site-path.js';
const root=document.querySelector('[data-arc-map]');
const elm=what=>root.querySelector('[data-arc-'+what+']');
const caption=elm('caption');
const slider=root.querySelector('input');
const svg='http://www.w3.org/2000/svg';
const count=320;

function read(value){
    const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
    const data=new DataView(bytes.buffer);
    let offset=0;
    function number(){
        const n=data.getFloat32(offset,true);
        if(!Number.isFinite(n))throw Error('Invalid measurement');
        offset+=4;
        return n;
    }
    const rows=Array.from({length:count},(_,index)=>{
        if(number()!==index+1)throw Error('Invalid frame number');
        const active=number(),contacts=number(),size=number();
        if(size!==(index<181?8:9))throw Error('Unexpected number of bodies');
        const bodies=Array.from({length:size},()=>[number(),number(),number(),number()]);
        return {active,contacts,bodies};
    });
    if(offset!==bytes.length)throw Error('Trailing samples');
    return rows;
}
const point=([x,y])=>[122+11*x,221-11*y];
const px=n=>n.toFixed(3);

function shape(tag,props){
    const element=document.createElementNS(svg,tag);
    for(const [k,v] of Object.entries(props))element.setAttribute(k,v);
    return element;
}
function update(rows,index){
    const row=rows[index],marks=elm('mark'),fixed=elm('bodies');
    marks.replaceChildren();
    fixed.replaceChildren();
    for(const [j,p]of row.lens.entries()){
        const [x,y]=point(p);
        if(j>=7){
            const [a,b]=point(row.unity[j]);
            marks.append(shape('circle',{cx:a,cy:b,r:6,fill:'none',stroke:'#fafcfc','stroke-width':1.75}),
                shape('circle',{cx:x,cy:y,r:3.6,fill:j===7?'#72ebd4':'#ffbf82'}));
        }else if(j===4||j===5){
            fixed.append(shape('line',{x1:x-11*p[2],x2:x+11*p[2],y1:y+11*p[3],y2:y-11*p[3],
                stroke:row.active?'#ffe887':'#dce9ec','stroke-width':4,'stroke-linecap':'round'}));
        }else if(j!==2){
            fixed.append(shape('path',{d:'M'+(x-5)+' '+y+'h10 M'+x+' '+(y-5)+'v10',stroke:'#9ca9b4','stroke-width':2.4,'stroke-linecap':'round'}));
        }
    }
    root.querySelectorAll('[data-arc-trace]').forEach((path,n)=>{
        let d='';
        for(let i=Math.max(0,index-55);i<=index;i++){
            const pt=rows[i].lens[7+n];
            if(pt)d+=(d?' L':'M')+point(pt).map(px).join(' ');
        }
        path.setAttribute('d',d);
    });
    const frame=String(index+1)+' / '+count;
    elm('frame').textContent=frame;
    elm('delta').textContent=row.gap.toFixed(3)+' µm';
    elm('hits').textContent=String(row.contacts);
    elm('held').textContent=row.active?'Pressed':'Released';
    elm('ms').textContent=index?(row.elapsed/1000).toFixed(2)+' ms':'Start';
    elm('ms').classList.toggle('arc-late',row.elapsed>1e6/30);
    slider.setAttribute('aria-valuetext','Frame '+(index+1)+' of '+count+', '+row.contacts+
        ' contacts, '+row.gap.toFixed(3)+' micrometres maximum position difference');
}
async function data(file){
    const response=await fetch(sitePath('/reports/')+file+'.json');
    if(!response.ok)throw Error('Missing sample');
    return response.json();
}
async function load(){
    const [ref,report]=await Promise.all([data('pinball-reference'),data('pinball')]);
    const control=read(ref.samples),simulation=read(report.comparison.samples),t=report.comparison.microseconds;
    if(!report.signatureVerified||report.unity!==ref.unity||report.label!=='pinball'||t.length!==count-1||
        !t.every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Mismatched replay');
    const rows=simulation.map(({active,contacts,bodies},i)=>{
        const src=control[i],unity=src.bodies;
        if(active!==src.active||contacts!==src.contacts)throw Error('Mismatched input or contacts');
        const gap=Math.max(...bodies.map(([x,y],j)=>Math.hypot(x-unity[j][0],y-unity[j][1])*1e6));
        return {active,contacts,unity,gap,lens:bodies,elapsed:i?t[i-1]:0};
    });
    function seek(n){
        slider.value=String(n);
        update(rows,n-1);
    }
    for(const button of root.querySelectorAll('[data-arc-jump]')){
        const value=button.dataset.arcJump;
        const key=value==='error'?'gap':'elapsed';
        const position=Number(value)||1+rows.reduce((j,r,i)=>r[key]>rows[j][key]?i:j,0);
        button.disabled=false;
        button.addEventListener('click',()=>seek(position));
    }
    slider.disabled=false;
    slider.addEventListener('input',()=>update(rows,Number(slider.value)-1));
    caption.textContent='Rings mark Unity positions. Dots and trails show Lens positions. The gap compares every body in the selected frame. Amber times exceed the 30 fps budget.';
    seek(Number(slider.value));
}
load().catch(()=>{caption.textContent='Could not read both recordings. Open the reports below to inspect the measurements.'});
