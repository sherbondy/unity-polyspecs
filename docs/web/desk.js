import {polyScene,polyScreenMapping,doc,program,rehearsal} from 'polyspecs:desk';
import {panelInput} from './sky-input.js';
import {panelPaths} from './panel-paths.js';

// The article adapts the display to narrow screens and uses native form
// controls. Every click still hits the game panel through its exported camera.
// Booking rules, sailing labels, page boundaries and selection live in C#.
function mount(panel){
    const el=selector=>panel.querySelector(selector);
    const controls=Object.fromEntries(Array.from(panel.querySelectorAll('[data-desk]'),n=>[n.dataset.desk,n]));
    const rows=Array.from(panel.querySelectorAll('[data-route]'));
    const {passenger,party,watch}=controls;
    const heading=el('[data-heading]'),ticket=el('[data-ticket]'),mood=el('[data-mode]');
    const selected=el('[data-selected]'),message=el('[data-message]'),schedule=el('[data-window]');
    const ctx=el('canvas').getContext('2d'),{color,paths}=panelPaths();
    const set=(node,text)=>{if(node.textContent!==text)node.textContent=text};
    const value=(field,text)=>{if(field.value!==text)field.value=text};
    let s,g,input,session,run,request,previous,drawing,step=0;
    let visible=[];
    function keyboard(callbacks){
        const field=callbacks.layout==='Num'?party:passenger;
        const entry=session={callbacks,field};
        function update(text,a,b){
            value(field,text);
            if(document.activeElement===field)field.setSelectionRange(a,b);
        }
        update(callbacks.text,callbacks.anchor,callbacks.focus);
        return {update,close(){if(entry===session)session=null}};
    }
    function renderChart(){
        const chart=g.chart.paint?.nodes[0]?.parts[0].picture;
        if(!chart||drawing===chart)return;
        drawing=chart;
        ctx.setTransform(2,0,0,2,378,72);
        ctx.clearRect(-189,-36,378,72);
        for(const {paint,path} of paths(chart)){
            ctx.fillStyle=paint;
            ctx.fill(path);
        }
    }
    function render(){
        const score=g['<Score>k__BackingField'];
        panel.dataset.score=score;
        panel.dataset.theme=g.theme.text==='Night'?'light':'dark';
        const ink=e=>color(e.node.label.color);
        const paint=e=>color(e.node.parts[0].color);
        const css=(name,c)=>panel.style.setProperty('--desk-'+name,c);
        css('bg',paint(g.root));css('plate',paint(g.root.children.find(e=>e.name==='Order')));
        css('ink',ink(g.ticket));css('muted',ink(g.heading));
        css('button',paint(g.theme));css('label',ink(g.theme));
        css('accent',paint(g.root.children.find(e=>e.classes.has('signal'))));
        set(heading,g.heading.text);set(ticket,g.ticket.text);
        set(selected,g.selected.text);set(message,g.message.text);
        message.style.color=ink(g.message);
        for(const key of ['earlier','later','board','reset','theme']){
            const button=controls[key],target=g[key];
            set(button,target.text);
            button.disabled=!!run||!target.enabled;
            if(key==='board'){button.style.background=paint(target);button.style.color=ink(target)}
        }
        for(const key of ['passenger','party']){
            const field=controls[key],target=g[key];
            field.disabled=!!run||!target.enabled;
            field.style.background=paint(target);
            if(!session||session.field!==field)value(field,target.text);
        }
        visible=g.routes.children.filter(row=>{
            const top=row.row.top-g.routes.body.p.y;
            return top>=-.1&&top<g.routes.bounds.height-.1;
        });
        const first=visible[0]?.row.index??0;
        set(schedule,(first+1)+'–'+(first+visible.length)+' / '+g.routes.list.itemsSource.length);
        rows.forEach((item,i)=>{
            const row=visible[i];
            item.hidden=!row;
            if(!row)return;
            const [time,...name]=row.text.trim().split(/\s+/);
            set(item.firstElementChild,time);set(item.lastElementChild,name.join(' '));
            item.setAttribute('aria-pressed',String(!!row.row.selected));
            item.style.color=ink(row);item.style.background=paint(row);
            item.disabled=!!run||!g.routes.enabled;
        });
        renderChart();
    }
    function tick(n=1){for(let i=0;i<n;++i)s.tick(1/60)}
    function tap(e){
        if(!e||run||!e.enabled)return;
        const rect=s.call('UIElements.VisualElement','get_worldBound',e,[]);
        for(const held of [false,true,false]){
            input.point(2,rect.x+rect.width*.5,rect.y+rect.height*.5,held);
            tick();
        }
        input.cancel(2);tick(17);render();
    }
    function finish(field){
        if(!session||session.field!==field)return;
        session.callbacks.submit();tick(2);render();
    }
    for(const field of [passenger,party]){
        field.addEventListener('focus',()=>tap(g[field.dataset.desk]));
        field.addEventListener('input',()=>{
            if(!session||field!==session.field)return;
            session.callbacks.change(field.value,field.selectionStart,field.selectionEnd);
            tick();render();
        });
        field.addEventListener('blur',()=>finish(field));
        field.addEventListener('keydown',event=>{
            if(event.key==='Enter'&&!event.isComposing){
                event.preventDefault();
                field.blur();
                if(field===passenger&&party.disabled===false)party.focus({preventScroll:true});
            }
        });
    }
    for(const key of ['earlier','later','reset','theme','board'])
        controls[key].addEventListener('click',()=>tap(g[key]));
    rows.forEach((item,i)=>item.addEventListener('click',()=>tap(visible[i])));
    function start(demo,completed=false){
        cancelAnimationFrame(request);session=null;drawing=null;step=0;
        s=polyScene(structuredClone(doc),program,{keyboard});
        g=s.find('Ferry Desk').scripts[0];
        input=panelInput(s,polyScreenMapping,1080,660);
        run=demo?rehearsal(line=>{
            if(line.endsWith('restart PASS'))run=null;
        }):null;
        panel.dataset.phase=demo?'replay':completed?'passed':'ready';
        set(watch,demo?'Stop test run':completed?'Watch again':'Watch test run');
        set(mood,demo?'Replaying simulator input':completed?'Three passes and reset verified':'Play here');
        if(demo){
            previous=performance.now();
            request=requestAnimationFrame(advance);
        }else tick(20);
        if(!demo)render();
    }
    function advance(now){
        if(!run)return;
        if(now-previous>=50){
            previous=now;
            try{
                run(s,input.submit);tick();render();
                if(!run){start(false,true);return}
                if(++step>270)throw Error('Incomplete input replay');
            }catch(error){
                start(false);set(mood,'Test interrupted. Try again.');
                console.error(error);return;
            }
        }
        request=requestAnimationFrame(advance);
    }
    watch.addEventListener('click',()=>start(!run));
    start(false);
}
const panel=document.querySelector('[data-ferry-desk]');
if(panel)mount(panel);
