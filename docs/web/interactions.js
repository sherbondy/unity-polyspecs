import {sitePath} from './site-path.js';
import './touches.js';
for(const root of document.querySelectorAll('[data-action-record]')){
    const recordings=JSON.parse(root.dataset.actionRecord);
    let unity,lens;
    const get=s=>root.querySelector(s);
    const modes=[...root.querySelectorAll('.ar-modes button')];
    const slider=get('input'),links=get('.ar-links');
    const pct=v=>Math.round(v*100)+'%';
    const down=v=>v?'down':'up';
    const sections=[
        {
            rows:[['Button',f=>f.button],['Timer',f=>f.progress],['Performed',f=>f.performed]],
            jumps:[['Quick tap',4],['Handoff',8],['Hold',9],['Release',14]],
            read:f=>f.performed?(f.owner===2?'Tap':'Hold')+' fired':(f.phase===1?'Waiting':(f.owner===2?'Tap':'Hold')+' '+pct(f.progress)),
            explain:(f,i)=>{
                if(f.performed&&f.owner===2)return ['Tap performed','The button came up after 20 ms, inside the 29 ms tap window. The action is already waiting for its next press.'];
                if(f.performed)return ['Hold performed','At the first sample past 54 ms, the hold fires once. Keeping the button down leaves the action performed.'];
                if(f.phase===3)return ['Still held','The action remains performed. WasPerformedThisFrame is false until a new performance.'];
                if(f.phase===1)return ['Waiting for input','The button is up. Both interactions will start timing when the next press arrives.'];
                if(f.owner===2)return ['Tap is first','Tap and hold start on the same press. Tap gets the first chance to perform.'];
                return ['Hold takes over','The tap timed out. The hold already has 40 ms of the original press, so its timer starts in view at '+pct(f.progress)+'.'];
            }
        },
        {
            rows:[['Trigger',f=>f.trigger],['Action',f=>f.binding],['Control',f=>f.control]],
            jumps:[['Halfway',8],['Action down',9],['Both down',10],['Release',11]],
            read:f=>pct(f.trigger)+' · '+down(f.binding)+' / '+down(f.control),
            explain:f=>f.control?['Both pressed','The trigger crossed both press points. The action fired one sample earlier.']:
                f.binding?['Only the action is pressed','At 0.75 the trigger has crossed the 0.7 binding threshold. ButtonControl.isPressed stays false until 0.8.']:
                f.trigger?['Below both press points','At half travel neither threshold has been reached. The two readings list action first and control second.']:
                ['Trigger released','Both thresholds are clear. Compare the two transitions on the next squeeze.']
        },
        {
            rows:[['Button',f=>f.button],['Timer',f=>f.total],['Performed',f=>f.completed]],
            jumps:[['First tap',4],['Complete',14],['Next pair',23],['Expired',32]],
            read:f=>f.completed?'Performed':f.multi===1?'Waiting':'Started '+pct(f.total),
            explain:(f,i)=>f.completed?['Double tap performed','The second press lasted 160 ms, inside the 175 ms tap window. Its release completes the pair.']:
                i>=32?['Second tap expired','The last press lasted 180 ms. That exceeds the duration allowed for a single tap, so the pair does not perform.']:
                f.multi===1?['Waiting for a pair','The action starts on the first press and measures both tap durations and the gap between them.']:
                f.button?['Timing the press','Each tap can last up to 175 ms. The bar shows total timeout progress for the sequence.']:
                ['Waiting for a second tap','The next press must arrive within 75 ms of the first release.']
        },
        {
            rows:[['Locked',f=>+(f.locked===3)],['Allow',f=>+(f.allow===3)],['Disallow',f=>+(f.disallow===3)],['Free',f=>+(f.free===3)]],
            jumps:[['Start north',3],['Leave',6],['Return',8],['From east',17]],
            read:f=>[f.locked,f.allow,f.disallow,f.free].filter(x=>x===3).length+' of 4 active',
            explain:f=>!f.inclined?['Stick centered','All four interactions are ready for a new sweep.']:
                f.disallow===3?['North on first press','Every sweep policy performs because the stick started in the selected sector.']:
                f.allow===3?['Back in the sector','Allow Reentry and History Independent perform again. Locked stayed active and Disallow Reentry waits for center.']:
                f.locked===3?['Outside the sector','Only Locked stays performed when the stick leaves north. The stick is still pressed.']:
                f.free===3?['Entered from the east','Only History Independent performs when the sweep started outside north.']:
                ['East on this sample','No north interaction is performing. The stick is still pressed.']
        },
        {
            shared:true,
            rows:[['Jump',f=>f.jump],['Select',f=>f.select],['Confirm',f=>f.confirm],['Inspect',f=>f.inspect],['Clone',f=>f.clone]],
            jumps:[['One winner',3],['Tie',11],['Modifier',23],['All four',32]],
            read:f=>[f.jump,f.select,f.confirm,f.inspect].filter(Boolean).length+' in map · clone '+(f.clone?'on':'off'),
            explain:f=>f.inspect&&f.select?['All four actions fired','Both overlap settings are off. The modifier is held, so Inspect also fires. The separate clone sees the same press.']:
                f.inspect?['Inspect wins',f.ranked?'The modifier is down. Inspect has priority 16 and takes the press.':'The composite takes the press because it has more parts. The separately enabled clone receives it too.']:
                f.select&&f.confirm&&!f.jump?['Two actions share priority','Select and Confirm both have priority 12. They perform together and suppress Jump, which has priority 1.']:
                f.select&&f.jump?['All simple bindings fired','No action consumes the press. Inspect needs a modifier.']:
                f.select?['Select wins','Select has the highest eligible priority. Its map shares the press with a separately enabled clone.']:
                f.jump?['Jump wins','Changing Jump to priority 13 puts it ahead of Select and Confirm.']:
                ['No action fired','A column lights up only on the update that performs an action. Holding a button does not repeat the press.']
        },
        {
            shared:true,
            rows:[['Charge',f=>f.charge],['Glow',f=>f.glow],['Pick',f=>f.pick],['Switch',f=>f.swap]],
            jumps:[['First change',3],['Two controls',6],['New value',10],['No priority',24]],
            read:f=>[f.charge,f.glow,f.pick,f.swap].filter(Boolean).length+' of 4 fired',
            explain:(f,i)=>i===6?['Two controls, two actions','Charge consumes the trigger change. Pick also has a button binding, so it still performs on the button.']:
                i===10?['Glow gets the next change','Charge was disabled while the trigger stayed held. Glow waited for the trigger to move before performing.']:
                i===24?['Switch receives the button','Action priorities are off and Pick is already active. Switch still gets a new button press.']:
                f.charge&&!f.glow?['Charge wins','Charge takes the change on the left trigger. Glow listens to the same control at a lower priority.']:
                f.pick&&f.swap?['Shared button','Pick and Switch both fired from the alternate binding.']:
                f.charge&&f.glow?['Shared trigger','Both value actions received this trigger change.']:
                f.pick?['Pick performed','The button performed Pick independently of the trigger.']:
                f.glow?['Glow performed','The trigger changed with Charge disabled.']:
                ['No action fired','The graph shows new performances. Holding the trigger steady does not send a new value.']
        }
    ];
    let mode;
    function show(i){
        i=Math.max(0,Math.min(lens.length-1,i));
        slider.value=i;
        slider.setAttribute('aria-valuetext',i*20+' milliseconds');
        get('[data-prev]').disabled=i===0;
        get('[data-next]').disabled=i===lens.length-1;
        const section=sections[mode];
        for(const row of root.querySelectorAll('.ar-bars')){
            row.querySelector('.selected')?.classList.remove('selected');
            row.children[i].classList.add('selected');
        }
        for(const b of links.children)b.setAttribute('aria-pressed',Number(b.dataset.frame)===i);
        const [title,detail]=section.explain(lens[i],i);
        get('[data-clock]').textContent=i*20+' ms';
        get('[data-state]').textContent=title;
        get('[data-detail]').textContent=detail;
        get('[data-unity]').textContent=section.read(unity[i]);
        get('[data-lens]').textContent=section.read(lens[i]);
    }
    function choose(index){
        mode=index;
        const section=sections[index];
        [unity,lens]=recordings[section.shared?1:0];
        root.style.setProperty('--frames',lens.length);
        slider.max=lens.length-1;
        get('[data-frame-info]').textContent=lens.length+' frames · 20 ms steps';
        get('[data-end]').textContent=(lens.length-1)*20+' ms';
        get('[data-record-source]').href=sitePath('/reports/')+(section.shared?'shortcut':'interactionqueue')+'.json';
        modes.forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
        const strips=get('[data-strips]');
        strips.replaceChildren();
        for(const [label,read] of section.rows){
            const row=document.createElement('div'),bars=document.createElement('div');
            row.append(label,bars);
            bars.className='ar-bars';
            lens.forEach((frame,i)=>{
                const col=document.createElement('span');
                const value=document.createElement('i');
                value.style.height=pct(read(frame));
                col.append(value);
                col.addEventListener('click',()=>show(i));
                bars.append(col);
            });
            strips.append(row);
        }
        links.replaceChildren();
        for(const [label,i] of section.jumps){
            const button=document.createElement('button');
            button.type='button';
            button.dataset.frame=i;
            button.textContent=label;
            button.addEventListener('click',()=>show(i));
            links.append(button);
        }
        show(section.jumps[1][1]);
    }
    slider.addEventListener('input',()=>show(+slider.value));
    get('[data-prev]').addEventListener('click',()=>show(+slider.value-1));
    get('[data-next]').addEventListener('click',()=>show(+slider.value+1));
    modes.forEach((b,i)=>b.addEventListener('click',()=>choose(i)));
    choose(0);
}

