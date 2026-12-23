import {sitePath} from './site-path.js';
import {intervalView} from './interval-view.js';

function activate(plot){
    const rows=JSON.parse(plot.dataset.series),skip=Number(plot.dataset.start)-1;
    const find=key=>plot.querySelector(key);
    const index=find('[data-index]'),frame=find('[data-ms]'),cost=find('[data-cost]');
    const slider=find('input'),hair=find('.flight-hair');
    const ms=ns=>(ns/1e6).toFixed(2)+' ms';
    function inspect(n){
        const [time,tick]=rows[n-1];
        slider.value=n;
        index.textContent='Interval '+(skip+n);
        frame.textContent=ms(time);
        cost.textContent=ms(tick);
        hair.style.left=(n-.5)*100/rows.length+'%';
        const caption=find('[data-caption]');
        if(caption){
            const step=Math.floor((n-1)/10);
            caption.textContent='Score '+step*7+' / 210 · '+(step%2?'Advanced':'Standard')+
                ((n-1)%10===0?' · Label changed':' · Same label');
        }
        const position=skip?index.textContent+', '+n+' of '+rows.length+' in this selection':n+' of '+rows.length;
        slider.setAttribute('aria-valuetext',position+', frame '+ms(time)+', bridge '+ms(tick)+
            (caption?', '+caption.textContent:''));
    }
    function pointer(event){
        const rect=slider.getBoundingClientRect();
        const n=Math.floor(rows.length*(event.clientX-rect.left)/rect.width)+1;
        inspect(Math.max(1,Math.min(rows.length,n)));
    }
    slider.addEventListener('input',()=>inspect(slider.valueAsNumber));
    slider.addEventListener('pointermove',pointer);
    slider.addEventListener('click',event=>{if(event.detail>0)pointer(event)});
    find('button').addEventListener('click',()=>{
        inspect(Number(plot.dataset.peak));
        slider.focus({preventScroll:true});
    });
    inspect(slider.valueAsNumber);
}

for(const plot of document.querySelectorAll('[data-flight]'))activate(plot);

for(const gallery of document.querySelectorAll('[data-recordings]')){
    const find=key=>gallery.querySelector(key);
    const sets=JSON.parse(find('[data-timing]').textContent);
    const stage=find('[data-stage]'),run=find('[data-run]'),chart=find('[data-chart]');
    const label=find('[data-stage-label]'),link=find('[data-receipt]'),description=find('[data-summary]');
    const data=()=>sets[run.selectedIndex];
    function render(){
        const row=data().rows[stage.selectedIndex];
        const {summary:s,entries,first,report}=row;
        // Only the verified timing values go into the same template used
        // by the static page. Scene names are text, including in options.
        chart.innerHTML=intervalView(row);
        activate(chart.querySelector('[data-flight]'));
        link.href=sitePath('/reports/')+report+'.json';
        const n=entries.length;
        description.textContent='Intervals '+first+'–'+(first+n-1);
        description.setAttribute('aria-label',row.name+', '+s.fps.toFixed(3)+' fps, '+s.missed+' over budget');
    }
    function choices(){
        const text=stage.selectedOptions[0]?.textContent;
        const {rows,name}=data();
        const scenes=name==='PhysicsExamples2D'||name==='Library scenes';
        label.textContent=scenes?'Scene':'Stage';
        find('[data-run-hint]').textContent=data().hint;
        stage.replaceChildren(...rows.map((row,i)=>new Option(row.name,i)));
        stage.selectedIndex=Math.max(0,rows.findIndex(r=>r.name===text));
        render();
    }
    run.addEventListener('change',choices);
    stage.addEventListener('change',render);
    // A browser can restore a previous selection on history navigation.
    if(run.selectedIndex>0)choices();
    else if(stage.selectedIndex>0)render();
}
