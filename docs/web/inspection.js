import {sitePath} from './site-path.js';
import {replayState,replayTotals} from '../usage-evidence.mjs';
import {namespace,namespacePath,memberName,splitCall,qualified,unityReference} from '../symbols.mjs';
const read=async name=>{
    const r=await fetch(sitePath('/reports/')+name+'.json');
    if(!r.ok)throw Error('Report unavailable');
    return r.json();
};
const node=(name,text,style)=>{
    const result=document.createElement(name);
    if(text!=null)result.textContent=text;
    if(style)result.className=style;
    return result;
};
const number=n=>n.toLocaleString('en-US');
const touch=document.querySelector('[data-touch-view]');
if(touch)touchPlayer(touch).catch(()=>{
    touch.querySelector('[data-status]').textContent='Recording unavailable. Reload this guide or open the JSON below.';
});

async function touchPlayer(root){
    const pick=key=>root.querySelector('[data-'+key+']');
    const {frames}=await read('touch-reference');
    const phases=['None','Began','Moved','Ended','Canceled','Stationary'];
    const colors=['#6bedd4','#ffac82','#add1ff','#f9de5a'];
    const svg=(name,attrs,text)=>{
        const elem=document.createElementNS('http://www.w3.org/2000/svg',name);
        for(const [k,v] of Object.entries(attrs))elem.setAttribute(k,v);
        if(text)elem.textContent=text;
        return elem;
    };
    const slider=pick('frame'),sequence=pick('sequence'),back=pick('back'),next=pick('next');
    const story={
        0:'The screen is idle. Press +1 for the first touch.',
        1:'Contact 1 begins. Raw control zero and the primary touch both follow its position.',
        2:'Two move events arrive. The last position and the accumulated displacement appear together.',
        3:'A held touch without motion becomes stationary.',
        4:'Another finger lands. Each drag has its own ID.',
        5:'Both contacts move. Use the IDs to keep each light under its own finger.',
        6:'The first finger lifts. Contact 2 stays down.',
        7:'An ID survives reordering. Contact 2 now appears first in the active list.',
        8:'Contact 3 lands as contact 2 is canceled. Undo the second drag without dropping the new one.',
        9:'Contact 3 ends near its starting point. Check the tap flag below.',
        11:'Down and up arrive together. Enhanced Touch reports Began first. Step forward for Ended.',
        12:'Ended is visible one update after the raw tap, even without new input.',
        14:'Began and Moved share one update. The first position is still visible.',
        15:'The delayed move carries the new position.',
        18:'Two fingers land on the same update.',
        19:'Contact 7 ends and 8 reuses its slot. They have distinct IDs. The two markers nearly overlap.',
        22:'Tap counters can time out even when no contact is active.',
        23:'The cancellation arrives during the first update. Enhanced Touch keeps Began visible.',
        24:'The interrupted press now appears as Canceled.',
        26:'Two quick taps use the same location. Both new IDs appear on this update.',
        27:'Both releases appear one update later.'
    };
    function draw(i){
        const f=frames[i],active=f.active.map(a=>a.values);
        slider.value=i;back.disabled=i===0;next.disabled=i===frames.length-1;
        pick('clock').textContent=`${i+1} / ${frames.length} · ${f.time.toFixed(2)} s`;
        for(const option of sequence.options)if(Number(option.value)<=i)sequence.value=option.value;
        if(i<5)sequence.value='5';
        const dots=pick('positions'),contacts=pick('contacts'),raw=pick('raw');
        dots.replaceChildren();contacts.replaceChildren();raw.replaceChildren();
        pick('status').textContent=story[i]||(active.length?'Step forward to see how the contact list changes.':'No active contacts on this update.');
        active.forEach(values=>{
            const [id,phase,x,y,dx,dy,slot,sx,sy]=values;
            const tap=values[12];
            const color=colors[(id-1)%colors.length],end=phase===3||phase===4;
            const cx=x+32,cy=304-y;
            const group=svg('g',{fill:color});
            group.append(svg('line',{x1:sx+32,y1:304-sy,x2:cx,y2:cy,stroke:color,'stroke-width':3,'stroke-dasharray':'3 5'}));
            const order=active.filter(v=>Math.hypot(x-v[2],y-v[3])<50).map(v=>v[0]).indexOf(id);
            group.append(svg('circle',{cx,cy,r:20+order*7,opacity:.18}),
                svg('circle',{cx,cy,r:10+order*8,fill:end?'#131b2f':color,stroke:color,'stroke-width':2.5,'stroke-dasharray':phase===4?'4 3':'none'}),
                svg('text',{x:cx+(order?-28:22),y:cy+(order?32:-18),'text-anchor':order||x>457?'end':'start'},'#'+id));
            dots.append(group);
            const row=node('div',null,'contact-line');
            const key=node('b','#'+id);key.style.setProperty('--contact',color);
            row.append(key,node('strong',phases[phase]+(tap?' · tap':'')),node('span','Finger '+slot),
                node('code','('+x+', '+y+')'),node('span','Δ '+dx+', '+dy));
            contacts.append(row);
        });
        for(const [j,{values:v}] of f.controls.entries()){
            const label=j?'touch'+(j-1):'Primary';
            const row=node('div',null,'control-row');
            row.append(node('code',label),node('span',v[0]?'#'+v[0]+' · '+phases[v[1]]:'Unused'),node('span',v[6]?'Pressed':'Up'),node('code','('+v[2]+', '+v[3]+')'));
            raw.append(row);
        }
        raw.append(node('p',`${f.events.length} raw events · ${f.changes.length} finger callbacks · ${f.actions.length} action callbacks`));
        for(const {values:[action,phase,id,state,x,y]} of f.actions){
            raw.append(node('div',`${['Value','PassThrough','Button'][action]}  ${['Disabled','Waiting','Started','Performed','Canceled'][phase]}  #${id} ${phases[state]}  (${x}, ${y})`,'action-row'));
        }
    }
    sequence.onchange=()=>draw(Number(sequence.value));
    slider.oninput=()=>draw(slider.valueAsNumber);
    back.onclick=()=>draw(slider.valueAsNumber-1);next.onclick=()=>draw(slider.valueAsNumber+1);
    draw(5);
}

