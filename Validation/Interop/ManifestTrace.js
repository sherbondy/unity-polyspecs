// Compare each interaction with the editor's measured ListView.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const ref=manifestReference;
    let frame=0,finished=false,initial;
    const check=(ok,name)=>{if(!ok)throw Error('Departure trial failed '+name+' on frame '+frame)};
    return function(s,send){
        if(finished||++frame<7)return;
        const g=s.find('Departures').scripts[0],r=g.routes;
        const row=i=>r.list.visible.get(i);
        function verify(phase){
            const expected=ref[phase];
            for(const key of ['built','bound','released','resolved','destroyed','notices'])
                if(key in expected)check((g[key]||0)===expected[key],phase+' '+key);
            if(expected.visible){
                check(expected.visible.length===r.children.length,phase+' pool size');
                for(const i of expected.visible){
                    const z=row(i);
                    check(z&&z.dataSourcePath?.path==='['+i+']',phase+' path '+i);
                    check(z.node.label.text===g.boats[i],phase+' painted row '+i);
                }
            }
        }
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
        if(frame===7){
            verify('opened');
            initial=r.children.slice();
            check(row(0).text===ref.opened.first,'first');
        }
        pointer(row(1),9,2);
        pointer(g.later,19,1);
        if(frame===25){
            verify('moved');
            check(r.children.every(e=>initial.includes(e)),'row reuse');
            check(!row(1)&&row(20).text===ref.moved.row,'new window');
        }
        pointer(row(20),30,1);
        pointer(g.pin,42,2);
        if(frame===52){
            verify('chosen');
            check(g.log.length===ref.log.length&&g.log.every((x,i)=>x===ref.log[i]),'event order');
            check(r.list.indices[0]===ref.chosen.selectedIndex,'selection');
            check(row(20).node.label.text===ref.chosen.cell&&row(20).row.selected,'updated cell');
            check(g.ticket.node.label.text===ref.chosen.ticket,'ticket');
            print('[PolySpecs] Departures | 144 rows, 7 elements, 15 binds, 8 unbinds, pin by ray and poke PASS');
            check(g.rail===r.scrolling.bars[1],'vertical scroller');
            initial=g.scrollEvents;
            match('before',g.rail.value);match('page',g.rail.bar.slider.pageSize);
            match('viewport',r.scrolling.viewport.bounds.width);
            match('max',g.rail.high);
        }
        function match(key,n){check(Math.abs(n-ref.rail[key])<1,key+' '+n+' / '+ref.rail[key])}
        pointer(g.rail.bar.highButton,55,2);
        if(frame===60)match('down',g.rail.value);
        pointer(g.rail.bar.lowButton,63,1);
        if(frame!==71)return;
        match('after',r.body.p.y);
        match('lastPosition',g.lastPosition);
        check(g.scrollEvents-initial===ref.rail.delta,'scroller callbacks');
        check(r.list.indices[0]===ref.chosen.selectedIndex,'scroll leaves selection unchanged');
        finished=true;
        print('[PolySpecs] Departures | 64 pixel steps, Unity viewport and callback positions PASS');
    };
})();
