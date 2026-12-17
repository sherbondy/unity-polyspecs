// Validation only. The observer sends rays, never gameplay commands.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const names=["Catergory Button","Image_square_singleplayer","BaseButton_Next","BaseButton_Race"];
    const key='BoatAttack.RaceManager.',dt=1/20;
    let frame=0,step=0,next=5,started=0,finish=0,restarted=0,observed=0;
    let original=[],firstLap=0,place=0,seconds=0;
    function report(m){print('[PolySpecs] Race | '+m)}
    function requireState(ok,m){if(!ok)throw Error('Race | frame '+frame+' '+m)}
    let finger=null,release=0;
    function pointer(s,x,y,held){
        // Use the same plane in centimetres as the panel on the glasses.
        const w=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,(s.doc.screenDistance||112)/112);
        if(emit)emit({slot:2,ray:[(x-.5)*w,(y-.5)*w/s.doc.aspect,0,0,0,1],held,strength:+held});
        else s.spatial.update({slot:2,x,y,held,strength:+held});
    }
    function aim(s,button,held){
        const r=button.rect;
        const center=s.project(button,{x:r[0]+r[2]*.5,y:r[1]+r[3]*.5,z:0});
        const camera=s.map[s.doc.camera].components.Camera;
        const p=s.call('Camera','WorldToViewportPoint',camera,[center]);
        requireState(p.x>0&&p.x<1&&p.y>0&&p.y<1&&p.z>0,'offscreen '+button.name);
        pointer(s,p.x,p.y,held);
    }
    function tap(s,name,parent){
        const matches=s.nodes.filter(n=>!n.prefab&&s.active(n)&&n.name===name&&
            (!parent||s.map[n.parent]?.name===parent)&&n.components["UI.Button"]);
        requireState(matches.length===1,'expected one active '+name+', found '+matches.length);
        finger=matches[0];release=frame+3;
        aim(s,finger,false);
    }
    function advanceTouch(s){
        if(!finger)return;
        if(frame<=release){
            const slot=s.ui.slots[2];
            requireState(slot.hover?.$node===finger,'missed '+finger.name+' at '+frame);
            aim(s,finger,frame!==release);
        }else{
            if(emit)emit({slot:2,cancel:true,held:false});
            else s.spatial.update({slot:2,cancel:true});
            report('tap '+finger.name);
            finger=null;
        }
    }
    let emit=null;
    function steer(s,turn,forward){
        const panel=s.panel;
        if(!panel?.driving)throw Error('Driving controls missing');
        const width=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,(s.doc.screenDistance||112)/112);
        const height=width/s.doc.aspect;
        function sample(px,py,held){
            if(emit)emit({slot:1,held,ray:[px,py,0,0,0,1],mode:0,strength:+held});
            else s.spatial.update({slot:1,held,x:.5+px/width,y:.5+py/height,strength:+held});
        }
        if(!panel.steering(1)){sample(0,0,false);sample(0,0,true)}
        requireState(panel.steering(1),'pinch lost');
        const delta=value=>Math.sign(value)*(.13+.87*Math.abs(value))*Math.min(4.5,width*.18);
        sample(delta(turn),delta(forward),!!(turn||forward));
        requireState(Math.abs(panel.axis.x-turn)<.0002&&Math.abs(panel.axis.y-forward)<.0002,'panel axes');
    }
    // Record output from the actual panel render target. Small fingerprints
    // catch a blank or frozen image. They do not certify shader fidelity.
    let began=0;
    const sampled=new Set();
    function observe(s,output){
        if(frame===1)began=Date.now();
        if(frame%200===0&&observed!==35)
            report('frame '+frame+' after '+(Date.now()-began)+'ms');
        if(!output||![15,120,318,581,1109,1512].includes(frame))return;
        const t=ProceduralTextureProvider.createFromTexture(output);
        const w=t.getWidth(),h=t.getHeight(),pixels=new Uint8Array(4*w*h);
        t.control.getPixels(0,0,w,h,pixels);
        let lo=255,hi=0,sum=0,seen=0,hash=0;
        for(let k=0;k<pixels.length;k+=4*71){
            const value=(pixels[k]+pixels[k+1]+pixels[k+2])/3;
            lo=Math.min(lo,value);hi=Math.max(hi,value);sum+=value;seen++;
            hash=Math.imul(31,hash)+Math.floor(value)|0;
        }
        requireState(w>0&&h>0&&hi-lo>15&&!sampled.has(hash),'blank or frozen frame '+frame);
        sampled.add(hash);
        report('view '+frame+' '+w+'x'+h+' range '+Math.floor(lo)+'..'+Math.ceil(hi)+
            ' mean '+Math.round(sum/seen)+' hash '+hash+' camera '+s.doc.camera);
    }
    // Feedback comes only from the player's current pose, the race clock
    // and the authored track. Steering and throttle travel through the same
    // left-hand pan gesture available to a person in the game panel.
    let waypoint=0,lastGate=0,lastX,lastZ,lastYaw,rate=0,velocity=0;
    const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
    const clamp=x=>Math.min(1,Math.max(0,x));
    function pilot(s,player,time){
        const node=s.nodes.find(n=>s.active(n)&&n.scripts.some(c=>c.$type==='BoatAttack.WaypointGroup'));
        const list=node?.scripts.find(c=>c.WPs)?.WPs;
        requireState(list?.length>0,'missing track');
        const {p,q}=s.world(player.$node);
        const yaw=Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));
        if(lastYaw!==undefined){
            rate=.7*rate+.3*angle(yaw-lastYaw)/dt;
            velocity=.7*velocity+.3*Math.hypot(p.x-lastX,p.z-lastZ)/dt;
        }
        lastX=p.x;lastZ=p.z;lastYaw=yaw;
        const target=list[waypoint];
        const distance=Math.hypot(target.point.x-p.x,target.point.z-p.z);
        if(distance<(waypoint===0||target.isCheckpoint?3.1:7)){
            if(target.isCheckpoint)report('gate '+waypoint+' at '+Math.round(time*100)/100);
            waypoint=(waypoint+1)%list.length;
            lastGate=frame-started;
        }
        requireState(frame-started-lastGate<500,'stalled at '+waypoint);
        if(player.MatchComplete)return true;
        const ahead=list[waypoint].point;
        const diff=angle(Math.atan2(ahead.x-p.x,ahead.z-p.z)-yaw);
        const speed=8.25*(1-.55*clamp(Math.abs(diff)/1.6));
        const throttle=clamp(.65+.23*(speed-velocity));
        const demand=Math.min(1,Math.max(-1,1.32*diff-.36*rate));
        const turn=Math.abs(demand)<.037?0:Math.sign(demand)*(.13+.8*Math.abs(demand));
        steer(s,turn,throttle);
        return false;
    }
    return function(s,send,entries,comfort,output){
        ++frame;emit=send;observe(s,output);advanceTouch(s);
        if(step<names.length&&frame===next){
            tap(s,names[step],step===0?'Catergory_mainmenu_race':null);
            next=frame+34;
            ++step;
        }
        if(step===names.length&&frame===next)report('menu to race');
        if(step<names.length||frame<next)return {frameDelta:1/60};
        if(observed===35)return {frameDelta:dt};
        const m=s.statics,running=m[key+'RaceStarted'],time=m[key+'RaceTime'];
        const boats=(m[key+'RaceData']?.boats||[]).map(b=>b?.Boat).filter(h=>h?.$node&&!h.$node.dead);
        const player=boats[0],ids=boats.map(h=>h.$node.id);
        if(!started){
            requireState(frame<620,'race start timeout');
            if(!running)return {frameDelta:dt};
            requireState(s.doc.name==='level_Island'&&boats.length===4&&new Set(ids).size===4,'start');
            started=frame;original=ids;
            report('start four boats on island');
        }
        if(!finish){
            requireState(boats.length===4&&original[0]===ids[0]&&frame-started<3300,'unexpected race state');
            if(player.LapCount===1&&!firstLap)firstLap=frame;
            if(pilot(s,player,time)){
                finish=frame;place=player.Place;
                const times=player.SplitTimes;
                seconds=times?.[1];
                requireState(firstLap&&player.LapCount===2&&player.MatchComplete&&place>=1&&place<=4&&times.length===2&&times[0]>=0&&seconds>times[0]+20&&m[key+'RaceState']===2,'incomplete result');
                steer(s,0,0);
                report('finish '+Math.round(seconds*100)/100+'s place '+place);
            }
        }else if(frame===finish+45){
            tap(s,'BaseButton_Rematch');
            report('rematch selected');
        }else if(frame>finish+45){
            requireState(frame-finish<=530,'restart timeout');
            if(frame===finish+63){
                requireState(!running&&time===0,'race clock still active');
                restarted=frame;
            }
            if(restarted&&running){
                requireState(boats.length===4&&new Set(ids).size===4&&ids.every(id=>!original.includes(id))&&!player.MatchComplete&&time<3,'stale rematch state');
                steer(s,0,.8);
                if(++observed===35){
                    requireState(time>1&&player._controller._throttle>.5,'no rematch input');
                    steer(s,0,0);
                    requireState(!output||sampled.size===6,'missing frames');
                    report('elapsed '+(Date.now()-began)+'ms at frame '+frame);
                    report('menu, 4 boats, 1 lap in '+Math.round(seconds*100)/100+'s, place '+place+', results, 4 new boats, throttle PASS');
                }
            }
        }
        return {frameDelta:dt};
    };
})();
