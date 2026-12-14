// Drive the actual stage-space ray and index-tip projection, then let
// the sample's normal Enhanced Touch script handle the resulting contacts.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let n=0,stage=0,step=0,complete=0,captured=false,done=false;
    function check(value,label){
        if(!value)throw Error('Glasswing '+n+' '+label+' pair '+stage+' step '+step);
    }
    return (s,submit,entries,overlay,texture)=>{
        if(done||s.time.frameCount<4)return;
        const g=s.find('Glasswing').scripts[0];
        const d=s.doc,w=d.screenWidth,h=w/d.aspect,z=d.screenDistance;
        const solved=g['<Blooms>k__BackingField'];
        check(Math.abs(w-30)<.001&&z===56&&d.pointerOnly&&!s.panel.enabled,'placement');
        check(n<1000,'timeout');
        function hold(slot,p,held,distance){
            const x=p.x*w/9.6,y=p.y*h/6;
            const frame={slot,held,mode:1,strength:+held,ray:[0,0,0,x,y,z]};
            if(distance!==undefined){
                // Far aim deliberately misses. The fingertip must supply the hit.
                frame.ray=[0,0,0,1,0,0];frame.mask=1<<10;
                frame.joints=new Array(182).fill(0);
                frame.joints[70]=x;frame.joints[71]=y;frame.joints[72]=z-distance;
                frame.joints[76]=1;
            }
            submit(frame);
        }
        const l=g.leftTargets[stage],r=g.rightTargets[stage];
        if(n===2&&typeof captureWing==='function')captureWing(texture,0);
        if(n===4)hold(1,l,true);
        if(n===5){check(g.owners[0]!==0,'capture');submit({slot:1,cancel:true})}
        if(n===7)check(!g.owners[0]&&Math.abs(g.points[0].x+1.62)<.001&&!solved,'lost hand');
        if(++n<=10)return;
        if(solved===5){
            check(g.lit.every(obj=>obj.$node.active),'five tokens');
            if(!captured&&typeof captureWing==='function'){captured=true;captureWing(texture,1)}
            if(g.waiting)return;
            const reset={x:3.8,y:2.46};
            if(complete<6)hold(2,reset,false,2.5);
            else if(complete<12)hold(2,reset,false,.2);
            else hold(2,reset,false,2.6);
            if(complete===11)check(g.resetId>0&&g.restartScale<1,'poke feedback');
            check(++complete<22,'reset');
            return;
        }
        if(complete){
            check(!solved&&g.lit.every(obj=>!obj.$node.active),'reset state');
            submit({slot:2,cancel:true});
            done=true;
            print('[PolySpecs] Glasswing two rays, two pokes, lost contact, five blooms and reset PASS');
            return;
        }
        if(solved>stage){
            check(solved===stage+1,'progress');
            submit({slot:1,cancel:true});submit({slot:2,cancel:true});
            if(!g.waiting){stage=solved;step=0}
            return;
        }
        if(stage===1){
            if(step===0)hold(1,l,true);
            else if(step===1)hold(1,l,false);
            else if(step>=4)hold(1,r,true);
        }else if(stage===2){
            hold(1,l,false,step<3?2.3:.1);
            hold(2,r,false,step<3?2.3:.1);
        }else {
            const f=Math.min(1,step/8);
            for(let i=0;i<2;i++){
                const goal=i?r:l;
                hold(i+1,{x:goal.x*(.75+.25*f),y:goal.y*f},true);
            }
        }
        if(step===10){
            check(Math.abs(g.points[0].x-l.x)<.001&&Math.abs(g.points[1].y-r.y)<.001,'hit coordinates');
            if(stage!==1)check(g.owners[0]!==g.owners[1]&&g.owners[0]&&g.owners[1],'distinct captures');
        }
        step++;
    };
})();
