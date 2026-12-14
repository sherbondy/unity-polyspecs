// The signed trial uses Unity's 60 Hz capture clock. Compare against
// the original components in a Unity panel at matching elapsed times.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const ref=metroReference;
    let frame=0,observations=0,finished=false;
    const check=(ok,name)=>{if(!ok)throw Error('Signals trial failed '+name+' on frame '+frame)};
    const near=(a,b,label)=>{
        check(Math.abs(a-b)<.0005,label+' '+a+' vs '+b);
        observations++;
    };
    return function(s,send){
        if(finished||++frame<2)return;
        const g=s.find('Signals').scripts.find(z=>z.$type==='MetroTrial');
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
        const at=(t,base)=>frame===base+Math.round(t*.06)+1;
        for(const expected of ref.spin)if(at(expected.ms,1)){
            const q=g.spinner.node.q;
            // The panel's downward y axis is inverted during drawing.
            near(-q.z,expected.z,'spinner.z');
            near(q.w,expected.w,'spinner.w');
        }
        pointer(g.send,40,2);
        for(const expected of ref.opening)if(expected.ms&&at(expected.ms,42)){
            near(g.window.style.top,expected.top,'opening top');
            near(g.modal.style.opacity,expected.alpha,'opening alpha');
        }
        if(frame===76){
            check(ref.focused&&g.modal.panel.focus.focusedElement===g.confirm,'focus');
            check(g.confirm.node.active,'enabled');
        }
        pointer(g.confirm,85,1);
        for(const expected of ref.closing)if(expected.ms&&at(expected.ms,87)){
            near(g.window.style.top,expected.top,'closing top');
            near(g.modal.style.opacity,expected.alpha,'closing alpha');
        }
        for(const expected of ref.incoming)if(at(expected.ms,87)){
            near(g.notice.style.top,expected.top,'banner top');
            near(g.notice.style.opacity,expected.alpha,'banner alpha');
        }
        if(frame===122){
            check(ref.closed&&g.modal.style.display===1&&!g.modal.node.active,'dialog closed');
            check(g.confirmed===1&&!g.canceled&&g.hidden===1,'listeners');
            check(g.notice.children[0].node.label.text==='Signal received','message');
        }
        if(frame!==250)return;
        check(g.notice.style.display===1&&!g.notice.node.active,'notification complete');
        check(observations===36,'all comparisons');
        finished=true;
        print('[PolySpecs] Signals | 36 animation values, focus, confirm and timed dismissal PASS');
    };
})();
