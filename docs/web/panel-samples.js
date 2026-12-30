import {sitePath} from './site-path.js';

const viewer=document.querySelector('[data-panel-samples]');
if(viewer)loadColors(viewer).catch(()=>{
    viewer.setAttribute('aria-busy','false');
    viewer.querySelector('[data-sample-summary]').textContent='Measurements unavailable. Reload the page to try again.';
});

async function loadColors(root){
    const find=key=>root.querySelector(key);
    const response=await fetch(sitePath('/reports/panel-samples.json'));
    if(!response.ok)throw Error('Missing panel samples');
    const {runs,columns,lines}=await response.json();
    const run=find('[data-run]'),effect=find('[data-effect]'),next=find('[data-next-pixel]');
    const canvas=find('canvas'),paint=canvas.getContext('2d'),marker=find('.filter-matrix i');
    const buttons=[...root.querySelectorAll('button[data-image]')],outputs=[...root.querySelectorAll('.sample-detail output')];
    const cols=columns.length,rows=lines.length,total=cols*rows,side=canvas.width/cols;
    let images,errors,deltas,pixel=0,mode=1;

    function select(i){
        pixel=i;
        const column=i%cols,row=Math.floor(i/cols);
        marker.style.left=100*column/cols+'%';
        marker.style.top=100*row/rows+'%';
        find('[data-coordinates]').textContent='x '+columns[column]+' · y '+lines[row]+' · '+(deltas[i]?'Δ '+deltas[i]:'Exact');
        outputs.forEach((field,index)=>{
            const [r,g,b,a]=images[index].slice(4*i,4*i+4);
            field.textContent=[r,g,b,a].join(' ');
            field.parentElement.querySelector('i').style.setProperty('--swatch',`rgba(${r},${g},${b},${a/255})`);
        });
    }

    function display(index){
        mode=index;
        buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
        paint.clearRect(0,0,canvas.width,canvas.height);
        for(let i=0;i<total;i++){
            const x=i%cols*side,y=Math.floor(i/cols)*side;
            if(index===2){
                paint.fillStyle=deltas[i]===0?'#252b37':deltas[i]===1?'#91b6ff':'#ffdf55';
            }else{
                const image=images[index],p=4*i;
                paint.fillStyle=`rgba(${image[p]},${image[p+1]},${image[p+2]},${image[p+3]/255})`;
            }
            paint.fillRect(x+1,y+1,side-2,side-2);
        }
        find('[data-sample-summary]').textContent=index===2?'Δ · blue 1 · yellow 2+':'RGBA · 8 bits per channel';
        select(pixel);
    }

    function show(){
        const entry=runs[run.selectedIndex],stage=entry.rows[effect.selectedIndex];
        images=stage.images.map(value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0)));
        if(images.length!==2||images.some(a=>a.length!==4*total))throw Error('Invalid readback');
        deltas=new Uint8Array(total);errors=[];
        for(let i=0;i<total;i++){
            for(let c=4*i;c<4*i+4;c++)deltas[i]=Math.max(deltas[i],Math.abs(images[0][c]-images[1][c]));
            if(deltas[i])errors.push(i);
        }
        const report=find('[data-panel-report]');
        report.href=sitePath(entry.report);report.hidden=false;
        next.disabled=!errors.length;
        find('[data-pixel-count]').textContent=`${total-errors.length} of ${total} points match exactly`;
        pixel=errors.length?deltas.indexOf(Math.max(...deltas)):Math.floor(rows/2)*cols+Math.floor(cols/2);
        display(mode);
    }
    function options(){
        const list=runs[run.selectedIndex].rows;
        effect.replaceChildren(...list.map(({stage},i)=>new Option(stage,i)));
        effect.selectedIndex=Math.max(0,list.findIndex(x=>x.stage===(run.selectedIndex?'Two passes':'Shadow')));
        show();
    }
    run.replaceChildren(...runs.map(({title},i)=>new Option(title,i)));
    run.addEventListener('change',options);
    effect.addEventListener('change',show);
    buttons.forEach((button,i)=>button.addEventListener('click',()=>display(i)));
    next.addEventListener('click',()=>select(errors.find(i=>i>pixel)??errors[0]));
    canvas.addEventListener('click',event=>{
        const box=canvas.getBoundingClientRect();
        const cell=(value,length)=>Math.max(0,Math.min(length-1,Math.floor(value*length)));
        select(cell((event.clientY-box.top)/box.height,rows)*cols+cell((event.clientX-box.left)/box.width,cols));
    });
    canvas.addEventListener('keydown',event=>{
        const col=pixel%cols;
        switch(event.key){
            case 'ArrowRight':if(col<cols-1)select(pixel+1);break;
            case 'ArrowLeft':if(col>0)select(pixel-1);break;
            case 'ArrowDown':if(pixel+cols<total)select(pixel+cols);break;
            case 'ArrowUp':if(pixel>=cols)select(pixel-cols);break;
            case 'Home':select(0);break;
            case 'End':select(total-1);break;
            default:return;
        }
        event.preventDefault();
    });
    options();
    for(const node of [run,effect,...buttons])node.disabled=false;
    root.setAttribute('aria-busy','false');
}
