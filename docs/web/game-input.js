// The line connects discrete observations. All dots and numbers are read
// from the two captures, including the health label at each button press.
function mountRun(root){
    const traces=JSON.parse(root.dataset.runLab);
    const find=name=>root.querySelector('[data-run-'+name+']');
    const field=(k,v)=>{find(k).textContent=v};
    const frame=find('frame'),svg=find('plot'),buttons=root.querySelectorAll('[data-run-tab]');
    function mark(type,attrs,caption){
        const el=document.createElementNS('http://www.w3.org/2000/svg',type);
        for(const [name,v] of Object.entries(attrs))el.setAttribute(name,String(v));
        if(caption!=null)el.textContent=caption;
        svg.append(el);
    }
    let tab=0;
    function show(){
        const rows=traces[tab],i=frame.valueAsNumber,[key,p,s,extra]=rows[i];
        const ball=tab===0,commands=tab===1,health=tab===2,swipes=tab===3;
        const title=ball||swipes?'Frame '+key:key==='reset-button'?'Reset':key.charAt(0).toUpperCase()+key.slice(1);
        const reading=([x,y])=>swipes?x+' / '+y.toLocaleString('en-US'):health?x+' / '+y:ball?x.toFixed(5)+', '+y.toFixed(5):x+', '+y;
        const mismatch=ball?Math.hypot(p[0]-s[0],p[1]-s[1]):0;
        field('title',title);
        field('subtitle',['Ball position · X, Y','Command · X, Z','Model / display','Moves left / score'][tab]);
        field('player',reading(p));field('lens',reading(s));
        field('key',['Position difference','Steps from origin','Display check','Moves & score'][tab]);
        field('compare',ball?(mismatch*1000).toFixed(3)+' mm':commands?extra.length-1:
            swipes?(p[0]===s[0]&&p[1]===s[1]?'Match':'Different'):
            p[0]===p[1]&&s[0]===s[1]&&s[0]===p[0]?'Match':'Different');
        field('label',['Occupied tiles','Positions agree','Health state','Glass left'][tab]);
        field('status',commands?(p[0]===s[0]&&p[1]===s[1]?'Yes':'No'):extra);
        field('count',(i+1)+' / '+rows.length);
        field('note',[
            'Move through the recorded frames. Each line joins two observations. The occupied tile count includes every non-empty cell on this map.',
            'Step through button presses. The line shows the saved path after each command. Undo removes a step and redo restores it until a new move replaces it.',
            'Follow the presenter from full health to zero and back. Each dot pairs the model with the value shown on screen.',
            'Follow the moves remaining at each recorded frame. A swap spends one move. The score can keep rising while pieces fall. The round ends with glass still on the board.'
        ][tab]);
        find('prev').disabled=i===0;find('next').disabled=i===rows.length-1;
        frame.setAttribute('aria-valuetext',title+', Unity '+reading(p)+', Simulator '+reading(s));
        svg.replaceChildren();
        svg.setAttribute('aria-label',title+'. Unity '+reading(p)+'. Simulator '+reading(s));
        const position=(v,j)=>ball?[v[0],v[1]]:commands?v:[swipes?rows[j][0]:j,v[0]];
        const [x0,x1,y0,y1]=ball?[0,12,-4,14]:commands?[-1,3,-2,2]:swipes?[0,1000,0,10]:[0,rows.length-1,0,100];
        const mx=x=>38+(x-x0)*249/(x1-x0),my=y=>193-(y-y0)*167/(y1-y0);
        const xy=([x,y])=>[mx(x),my(y)];
        const path=(points,klass)=>mark('polyline',{points:points.map(d=>xy(d).join(',')).join(' '),class:klass});
        const dot=(d,r,klass)=>{const [cx,cy]=xy(d);mark('circle',{cx,cy,r,class:klass})};
        const step=ball?3:commands?1:swipes?2:25;
        for(let y=y0;y<=y1;y+=step){
            mark('line',{x1:38,x2:287,y1:my(y),y2:my(y)});
            mark('text',{x:28,y:my(y)+4,'text-anchor':'end'},y);
        }
        for(let x=x0;x<=x1;x+=ball?3:commands?1:swipes?200:5){
            mark('line',{x1:mx(x),x2:mx(x),y1:26,y2:193});
            mark('text',{x:mx(x),y:212,'text-anchor':'middle'},x);
        }
        const trail=rows.map((r,j)=>position(r[1],j));
        if(commands){
            path(extra,'run-live');
            for(const d of extra)dot(d,3.1,'run-step');
            dot(extra[0],5,'run-start');
        }else{
            path(trail,'run-full');
            path(trail.slice(0,i+1),'run-live');
            trail.forEach((d,j)=>dot(d,2,j<=i?'run-step':'run-pending'));
        }
        dot(position(p,i),8,'run-unity');
        dot(position(s,i),4,'run-sim');
    }
    function select(next){
        tab=next;
        for(const b of buttons)b.setAttribute('aria-pressed',String(+b.dataset.runTab===tab));
        frame.max=traces[tab].length-1;
        frame.value=[12,10,16,5][tab];
        show();
    }
    for(const b of buttons)b.addEventListener('click',()=>select(+b.dataset.runTab));
    frame.addEventListener('input',show);
    find('prev').addEventListener('click',()=>{frame.stepDown();show()});
    find('next').addEventListener('click',()=>{frame.stepUp();show()});
    select(+root.querySelector('[data-run-tab][aria-pressed="true"]').dataset.runTab);
}
for(const root of document.querySelectorAll('[data-run-lab]'))mountRun(root);
