import {sitePath} from './site-path.js';
function start(root){
    const {items,catalog}=JSON.parse(root.dataset.gameLab),find=key=>root.querySelector('[data-'+key+']');
    const run=find('run'),track=find('track'),frame=find('frame'),map=find('route');
    const reference=find('reference');
    function current(){
        const item=items[run.value];
        if(reference.value!=='player')return item;
        const measured=catalog[run.value];
        if(measured.id!==item.id)throw Error('Mismatched recording');
        return {...item,steps:measured.steps};
    }
    const svg=(tag,attrs)=>{
        const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
        for(const [prop,value] of Object.entries(attrs))el.setAttribute(prop,value);
        map.appendChild(el);
        return el;
    };
    const input=(keys,side)=>{
        if(side&&keys.includes('!'))return 'Space';
        const motion=['w','a','s','d'].findIndex(k=>keys.includes(side?k.toUpperCase():k));
        if(motion!==-1)return ['up','left','down','right'][motion];
        return (side?keys.endsWith('.'):keys.length)?'grip':'open';
    };
    function render(){
        const game=current(),index=frame.value-1,row=game.steps[index];
        const off=Number(track.value)*4;
        const points=game.steps.map((r,i)=>({r,i})).filter(({r})=>r.scene===row.scene&&r.poses[off]);
        const pos=(p,k)=>p.r[k].slice(off+1,off+3);
        const xy=points.flatMap(p=>[pos(p,'unity'),pos(p,'poses')]);
        const bounds=i=>{
            const a=xy.map(p=>p[i]);
            if(!a.length)a.push(0);
            return [Math.min(...a),Math.max(...a)];
        };
        const [x0,x1]=bounds(0),[y0,y1]=bounds(1),scale=Math.min(442/Math.max(.2,x1-x0),198/Math.max(.2,y1-y0));
        const project=([x,y])=>[250+(x-(x0+x1)/2)*scale,123-(y-(y0+y1)/2)*scale];
        map.replaceChildren();
        for(let j=-4;j<=4;j++)svg('path',{d:'M'+(250+j*50)+' 0v246',class:'gl-grid'});
        for(let j=-2;j<=2;j++)svg('path',{d:'M0 '+(123+j*50)+'h500',class:'gl-grid'});
        const selected=points.find(({i})=>i===index);
        for(const k of ['unity','poses']){
            const positions=points.map(p=>project(pos(p,k)));
            const path=positions.map(([x,y],i)=>((i&&points[i-1].i+1===points[i].i)?'L':'M')+x+' '+y).join(' ');
            if(path)svg('path',{d:path,class:'gl-path '+k});
            for(const [j,[cx,cy]] of positions.entries()){
                if(points[j].i===index)continue;
                if(k==='unity')svg('circle',{cx,cy,r:4,class:'gl-dot'});
                else svg('path',{d:`M${cx} ${cy-3}l3 3 -3 3 -3 -3Z`,class:'gl-gem'});
            }
        }
        if(selected){
            const [cx,cy]=project(pos(selected,'unity')),[x,y]=project(pos(selected,'poses'));
            svg('circle',{cx,cy,r:12,class:'gl-dot gl-here'});
            svg('path',{d:`M${x} ${y-8}l8 8 -8 8 -8 -8Z`,class:'gl-gem gl-here'});
        }
        const label=game.watch[track.value];
        map.setAttribute('aria-label',label+' in '+row.scene+(selected?' at frame '+row.frame:' is inactive at this checkpoint'));
        find('outcome').textContent=game.goal;
        find('prev').disabled=index===0;
        find('next').disabled=index===game.steps.length-1;
        find('count').textContent='Step '+(index+1)+' / '+game.steps.length+' · Frame '+row.frame;
        const match=!row.missed.length;
        find('compare').textContent=match?'Within limits':'Off target · '+row.missed.join(', ');
        find('compare').dataset.match=String(match);
        find('inputs').textContent='Left '+input(row.keys,0)+' · Right '+input(row.keys,1);
        find('errors').textContent='Max '+(100*row.position).toFixed(2)+' cm · '+row.angle.toFixed(2)+'°';
        const status=game.id==='merchant'?row.items+' pickups left':game.id==='barrage'?row.bullets+' shots in play':
            game.id==='pitch'?'Score '+row.score+'–'+row.other:'Score '+row.score;
        find('progress').textContent=row.scene+' · '+(selected?status:label+' inactive')+(row.win?' · Won':'');
        const player=reference.value==='player';
        find('accuracy').textContent=reference.selectedOptions[0].dataset.total+' checkpoints within limits';
        find('baseline').textContent=player?'○ Player':'○ Editor';
        find('game-json').href=sitePath('/reports/')+(player?'sequence':game.id)+'.json';
        frame.setAttribute('aria-valuetext',find('count').textContent);
    }
    function select(){
        const game=current();
        track.replaceChildren(...game.watch.map((key,i)=>new Option(key,String(i))));
        if(game.id==='pitch')track.value='2';
        frame.max=game.steps.length;
        frame.value=game.steps.length;
        render();
    }
    reference.addEventListener('change',render);
    run.addEventListener('change',select);
    track.addEventListener('change',render);
    frame.addEventListener('input',render);
    find('prev').addEventListener('click',()=>{frame.stepDown();render()});
    find('next').addEventListener('click',()=>{frame.stepUp();render()});
    select();
}
document.querySelectorAll('[data-game-lab]').forEach(start);
