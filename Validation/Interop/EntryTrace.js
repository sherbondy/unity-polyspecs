// The pointer path goes through the panel's live stage-to-screen mapping.
// Supply deterministic keyboard callbacks, without opening an OS keyboard.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const ref=entryReference;
    let frame=0,driver,opens=0,closes=0,finished=false;
    const check=(ok,name)=>{if(!ok)throw Error('Entry trial failed '+name+' on frame '+frame)};
    return function(s,send){
        if(finished)return;
        if(++frame===1){
            s.adapter.keyboard=callbacks=>{
                driver=callbacks;
                opens++;
                return {update(){},close(){closes++}};
            };
        }
        if(frame<8)return;
        const g=s.find('Crew').scripts[0];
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
        pointer(g.pilot,9,2);
        if(frame===15)check(opens===1&&driver.text==='Map','name focus');
        if(frame>=16&&frame<20)driver.change('Fern'.slice(0,frame-15));
        if(frame===22){
            const current={text:g.pilot.text,value:g.pilot.value,cursorIndex:g.pilot.entry.cursorIndex,
                selectIndex:g.pilot.entry.selectIndex,words:g.words||0};
            for(const k in ref.deferred)check(current[k]===ref.deferred[k],'deferred '+k);
            check(g.pilot.fieldNodes.face.label.text===ref.deferred.text,'visible text');
        }
        pointer(g.deck,26,1);
        if(frame===32)check(opens===2&&driver.text==='2'&&driver.layout==='Num','numeric focus');
        if(frame===34)driver.change('3');
        if(frame===35)driver.change('31');
        if(frame===37)driver.submit();
        pointer(g.ready,43,2);
        pointer(g.board,52,1);
        if(frame!==76)return;
        check(opens===2&&closes===2,'session lifetimes');
        for(const key of ['words','numbers','wordBubble','numberBubble','toggles','boards'])
            check(g[key]===ref[key],key);
        check(g.log.length===ref.log.length&&g.log.every((x,i)=>x===ref.log[i]),'event order');
        check(g.ticket.text===ref.ticket&&g.ticket.node.label.text===ref.ticket,'ticket');
        finished=true;
        print('[PolySpecs] Crew entry | 10 events, two typed fields, ray, poke and ticket PASS');
    };
})();
