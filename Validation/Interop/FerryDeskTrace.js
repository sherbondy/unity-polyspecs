// Project right-hand rays and left index contacts into the exported screen.
// Supply test keyboard events through the same adapter as a live Lens.
// No score, field, route, color or game state is assigned by the replay.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const ref=typeof deskReference==='undefined'?null:deskReference;
    let frame=0,opens=0,closes=0,finished=false,driver;
    const check=(ok,name)=>{if(!ok)throw Error('Ferry Desk '+frame+' '+name)};
    const hex=c=>[c.r,c.g,c.b,c.a].map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join('').toUpperCase();
    return function(s,send){
        if(finished)return;
        if(++frame===1){
            s.adapter.keyboard=callbacks=>{
                driver=callbacks;
                ++opens;
                return {update(){},close(){++closes}};
            };
        }
        if(frame<9)return;
        const g=s.find('Ferry Desk').scripts.find(z=>z.$type==='PolySpecs.Arcade.FerryDesk');
        const row=i=>g.routes.list.visible.get(i);
        const score=g['<Score>k__BackingField']||0;
        const at=name=>g.root.children.find(e=>e.name===name);
        const color=(phase)=>{
            if(!ref)return;
            const expected=ref[phase];
            const got={bg:hex(g.root.node.parts[0].color),title:hex(at('Title').node.label.color),
                plate:hex(at('Order').node.parts[0].color),reset:hex(at('Reset').node.parts[0].color),
                caption:hex(g.message.node.label.color),sheets:g.root.sheets.length,size:g.message.node.label.size};
            for(const key in expected)check(expected[key]===got[key],phase+' '+key+' '+got[key]+' / '+expected[key]);
        };
        const pointer=(e,start,slot)=>{
            const j=frame-start;
            if(j<0||j>3)return;
            if(j===3){send({slot,cancel:true});return}
            const p=s.world(e.node).p,d=s.doc.screenDistance||112;
            const w=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,d/112);
            const scale=w/(2*s.doc.ortho*s.doc.aspect),x=p.x*scale,y=p.y*scale;
            if(slot===2)send({slot,held:j===1,strength:+(j===1),ray:[0,0,0,x,y,d]});
            else{
                const joints=[];
                for(let i=0;i<26;i++)joints.push(x,y,d-(j===1?.15:2.6),0,0,0,1);
                send({slot,joints,mask:67108863,estimated:2,ray:[0,0,0,0,1,0],held:false,mode:1});
            }
        };
        const enter=(e,start,slot,t,layout)=>{
            pointer(e,start,slot);
            if(frame===start+5){
                check(opens===closes+1&&driver?.layout===layout,'keyboard '+layout);
                for(let j=1;j<=t.length;++j)driver.change(t.slice(0,j));
            }
            if(frame===start+8)driver.submit();
        };
        if(frame===36){
            check(score===0&&g.routes.list.itemsSource.length===24,'first shift');
            check(!g.board.node.control.interactable&&g.chart.paint?.nodes.length,'initial controls');
            color('dark');
        }
        const rail=g.routes.scrolling.bars[1];
        pointer(rail.bar.highButton,12,1);
        if(frame===18)check(g.earlier.enabled&&rail.value===74,'first step');
        pointer(g.earlier,20,2);
        if(frame===26)check(!g.earlier.enabled&&rail.value===0,'return to first');
        pointer(g.theme,39,1);
        if(frame===45)color('light');
        enter(g.passenger,49,2,'Mia','Text');
        pointer(row(0),61,2);
        pointer(g.board,66,1);
        if(frame===71)check(score===0&&g.message.text==='Check the party size','seats');
        enter(g.party,73,1,'2','Num');
        pointer(g.board,84,2);
        if(frame===89)check(score===0&&g.message.text==='Check the time and stop','destination');
        pointer(row(1),91,1);
        pointer(g.board,98,2);
        if(frame===104)check(score===1&&g.party.value===1&&!g.passenger.value,'second request');
        pointer(g.later,109,2);
        if(frame===114)check(rail.value===370&&!row(0)&&row(8)?.text.indexOf('Gull')>0,'recycled rows');
        enter(g.passenger,118,1,'Rio','Text');
        pointer(row(8),130,1);
        pointer(g.board,136,2);
        if(frame===143)check(score===2,'third request');
        pointer(g.later,148,1);
        enter(g.passenger,154,2,'Sol','Text');
        enter(g.party,165,1,'3','Num');
        pointer(row(13),176,2);
        pointer(g.board,181,1);
        if(frame===213){
            check(opens===5&&closes===5,'keyboard sessions');
            check(score===3&&g.message.text==='All aboard'&&g.board.text==='New shift','three passes');
            check(g.routes.enabled===false&&g.ticket.node.label.text==='3 of 3 passes issued','final board');
            color('ok');
        }
        pointer(g.theme,218,2);
        pointer(g.board,225,1);
        if(frame===258){
            check(score===0&&g['<Restarts>k__BackingField']===1&&g.routes.enabled,'restart');
            check(g.routes.list.indices.length===0&&row(0)&&g.selected.text==='Pick a sailing','fresh list');
            color('again');
            finished=true;
            print('[PolySpecs] Ferry Desk | ray, poke, five edits, day and night, three passes and restart PASS');
        }
    };
})();
