import {sitePath} from './site-path.js';
const legends={R:'A',G:'B',B:'C',Y:'D'};
const captions=[
    'A fills the surface. Each letter marks one sampled pixel.',
    'A is on the left and B is on the right. Both use the full height.',
    'B fills the upper half. The bottom half belongs to A.',
    'D is in the upper right. Unity measures the viewport from the bottom left.',
    'Camera C covers the center of A and B. Choose Lower depth to move C behind them.',
    'C draws first. A and B cover all its pixels, even though C is still enabled.',
    'A is disabled. B expands to fill the screen.',
    'B switches off and A returns to full screen.'
];
function setup(root){
    const data=JSON.parse(root.dataset.cameraLab);
    const one=s=>root.querySelector(s);
    const all=s=>[...root.querySelectorAll(s)];
    function controls(field,draw){
        const buttons=all('[data-'+field+']');
        function select(button){
            for(const b of buttons)b.setAttribute('aria-pressed',String(button===b));
            draw(Number(button.dataset[field]));
        }
        for(const button of buttons)button.addEventListener('click',()=>select(button));
        select(buttons.find(b=>b.getAttribute('aria-pressed')==='true'));
    }
    controls('layout',i=>{
        for(const board of all('[data-board]')){
            const frame=data[board.dataset.board][i],counts={};
            for(const el of board.children){
                const color=frame[Number(el.dataset.at)];
                const name=legends[color];
                counts[name]=(counts[name]||0)+1;
                el.dataset.color=color;
                el.textContent=name;
            }
            board.setAttribute('aria-label',Object.entries(counts).map(([k,n])=>'Camera '+k+' drew '+n+' pixels').join(', '));
        }
        one('[data-layout-detail]').textContent=captions[i];
    });
    const picker=one('[data-shot]'),results=one('[data-view-errors]');
    function line(tag,text){
        const el=document.createElement(tag);
        el.textContent=text;
        return el;
    }
    const source=one('[data-cameras-source]');
    let frame=2;
    function recording(){
        const shots=data[source.value];
        const ok=shots.filter(s=>s.matched===s.count).length;
        const total=field=>shots.reduce((n,s)=>n+s[field],0);
        one('[data-cameras-ok]').textContent=ok+' / '+shots.length+' scenes within tolerance';
        one('[data-cameras-summary]').textContent='Same selection in '+total('selection')+' of '+total('count')+
            ' views. '+total('matched')+' also meet the pose and lens limits.';
        for(const [i,s] of shots.entries())picker.options[i].textContent=s.name+' · '+s.matched+'/'+s.count;
    }
    function show(){
        const scene=data[source.value][Number(picker.value)];
        results.replaceChildren();
        for(const r of scene.moments[frame]){
            const block=document.createElement('div');
            block.className='cl-view';
            const title=document.createElement('div');
            const result=line('strong',r.matched?'Within tolerance':r.chosen?'Pose or lens differs':'Selection differs');
            result.dataset.match=String(r.matched);
            title.append(line('b',r.name),result);
            const selected=r.unity===r.lens?r.unity:'Unity · '+r.unity+' / Simulator · '+r.lens;
            block.append(title,line('span',selected));
            const bar=document.createElement('dl');
            for(const [field,diff] of [['Position',r.mm+' mm'],['Rotation',r.angle+'°'],[r.optics,String(r.value)+(r.optics==='FOV'?'°':'')],['Clipping',r.clip],['Aspect',r.aspect],['Viewport',r.viewport]]){
                const group=document.createElement('div');
                group.append(line('dt',field),line('dd',diff));
                bar.append(group);
            }
            block.append(bar);
            results.append(block);
        }
        one('[data-camera-data]').href=sitePath('/reports/')+scene.id+'.json';
    }
    recording();
    source.addEventListener('change',()=>{recording();show()});
    picker.addEventListener('change',show);
    controls('moment',i=>{frame=i;show()});
}
document.querySelectorAll('[data-camera-lab]').forEach(setup);
