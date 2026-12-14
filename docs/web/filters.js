const root=document.querySelector('[data-color-grid]');
async function load(){
    const find=query=>root.querySelector(query);
    const grade=find('[data-grade]'),frame=find('[data-frame]');
    const response=await fetch('/reports/renderer-colors.json');
    if(!response.ok)throw Error('Color data unavailable');
    const trials=await response.json();
    const grid=find('[data-swatches]'),planes=[...root.querySelectorAll('[data-plane]')];
    const samples=[...root.querySelectorAll('.color-comparison div')];
    const tiles=[];
    let selected=8,mode=2;
    const hex=rgb=>'#'+rgb.map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
    const triplet=(row,i)=>row.slice(i*3,i*3+3);
    const gap=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
    const id=i=>18-6*Math.floor(i/6)+i%6; // First row in texture memory is the bottom row.
    function paint(){
        const key=grade.value,phase=Number(frame.value);
        const {unity,simulator}=trials[key];
        const rows=[trials.palette.unity[0],unity[phase],simulator[phase]];
        for(const [i,tile] of tiles.entries()){
            const color=triplet(rows[mode],id(i));
            tile.style.backgroundColor=hex(color);
            tile.tabIndex=i===selected?0:-1;
            tile.setAttribute('aria-checked',String(i===selected));
            tile.setAttribute('aria-label','Swatch '+(i+1)+', RGB '+color.join(', '));
        }
        planes.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===mode)));
        const colors=rows.map(row=>triplet(row,id(selected)));
        for(const [i,block] of samples.entries()){
            const text=hex(colors[i]);
            block.querySelector('i').style.backgroundColor=text;
            block.querySelector('output').textContent=colors[i].join(' ');
            block.title=text;
        }
        const show=key.endsWith('dial')?'Strength '+['0.21','0.82','1.00'][phase]:
            key==='palettebypass'?(phase===1?'Effect off':'Effect on'):
            key==='palettedouble'?'Strength 0.62 × 2':
            key==='palette'?'No color change':key==='palettegreen'?'Green only':'Strength 0.62';
        find('[data-setting]').textContent=show;
        find('[data-peak]').textContent='Frame max Δ '+gap(rows[1],rows[2])+' / 255';
        find('[data-swatch]').textContent='Swatch '+(selected+1)+' · RGB Δ '+gap(colors[1],colors[2]);
        find('[data-proof]').href='/reports/urp-'+key+'.json';
    }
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
    grade.addEventListener('change',paint);
    frame.addEventListener('change',paint);
    paint();
}
if(root)load().catch(()=>{
    root.querySelector('[data-setting]').textContent='Open the report to view the measurements.';
});