for(const root of document.querySelectorAll('[data-pointer-record]')){
    const [unity,lens]=JSON.parse(root.dataset.pointerRecord);
    const get=name=>root.querySelector('[data-'+name+']');
    const slider=root.querySelector('input'),jumps=[...root.querySelectorAll('[data-jump]')];
    const events=['','OnPointerEnter','OnPointerDown','OnInitializePotentialDrag','OnBeginDrag',
        'OnDrag','OnPointerUp','OnPointerClick','OnDrop','OnEndDrag','OnPointerExit'];
    const targets=['Outside','Image A','Image B'];
    const detail=[
        '',
        'The touch is now over this Image. The press and drag handlers can still belong to another Image.',
        'The handler runs before Unity assigns the press and drag owners.',
        'The original Image now owns the press. Movement beyond the drag threshold starts a drag.',
        'The first move has crossed the threshold. The drag flag changes after this callback.',
        'Movement goes to the drag owner. A second touch can press a different Image at the same time.',
        'Release goes to the press owner even when the pointer ends outside it.',
        'The release reached the original click target. There is no drop on this path.',
        'Image A owns the drag. Image B receives the drop because the pointer is over it at release.',
        'The press is cleared. The original drag handler can now remove the preview.',
        'The pointer left this Image or its contact ended.'
    ];
    function draw(step){
        slider.value=String(step);
        const i=Number(slider.value)-1,row=unity[i];
        const [code,target,touch]=row;
        get('step').textContent=(i+1)+' / '+unity.length;
        get('event').textContent=events[code];
        get('owner').textContent='Touch '+touch+' · '+targets[target]+' · Panel ID '+row[16];
        get('detail').textContent=detail[code]+(code===6&&!row[13]?' No Image receives a click or drop.':'');
        const active=new Map();
        for(const past of unity.slice(0,i)){
            if(past[0]===6)active.delete(past[2]);
            if([2,4,5].includes(past[0]))active.set(past[2],past[13]);
        }
        active.set(touch,row[13]);
        for(const panel of root.querySelectorAll('[data-panel]')){
            const id=Number(panel.dataset.panel),tray=panel.querySelector('[data-contacts]');
            panel.classList.toggle('receiving',target===id);
            tray.replaceChildren();
            for(const [finger,hit] of active)if(hit===id){
                const dot=document.createElement('span');
                dot.textContent=finger;
                dot.classList.toggle('current',touch===finger);
                tray.append(dot);
            }
            panel.querySelector('[data-role]').textContent=row[11]===id?'Drag owner':row[9]===id?'Press owner':row[13]===id?'Current hit':'';
        }
        const describe=r=>'Hit '+['none','A','B'][r[13]]+' · Drag '+['none','A','B'][r[11]];
        get('unity').textContent=describe(row);
        get('lens').textContent=describe(lens[i]);
        get('prev').disabled=i===0;
        get('next').disabled=i===unity.length-1;
        slider.setAttribute('aria-valuetext',(i+1)+' of '+unity.length+', '+events[code]+', touch '+touch+', '+targets[target]);
        for(const b of jumps)b.setAttribute('aria-pressed',String(Number(b.dataset.jump)===i+1));
    }
    for(const b of jumps)b.addEventListener('click',()=>draw(Number(b.dataset.jump)));
    get('prev').addEventListener('click',()=>draw(Number(slider.value)-1));
    get('next').addEventListener('click',()=>draw(Number(slider.value)+1));
    slider.addEventListener('input',()=>draw(Number(slider.value)));
    draw(25);
}
