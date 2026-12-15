// Open the first pre-populated input using a far ray. Every character
// travels through a native XRI poke interactor, with no UI event injection.
polyExtension.beforeTick=xrInput((s,q,input)=>{
    const {live,point,touch,cancel,scripts,check,pass}=input;
    // Check the field model and the actual submitted text. The editable
    // label ends in the zero-width insertion point supplied by the player.
    function displayed(n,expected){
        const field=n.control?.derived,label=field?.m_TextComponent;
        return field?.$type==='TMPro.TMP_InputField'&&field.m_Text===expected&&
            label?.m_text?.replace(/\u200b$/,'')===expected&&live(label.$node)&&
            label.$node.visible&&label.$node.ui?.renderMesh?.vertexCount>0;
    }
    if(!q.field){
        q.field=s.nodes.find(n=>live(n)&&displayed(n,'Pre-populated Text'));
        check(q.field,'expected populated input');
        q.tick=0;
    }
    const tick=q.tick++;
    if(tick<12){point(q.field,tick>=3&&tick<6);return}
    if(!q.keyboard){
        q.keyboard=scripts('XRKeyboard').find(c=>c.$node.name.endsWith('(Clone)')&&c.m_IsOpen);
        check(q.keyboard&&q.keyboard.m_Text==='Pre-populated Text','global keyboard focus');
        q.keys={};
        for(const key of q.keyboard['<keys>k__BackingField'])
            if(live(key.$node))q.keys[key.$node.name]=key.$node;
        check(q.keys.S?.rect[2]>80&&q.keys.S?.rect[3]===64,'measured layout');
    }
    if(tick<21){point(q.keys.Clear,tick>=15&&tick<18);return}
    const steps=[.13,.09,.048,.017,.004,-.003,-.006,.014,.06,.14];
    const index=Math.floor((tick-21)/steps.length),i=(tick-21)%steps.length;
    const commands=['Shift','S','P','E','C','S','Space','1','2','Backspace','3'];
    const values=['','','S','Sp','Spe','Spec','Specs','Specs ','Specs 1','Specs 12','Specs 1','Specs 13'];
    if(index<commands.length){
        const slot=1+index%2;
        if(i===0){
            check(q.keyboard.m_Text===values[index],'after '+index+' keys got '+q.keyboard.m_Text);
            cancel(3-slot);
        }
        if(i===7)check(s.ui.slots[slot].poke&&s.ui.slots[slot].owner.config.nativePoke,'direct poke '+slot);
        touch(q.keys[commands[index]],steps[i],slot);return;
    }
    check(q.keyboard.m_Text==='Specs 13','editing');
    if(index===commands.length){cancel(1);point(q.keys.Enter,i>=3&&i<6);return}
    check(!q.keyboard.m_IsOpen,'submit closes keyboard');
    check(displayed(q.field,'Specs 13'),'submitted text on original field');
    pass('Far focus, 11 alternating pokes, keyboard editing');
});
