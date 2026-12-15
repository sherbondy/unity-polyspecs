// Same operations on the uGUI and UI Toolkit stations in World Space UI.
polyExtension.beforeTick=xrInput((s,q,input)=>{
    const {live,touch,point,cancel,center,check,pass}=input;
    if(!q.panels){
        const controls=s.nodes.filter(n=>live(n)&&n.control);
        q.panels=[false,true].map(toolkit=>{
            // Target the authored controls. ScrollView also owns two internal sliders.
            const control=kind=>controls.find(n=>!!n.element===toolkit&&!n.element?.ownerBar&&(n.control.derived||n.control).$type.endsWith(kind));
            return {toggle:control('Toggle'),slider:control('Slider'),menu:control('Dropdown')};
        });
        q.tick=0;
    }
    const panel=Math.floor(q.tick/45),step=q.tick++%45;
    if(panel>=2){
        if(!q.dynamic){
            const n=s.find('UI Dynamic Collider');
            q.dynamic=n;q.button=s.nodes.find(t=>t.element?.panel?.document===n.document&&t.name==='EventButton');
            q.box=n.document?.panel?.collider;
            check(q.button&&q.box?.shape.enabled&&n.pokeProvider.pokeCollider===q.box,'automatic panel collider');
        }
        const n=q.dynamic;
        if(step===0){cancel(1);cancel(2);return}
        if(step<5){
            if(step===4)check(n.target.hovers.length===1,'panel XRI hover');
            point(center(q.button));return;
        }
        if(step<9){
            if(step===8)check(n.target.selectors.length===1,'panel XRI press');
            point(center(q.button),true);return;
        }
        if(step<12){point(center(q.button));return}
        cancel(2);
        check(!s.active(n)&&!q.box.shape.enabled&&!n.target.selectors.length&&!n.target.hovers.length,'panel callback and collider removal');
        return pass('uGUI and UI Toolkit poke, drag, dropdown, dynamic collider and world controls');
    }
    const {toggle,slider,menu}=q.panels[panel];
    if(panel===1)check(slider.name==='Slider'&&slider.control.min===0&&slider.control.max===100,'authored slider range');
    const poke=[.14,.063,.022,.008,.001,-.006,-.011,.015,.045,.14];
    if(step<poke.length){
        cancel(2);
        if(step===6)check(s.ui.slots[1].poke&&s.ui.slots[1].owner.config.nativePoke,'poke on panel '+panel);
        touch(toggle,poke[step],1,center(toggle));return;
    }
    cancel(1);
    check(toggle.control.value===1,'toggle on panel '+panel);
    if(step<23){point(center(slider,step<15?.32:.72),step>=12&&step<20);return}
    const c=slider.control;
    check(Math.abs((c.value-c.min)/(c.max-c.min)-.72)<.015,'slider '+panel+' got '+c.value);
    if(step<32){point(center(menu),step>=25&&step<28);return}
    if(step===32){
        // Managed Selectables construct their own option rows. The observer
        // still points at the live second row and waits for a real release.
        const item=menu.control.derived?.m_Items?.[1]?.$node;
        const row=item&&live(item)?item:s.nodes.find(n=>live(n)&&n.control?.owner===menu.control&&n.control.index===1);
        check(row,'expanded menu '+panel);q.choice=center(row);
    }
    if(step<41){point(q.choice,step>=35&&step<38);return}
    check((menu.control.derived?.m_Value??menu.control.value)===1,'choice '+panel);
    cancel(2);
});
