function polyExtension(topic,data){
    if(topic==='choices.result'&&data!=='25')throw Error('Option list and group checks '+data);
}
polyExtension.beforeTick=(function(){
    let frame=0,done=false,start=0,contact;
    const check=(ok,name)=>{if(!ok)throw Error('Choices '+name+' at '+frame)};
    return function(s,submit){
        if(done)return;
        frame++;
        if(frame<5)return;
        const test=s.find('Lists').scripts[0],menu=test.route,list=test.list;
        if(frame===5)start=s.nodes.length;
        const touch=(n,direct,t)=>{
            // A fast fade can finish during withdrawal. Continue moving
            // at the original hit position even after the row is destroyed.
            if(t===0){check(n,'missing target');contact=s.world(n).p}
            const p=contact,x=p.x,y=p.y,z=p.z-(direct?(t===1?.001:.065):.5);
            const joints=Array(182).fill(0);
            joints[70]=x;joints[71]=y;joints[72]=z;joints[76]=1;
            submit({slot:direct?2:1,mode:1,held:!direct&&t===1,x:.5,y:.5,id:0,
                strength:0,joints,mask:1024,point:[x,y,z],rotation:[0,0,0,1],ray:[x,y,p.z-1,0,0,1]});
        };
        const tap=(f,n,direct)=>{
            const dt=frame-f;
            if(dt>=0&&dt<9)touch(n,direct,Math.floor(dt/3));
            if(dt===9)submit({slot:direct?2:1,cancel:true});
        };
        tap(6,menu.$node,false);
        if(frame===16){
            check(menu.expanded?.rows.length===4,'authored rows');
            check(menu.expanded.rows.every(r=>r.rect[2]===98&&r.control.graphic),'row size');
            check(s.childNodes(menu.expanded.rows[2]).some(n=>n.label?.text==='Pier'),'edited option');
        }
        if(frame>=18&&frame<27)tap(18,menu.expanded?.rows[2],true);
        if(frame===27)submit({slot:2,cancel:true});
        if(frame===47){
            check(menu.value===2&&test.routeEvents===2&&!menu.expanded,'single selection');
            check(s.nodes.length===start,'template cleanup');
        }
        tap(49,list.$node,true);
        const row=i=>list.m_Items?.[i]?.$node;
        if(frame===59){
            check(list.m_Items?.length===5,'flags and special rows');
            check(list.m_Items.map(i=>i.m_Text.m_text).join('|')==='Nothing|Everything|Ruby|Lime|Blue','managed labels');
        }
        tap(61,row(3),false);
        if(frame===72)check(list.m_Value===3&&test.listEvents===5,'mixed flags');
        // A selection closes this control, including multi-select mode.
        // Wait for its fade, reopen using the other hand, then select again.
        const closed=()=>check((!list.m_Dropdown||list.m_Dropdown.$node.dead)&&s.nodes.length===start,'popup disposal');
        if(frame===95||frame===143||frame===191)closed();
        tap(96,list.$node,false);
        tap(108,row(1),true);
        if(frame===119)check(list.m_Value===7&&test.listEvents===6,'all flags');
        tap(144,list.$node,true);
        tap(156,row(0),false);
        if(frame===167)check(list.m_Value===0&&test.listEvents===7,'no flags');
        tap(192,list.$node,true);
        tap(204,s.find('Blocker'),false);
        if(frame===246){
            closed();
            check(list.m_Value===0&&test.listEvents===7,'outside dismissal');
            done=true;
            reportEntries('TMP_Dropdown.Show','TMP_Dropdown.OnSelectItem','TMP_Dropdown.Hide','TMP_Dropdown.RefreshShownValue');
            print('[PolySpecs] Toggle groups and two authored dropdowns with ray and poke PASS');
        }
    };
})();
