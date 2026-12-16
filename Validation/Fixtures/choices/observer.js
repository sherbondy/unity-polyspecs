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
        if(frame===59)check(list.expanded?.rows.length===5,'flags and special rows');
        tap(61,list.expanded?.rows[3],false);
        if(frame===72)check(list.value===3&&test.listEvents===5,'mixed flags');
        tap(74,list.expanded?.rows[1],true);
        if(frame===85)check(list.value===7&&test.listEvents===6,'all flags');
        tap(87,list.expanded?.rows[0],false);
        if(frame===99){
            check(list.value===0&&test.listEvents===7,'no flags');
            s.call('TMPro.TMP_Dropdown','Hide',list,[]);
        }
        if(frame===132){
            check(!list.expanded&&s.nodes.length===start,'popup disposal');
            done=true;
            print('[PolySpecs] Toggle groups and two authored dropdowns with ray and poke PASS');
        }
    };
})();
