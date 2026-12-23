import {sitePath} from './site-path.js';
// Read the stored Unity and Simulator samples independently. A column
// selects the same tile in both recordings as the scene state changes.
for(const lab of document.querySelectorAll('[data-pass-reader]')){
    const read=key=>lab.querySelector('[data-pass-'+key+']');
    const cases=JSON.parse(lab.dataset.passReader);
    const feature=read('feature'),phase=read('phase'),strip=read('strip');
    let buttons=[],selected;
    function render(){
        const q=cases[feature.selectedIndex],state=phase.selectedIndex;
        const pixel=(key,i,area=0)=>q[key][(state*q.tiles.length+i)*q.area+area];
        buttons.forEach((b,i)=>{
            b.setAttribute('aria-pressed',String(i===selected));
            const samples=[];
            for(const [row,key] of ['unity','lens'].entries()){
                const center=pixel(key,i);
                const outside=q.area>1?pixel(key,i,1):center;
                const box=b.children[row];
                box.style.backgroundColor=outside;
                box.firstElementChild.style.backgroundColor=center;
                samples.push(center);
            }
            const label=q.tiles[i]+', Unity '+samples[0]+', Simulator '+samples[1];
            b.setAttribute('aria-label',label);
            b.title=label;
        });
        read('sample').textContent=q.tiles[selected];
        for(const key of ['unity','lens'])read(key).textContent=pixel(key,selected).toUpperCase();
        read('title').textContent=(q.area===2?'Depth comparison':'Source color')+' · RGBA8';
        read('exact').textContent=q.exact+' / '+q.count+' exact channel readings';
        read('link').href=sitePath('/reports/')+q.label+'.json';
    }
    function setup(){
        const q=cases[feature.selectedIndex];
        selected=q.area>1?5:1;
        phase.replaceChildren(...q.frames.map((f,i)=>new Option((i+1)+' · '+f,String(i))));
        phase.selectedIndex=q.area>1?0:2;
        strip.dataset.margin=String(q.area===2);
        const labels=document.createElement('div');
        for(const name of ['Unity','Lens']){
            const row=document.createElement('span');
            row.textContent=name;
            labels.append(row);
        }
        const captions=q.area===2?['Off','Never','<','=','≤','>','≠','≥','Always']:q.tiles;
        buttons=q.tiles.map((_,i)=>{
            const b=document.createElement('button');
            b.type='button';
            for(let row=0;row<2;row++){
                const cell=document.createElement('span');
                cell.append(document.createElement('i'));
                b.append(cell);
            }
            const caption=document.createElement('small');
            caption.textContent=captions[i];
            caption.dataset.short=q.area===2?['Off','No','<','=','≤','>','≠','≥','All'][i]:
                ['K','R','G','Y','B','M','C','W'][i];
            b.append(caption);
            b.addEventListener('click',()=>{selected=i;render()});
            b.addEventListener('keydown',e=>{
                if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
                e.preventDefault();
                selected=e.key==='Home'?0:e.key==='End'?buttons.length-1:
                    (i+buttons.length+(e.key==='ArrowRight'?1:-1))%buttons.length;
                render();
                buttons[selected].focus();
            });
            return b;
        });
        strip.replaceChildren(labels,...buttons);
        render();
    }
    feature.addEventListener('change',setup);
    phase.addEventListener('change',render);
    setup();
}