const usage=document.querySelector('[data-usage-view]');
if(usage)usageExplorer(usage).catch(()=>{
    usage.querySelector('[data-range]').textContent='Report unavailable. Try reloading or run the command below.';
});

async function usageExplorer(root){
    const pick=key=>root.querySelector('[data-'+key+']');
    const [corpus,groups,docs,evidence]=await Promise.all([
        read('usage'),read('catalog'),read('unity-links').catch(()=>null),read('bindings67')
    ]);
    const replay=pick('replay'),table=new Map(Object.entries(evidence.survey));
    function matchesReplay(name){
        const row=table.get(name);
        switch(replay.value){
            case 'any':return true;
            case 'bound':return !!row?.[2];
            case 'managed':return !!row?.[4];
            case 'none':return replayState(row)!=='hit';
            default:return replayState(row)===replay.value;
        }
    }
    function proofLine(name){
        const line=node('div',null,'usage-proof');
        const row=table.get(name);
        if(!row)line.textContent='Outside the public survey';
        else if(!row[0])line.textContent='No matching public declaration';
        else{
            const [declared,bound,reached,managed,entered]=row;
            if(bound)line.append(node('span','Binding '+reached+' / '+bound,reached?'ran':null));
            if(managed)line.append(node('span','C# body '+entered+' / '+managed,entered?'ran':null));
            if(!bound&&!managed)line.append(node('span','No build in the recorded set'));
            line.append(node('span',number(declared)+(declared===1?' public overload':' public overloads')));
        }
        return line;
    }
    const sections=new Set(groups.map(([kind])=>namespace(kind)));
    const area=pick('namespace'),browse=pick('browse');
    const list=new Map();
    for(const [kind,slug,methods] of groups)for(const key of methods.split(' '))list.set(kind+'.'+key,namespacePath(namespace(kind))+'#'+slug+'--'+memberName(key));
    const source=pick('source'),query=pick('member'),scope=pick('presence'),back=pick('back'),next=pick('next'),file=pick('file');
    let data,page=0,token=0,current=[],names=new Map();
    const size=12;
    function chooseSource(){
        const index=source.value===''?-1:Number(source.value);
        const rows=index<0?data.samples:[data.samples[index]];
        current=index<0?data.members:data.members.filter(row=>row[3].includes(index));
        pick('scripts').textContent=number(rows.reduce((a,s)=>a+s.files,0));
        pick('errors').textContent=number(rows.reduce((a,s)=>a+s.errors,0));
        const counts=new Map();
        for(const [call] of current){
            const {ns}=names.get(call);
            counts.set(ns,(counts.get(ns)||0)+1);
        }
        const selected=area.value;
        area.replaceChildren(new Option('All namespaces',''));
        for(const ns of [...counts.keys()].sort((a,b)=>a.localeCompare(b,'en')))
            area.add(new Option(ns+' · '+number(counts.get(ns)),ns));
        if(counts.has(selected))area.value=selected;
        reset();
    }
    function draw(){
        const q=query.value.trim().toLowerCase();
        const section=area.value;
        const candidates=section?current.filter(([name])=>names.get(name).ns===section):current;
        const matched=candidates.filter(([name])=>list.has(name));
        pick('members').textContent=number(candidates.length);
        pick('listed').textContent=number(matched.length);
        const sites=rows=>number(rows.reduce((n,row)=>n+row[2],0));
        const whole=source.value===''||data.samples.length===1;
        const totals=replayTotals(candidates.map(([name])=>table.get(name)));
        const parts=[[totals.idle,'compiled only'],[totals.absent,'with no build'],
            [totals.unmatched,'with no matching public declaration'],[totals.outside,'outside the survey']];
        const gaps=parts.filter(([n])=>n).map(([n,label])=>number(n)+' '+label);
        pick('note').textContent=(whole?'Listed names account for '+sites(matched)+' of '+sites(candidates)+' static uses. ':'')+
            number(totals.hit)+' of '+number(candidates.length)+' names observed in signed replays'+
            (gaps.length?' · '+gaps.join(' · '):'')+'. A call can run and still give the wrong result.';
        browse.hidden=!sections.has(section);
        if(browse.hidden)browse.removeAttribute('href');
        else {
            browse.href=sitePath(namespacePath(section));
            browse.textContent='Browse '+section+' ↗';
        }
        const results=candidates.filter(([name])=>(scope.value==='any'||list.has(name)===(scope.value==='listed'))&&matchesReplay(name)&&names.get(name).search.includes(q));
        const start=page*size,stop=Math.min(results.length,start+size);
        pick('range').textContent=results.length===1?'1 matching member':results.length?`Showing ${number(start+1)}–${number(stop)} of ${number(results.length)} matches`:'No matching names. Try a shorter search or clear the filters.';
        pick('page').textContent=results.length?`${page+1} / ${Math.ceil(results.length/size)}`:'';
        back.disabled=page===0;next.disabled=stop>=results.length;
        const fragment=document.createDocumentFragment();
        for(const [name,files,sites,ids] of results.slice(start,stop)){
            const card=node('div',null,'usage-item'),matched=list.has(name);
            const title=node('code',name),status=node(matched?'a':'span',matched?'Listed ↗':'Unlisted');
            if(matched)status.href=sitePath(list.get(name));
            const links=node('div',null,'usage-links');
            links.append(status);
            if(docs){
                const {type,method}=names.get(name);
                const direct=unityReference(docs,type,method);
                const ref=direct||unityReference(docs,type);
                if(ref){
                    const older=['xri26','xri31','urp12'].includes(docs.types[type]?.[0]);
                    const link=node('a',ref[0]==='Unity C# reference'?'Unity source ↗':
                        older?ref[0]+' ↗':direct?'Unity docs ↗':'Unity type ↗');
                    link.title=ref[0]+' · '+qualified(type)+(direct?'.'+method:'');
                    link.href=ref[1];
                    links.append(link);
                }
            }
            const more=node('details');
            more.append(node('summary',`${number(ids.length)} ${ids.length===1?'source':'sources'} · ${number(files)} ${files===1?'file':'files'} · ${number(sites)} ${sites===1?'site':'sites'}`));
            for(const id of ids){
                const sample=data.samples[id];
                const info=node(data===corpus?'a':'span',sample.project);
                if(data===corpus)info.href=`https://github.com/${sample.project}/tree/${sample.sha}`;
                more.append(info);
            }
            card.append(title,links,proofLine(name),more);
            fragment.append(card);
        }
        pick('results').replaceChildren(fragment);
    }
    function reset(){page=0;draw()}
    function set(report){
        data=report;
        source.replaceChildren();
        if(data===corpus)source.add(new Option('All pinned sources',''));
        data.samples.forEach((s,i)=>source.add(new Option(s.project==='local'?'Local project':s.project.replace(/^(?:Unity-Technologies|Pico-Developer)\//,''),i)));
        source.value=data===corpus?'':'0';
        names=new Map(data.members.map(([name])=>{
            const [type,raw]=splitCall(name),method=memberName(raw),ns=namespace(type);
            return [name,{type,method,ns,search:(name+' '+qualified(type)+'.'+method).toLowerCase()}];
        }));
        query.value='';scope.value='any';area.value='';chooseSource();
    }
    const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
    function valid(d){
        if(d?.format!==1||!Array.isArray(d.samples)||!Array.isArray(d.members)||d.samples.length===0||
            d.samples.length>512||d.members.length>50000)return false;
        return d.samples.every(s=>s&&typeof s.project==='string'&&s.project.length<=200&&nonnegative(s.files)&&nonnegative(s.errors)&&s.errors<=s.files)&&
            d.members.every(row=>Array.isArray(row)&&row.length===4&&typeof row[0]==='string'&&row[0].length<=450&&
                nonnegative(row[1])&&nonnegative(row[2])&&Array.isArray(row[3])&&row[3].length<=d.samples.length&&
                row[3].every(i=>nonnegative(i)&&i<d.samples.length));
    }
    file.onchange=async()=>{
        const input=file.files[0],id=++token;
        if(!input)return;
        const notice=pick('file-message');
        try{
            if(input.size>5_000_000)throw Error('File too large');
            const report=JSON.parse(await input.text());
            if(!valid(report))throw Error('Unexpected report');
            if(id!==token)return;
            set(report);
            notice.textContent='Local report open. Restore the public report to clear it.';
        }catch{
            if(id===token)notice.textContent='Choose a usage report generated by tools/usage.py under 5 MB.';
        }
        file.value='';
    };
    pick('default').onclick=()=>{token++;file.value='';set(corpus);pick('file-message').textContent='Public report restored.'};
    source.onchange=chooseSource;area.onchange=scope.onchange=replay.onchange=reset;query.oninput=reset;
    back.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};
    set(corpus);
    const params=new URLSearchParams(location.search),requested=params.get('namespace');
    if(Array.from(replay.options).some(o=>o.value===params.get('replay')))replay.value=params.get('replay');
    if(params.has('member'))query.value=params.get('member').slice(0,450);
    if(replay.value!=='any'||query.value)reset();
    if(requested&&Array.from(area.options).some(o=>o.value===requested)){
        area.value=requested;
        reset();
    }
}
