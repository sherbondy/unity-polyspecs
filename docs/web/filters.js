import {sitePath} from './site-path.js';
import './pass-readback.js';
import {unpackRGB} from '../../tools/rgb-rows.mjs';

const root=document.querySelector('[data-color-grid]');
async function load(){
    const find=query=>root.querySelector(query);
    const grade=find('[data-grade]'),frame=find('[data-frame]');
    const response=await fetch(sitePath('/reports/renderer-colors.json'));
    if(!response.ok)throw Error('Color data unavailable');
    const trials=await response.json();
    const grid=find('[data-swatches]'),planes=[...root.querySelectorAll('[data-plane]')];
    const areas=[...root.querySelectorAll('[data-area]')],view=find('[data-pixel-view]');
    const canvas=view.querySelector('canvas'),marker=view.querySelector('i'),context=canvas.getContext('2d');
    const samples=[...root.querySelectorAll('.color-comparison div')];
    const tiles=[];
    let selected=8,mode=2,area='image',x=33,y=40,rows,location;
    const hex=rgb=>'#'+Array.from(rgb,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
    const triplet=(row,i)=>row.slice(i*3,i*3+3);
    const gap=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
    const id=i=>18-6*Math.floor(i/6)+i%6;
    const clamp=(v,max)=>Math.max(0,Math.min(v,max));
    function inspect(){
        const image=location==='image',idx=id(selected)+(location==='edge'?24:0);
        const colors=rows.map(row=>triplet(row,image?96*y+x:idx));
        for(const [i,block] of samples.entries()){
            const text=hex(colors[i]);
            block.querySelector('i').style.backgroundColor=text;
            block.querySelector('output').textContent=colors[i].join(' ');
            block.title=text;
        }
        const position=image?[x,y]:trials[grade.value].points?.[idx];
        let label=image?'Pixel':'Swatch '+(selected+1);
        if(position)label+=' ('+position.join(', ')+')';
        find('[data-swatch]').textContent=label+' · RGB Δ '+gap(colors[1],colors[2]);
        marker.style.left=(x+.5)*100/96+'%';
        marker.style.top=(63.5-y)*100/64+'%';
    }
    function paint(){
        const key=grade.value,phase=Number(frame.value);
        const {unity,simulator,images,peaks}=trials[key];
        location=images?area:'center';
        const image=location==='image';
        view.hidden=!image;
        grid.hidden=image;
        find('[data-areas]').hidden=!images;
        find('.color-help').textContent=image?
            'Select a pixel or move with the arrow keys. Coordinates start at the bottom left.':
            location==='edge'?'One sample per tile, taken along a side, corner or gap.':'One sample at the center of each tile.';
        areas.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.area===location)));
        planes.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===mode)));
        if(image){
            rows=[trials.paletteinput.images.unity[phase],images.unity[phase],images.simulator[phase]].map(data=>unpackRGB(data,96));
            const pixels=context.createImageData(96,64);
            // Unity and the Lens report bottom-up scanlines.
            for(let i=0;i<96*64;i++){
                const j=4*((63-Math.floor(i/96))*96+i%96);
                for(let c=0;c<3;c++)pixels.data[j+c]=rows[mode][3*i+c];
                pixels.data[j+3]=255;
            }
            context.putImageData(pixels,0,0);
        }else{
            rows=[images?trials.paletteinput.unity[phase]:trials.palette.unity[0],unity[phase],simulator[phase]];
            for(const [i,tile] of tiles.entries()){
                const color=triplet(rows[mode],id(i)+(location==='edge'?24:0));
                tile.style.backgroundColor=hex(color);
                tile.tabIndex=i===selected?0:-1;
                tile.setAttribute('aria-checked',String(i===selected));
                tile.setAttribute('aria-label','Swatch '+(i+1)+', RGB '+color.join(', '));
            }
        }
        inspect();
        const show=key==='paletteinput'||key==='palette'?'No color change':
            images||key.endsWith('dial')?'Strength '+['0.21','0.82','1.00'][phase]:
            key==='palettebypass'?(phase===1?'Effect off':'Effect on'):
            key==='palettedouble'?'Strength 0.62 × 2':key==='palettegreen'?'Green only':'Strength 0.62';
        find('[data-setting]').textContent=show;
        const error=images?peaks[phase]:gap(rows[1],rows[2]);
        find('[data-peak]').textContent=(images?'Frame':'Sample')+' max Δ '+error+' / 255';
        find('[data-proof]').href=sitePath('/reports/urp-')+key+'.json';
    }
    function point(e){
        const rect=canvas.getBoundingClientRect();
        x=clamp(Math.floor((e.clientX-rect.left)*96/rect.width),95);
        y=clamp(63-Math.floor((e.clientY-rect.top)*64/rect.height),63);
        inspect();
    }
    canvas.addEventListener('pointerdown',e=>{
        canvas.setPointerCapture(e.pointerId);
        point(e);
    });
    canvas.addEventListener('pointermove',e=>{if(canvas.hasPointerCapture(e.pointerId))point(e)});
    canvas.addEventListener('keydown',e=>{
        const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
        if(!Object.hasOwn(steps,e.key))return;
        e.preventDefault();
        const [dx,dy]=steps[e.key];
        x=clamp(x+dx,95);y=clamp(y+dy,63);
        inspect();
    });
    for(let i=0;i<24;i++){
        const button=document.createElement('button');
        button.type='button';
        button.setAttribute('role','radio');
        button.addEventListener('click',()=>{selected=i;paint()});
        button.addEventListener('keydown',e=>{
            const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-6,ArrowDown:6,Home:-i,End:23-i};
            if(!Object.hasOwn(offsets,e.key))return;
            e.preventDefault();
            selected=(i+offsets[e.key]+24)%24;
            paint();
            tiles[selected].focus();
        });
        grid.append(button);tiles.push(button);
    }
    planes.forEach((button,i)=>button.addEventListener('click',()=>{mode=i;paint()}));
    areas.forEach(button=>button.addEventListener('click',()=>{
        area=button.dataset.area;
        const points=trials[grade.value].points;
        if(area==='image'&&points){
            [x,y]=points[id(selected)+(location==='edge'?24:0)];
        }else if(location==='image')selected=(3-Math.floor(y/16))*6+Math.floor(x/16);
        paint();
    }));
    grade.addEventListener('change',paint);
    frame.addEventListener('change',paint);
    paint();
}
if(root)load().catch(()=>{
    root.querySelector('[data-setting]').textContent='Unable to load measurements. Open the report below.';
});
