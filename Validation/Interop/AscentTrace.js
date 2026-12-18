// Follow a hand ray on the title screen. Never issue a gameplay command.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,emit=null;
    function report(m){print('[PolySpecs] Ascent | '+m)}
    function requireState(ok,m){if(!ok)throw Error('Ascent | frame '+frame+' '+m)}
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
    function steer(s,turn,forward){
        const panel=s.panel;
        requireState(panel?.enabled&&panel.movement,'missing movement control');
        const width=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,(s.doc.screenDistance||112)/112);
        const height=width/s.doc.aspect;
        function sample(px,py,held){
            if(emit)emit({slot:1,held,ray:[px,py,0,0,0,1],mode:0,strength:+held});
            else s.spatial.update({slot:1,held,x:.5+px/width,y:.5+py/height,strength:+held});
        }
        if(!panel.steering(1)){sample(0,0,false);sample(0,0,true)}
        requireState(panel.steering(1),'pinch lost');
        const power=Math.hypot(turn,forward);
        const delta=value=>power?value/power*(.13+.87*power)*Math.min(4.5,width*.18):0;
        sample(delta(turn),delta(forward),!!(turn||forward));
        requireState(Math.abs(panel.axis.x-turn)<.0002&&Math.abs(panel.axis.y-forward)<.0002,'panel axes');
    }
    // Record output from the actual panel render target. Small fingerprints
    // catch a blank or frozen image. They do not certify shader fidelity.
    let began=0;
    const sampled=new Set();
    function observe(s,output,shot){
        if(frame===1)began=Date.now();
        if(frame%150===0)
            report('frame '+frame+' after '+(Date.now()-began)+'ms');
        if(!shot)return;
        requireState(output||!emit,'missing panel');
        if(!output)return;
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
        report('view '+shot+' '+frame+' '+w+'x'+h+' range '+Math.floor(lo)+'..'+Math.ceil(hi)+
            ' mean '+Math.round(sum/seen)+' hash '+hash+' camera '+s.doc.camera);
    }
    function key(s,name,held){
        const w=s.doc.screenWidth||Math.min(60,52*s.doc.aspect)*Math.min(1,(s.doc.screenDistance||112)/112);
        const item=s.panel.buttons.find(b=>b.key===name);
        requireState(!!item,'missing '+name+' in '+s.panel.buttons.map(b=>b.key).join(','));
        pointer(s,.5+item.x/w,item.y*s.doc.aspect/w,held);
    }
    // Every row describes a direction target, reach radius and optional
    // jump, stick strength, hold time, attack cadence and attack duration
    // in 30 Hz steps. At the crates, turn to face the obstruction before
    // stopping for a combo. Continue on foot once the staff clears a path.
    // Position is read from the game only. Send exactly the same rays a
    // player can generate with the hand panel and the game view.
    const route=[
        [31.5,60,1.5], [38.2,58.8,1.15], [39.1,51.7,1,0,1,15],
        [39.1,51.7,1.3,23], [38.7,42.4,1,0,1,11], [38.7,42.4,1.3,23],
        [33.1,36.2,1.25], [31.2,33.8,1], [22.5,28.8,2,20],
        [16,26.5,1.65], [12.2,18,2], [9.2,8.7,2],
        [6.4,5,1,0,0,36,12], [6.3,-3.5,1.5,20], [1.4,-12,1.5],
        [-10,-12,2], [-15.3,-9.5,1.6], [-16.1,-4,1.5],
        [-17.1,2,1,0,0,68,12], [-17,2.4,0.85,20], [-19.8,6.3,1.45],
        [-22.6,12,1.6], [-30,15.8,0.83], [-22.8,10,1.5],
        [-19.3,5.8,1], [-17.3,3,1.15], [-16.2,-4.2,1.45,0,1,0,12,48],
        [-16.5,-12,1.6], [-22.5,-22.3,1.5], [-27.2,-28,1.55],
        [-39,-30,2], [-52,-33,2], [-63,-40,2],
        [-78,-43,1.9], [-97,-43.2,1.7], [-104,-34.35,1.45],
        [-108.4,-34.35,1.3], [-116.2,-36,1.6], [-119.1,-42.8,2.5],
        [-119.4,-30.6,1.3], [-119.45,-17,1.3,21], [-112.1,-14.2,1.2],
        [-103,-14.3,1.3], [-99,-12,1.24], [-99,-10,1.16],
        [-95.4,-9.4,0.83], [-88.2,-9.8,1.3,21], [-82,-10,1.35],
        [-74,-9.6,1.55], [-69.1,-7,1.04], [-76,-10,1.22],
        [-83,-10,1.05], [-87.3,-10,1.05], [-88.4,-3.5,1],
        [-94,-1.14,1.05], [-100.5,-0.75,1.6,22], [-106.8,1.1,1.1],
        [-111.22,0.8,0.78], [-111.36,-4.42,1.05], [-112.5,-2.75,0.8,0,0.55],
        [-112.5,-2.6,1,0,0,15], [-113.4,-4.6,0.9,0,0.8], [-113.4,-12,1,19],
        [-117,-17,1.2], [-119.25,-22,1.42], [-119.6,-34,1.3],
        [-120,-42,1.45], [-119,-53.4,1.2], [-119,-60.9,1.4,21],
        [-119.6,-72,1.4], [-119.6,-84,1.2], [-119.69,-97.7,1.01],
        [-119.3,-86.6,1.5], [-119,-72,1.6], [-119,-59.4,1.4],
        [-118.7,-43.6,1.8], [-132.2,-42.5,1.4], [-147,-42.3,1.4],
        [-163.3,-42.8,1.6,23], [-177,-42.8,1.2,22], [-180,-42,1,0,1,105]
    ];
    const dist=(p,x,z)=>Math.hypot(p.x-x,p.z-z);
    // Exercise two display intervals with the same fixed physics clock.
    // Use 30 Hz on the menu, first fall and Level 2. After the first
    // recovery, sample Level 1 at 10 Hz. Route durations and attack
    // intervals below are expressed in thirtieths of a second.
    const result={frameDelta:1/30};
    let waiting=false,fell=false,respawned=false,armed=false,attackSeen=false,elapsed=0,index=0,jump=false,fire=false;
    let home=null,done=false,counts=null,previous=0,anchor=null,hold=0,checkpoint=0,entry=0,releaseAt=0;
    let player=null,firstCam=0,start=null,eye=null,airborne=false,jumps=0,second=null;
    const boxStates=()=>counts?.currentCount||0;
    const stage=s=>s.scenes.destination()?.entry?.name;
    function levelTwo(s,actor,c,p){
        if(!entry){
            requireState(home?.dead&&player.dead&&player!==actor&&s.doc.camera!==firstCam&&checkpoint===5&&previous===3&&
                respawned&&armed&&attackSeen&&jumps>0,'incomplete first scene');
            if(s.panel.steering(1))steer(s,0,0);
            if(fire||jump)pointer(s,.51,.53,false);
            entry=frame;second=actor;
            report('Level2 '+frame+' player '+actor.id+' camera '+s.doc.camera+' objects '+s.nodes.length+' jumps '+jumps);
        }
        const age=frame-entry;
        const camera=s.world(s.map[s.doc.camera]).p;
        requireState(actor===second&&s.active(actor)&&Number.isFinite(p.x+p.y+p.z),'second player');
        if(age===60){
            requireState(!c.m_Input.m_ExternalInputBlocked&&!c.m_Respawning,'control not restored');
            start={x:p.x,z:p.z};
            eye={x:camera.x,z:camera.z};
        }
        if(age>=60&&age<109)steer(s,0,1);
        if(age===109){
            steer(s,0,0);
            const travel=dist(p,start.x,start.z),follow=dist(camera,eye.x,eye.z);
            requireState(travel>6&&follow>5&&c.m_ForwardSpeed>2&&s.nodes.length>10000,'Level2 movement');
            report('travel '+frame+' player '+travel.toFixed(3)+' camera '+follow.toFixed(3));
        }
        if(age===119){
            requireState(!emit||sampled.size===6,'missing panel readback');
            requireState(!s.panel.steering(1)&&s.exceptionCount===0,'release');
            report('elapsed '+(Date.now()-began)+'ms in '+frame+' frames');
            report('Start, checkpoints, respawn, three switches, Level2 movement PASS');
            done=true;
        }
        return result;
    }
    return function(s,send,entries,comfort,output){
        if(done)return result;
        emit=send;
        frame++;
        requireState(frame<7200&&!s.exceptionCount,'simulation');
        const shot=frame===18?'menu':frame===94?'start':frame===400?'climb':releaseAt&&frame===releaseAt?'gate':
            entry&&frame===entry+56?'arrival':entry&&frame===entry+106?'travel':'';
        observe(s,output,shot);
        if(frame>=30&&frame<=33){
            const button=s.find('StartButton');
            requireState(button&&s.active(button),'missing menu');
            aim(s,button,frame===31||frame===32);
        }
        if(frame===34){
            if(send)send({slot:2,held:false,cancel:true});
            else s.spatial.update({slot:2,cancel:true});
            report('released Start '+frame);
        }
        if(frame<90)return result;
        const actor=s.find('Ellen');
        if(!actor||!s.active(actor)){
            requireState(frame>90&&index>=route.length-3&&!entry,'no player');
            return result;
        }
        const p=s.world(actor).p,c=actor.scripts.find(v=>v.$type==='Gamekit3D.PlayerController');
        requireState(c&&Number.isFinite(p.x+p.y+p.z),'invalid pose');
        if(stage(s)==='Level2'){
            result.frameDelta=1/30;
            return levelTwo(s,actor,c,p);
        }
        if(!player){
            player=actor;
            home=c.m_CurrentCheckpoint?.$node;
            firstCam=s.doc.camera;
            counts=s.find('SwitchCounter')?.scripts?.find(v=>v.$type.endsWith('.GameplayCounter'));
            requireState(stage(s)==='Level1'&&home?.name==='Checkpoint1'&&counts&&boxStates()===0,'first checkpoint');
            report('Level1 '+frame+' player '+player.id+' camera '+firstCam+' objects '+s.nodes.length);
        }
        const checkpointName=c.m_CurrentCheckpoint?.$node?.name;
        const step=+checkpointName?.slice(-1);
        if(step>checkpoint){
            requireState(step===checkpoint+1,'missed checkpoint '+step);
            checkpoint=step;
            report('checkpoint '+step+' at '+frame);
        }
        if(previous!==boxStates()){
            requireState(boxStates()===previous+1&&checkpoint===5,'switch order');
            previous=boxStates();
            report('switch '+previous+' at '+frame);
            if(previous===1)releaseAt=frame+19;
        }
        if(respawned&&c.m_Respawning){
            if(!waiting){
                report('retry '+frame+' from '+checkpoint);
                if(s.panel.steering(1))steer(s,0,0);
                if(fire||jump)pointer(s,.51,.53,false);
                waiting=true;
                fire=jump=airborne=false;
                anchor=null;
                elapsed=hold=0;
            }
            return result;
        }
        if(waiting){
            const nodes={Checkpoint1:0,Checkpoint2:9,Checkpoint3:index<23?15:26,Checkpoint4:31,
                Checkpoint5:boxStates()===3?75:boxStates()>=2?67:39};
            requireState(nodes[checkpointName]!==undefined,'checkpoint '+checkpointName);
            index=nodes[checkpointName];
            waiting=false;
        }
        if(c.m_Respawning&&!fell){
            fell=true;
            if(s.panel.steering(1))steer(s,0,0);
            report('fall '+frame);
        }
        if(fell&&!respawned&&!c.m_Respawning){
            respawned=true;
            const spawn=s.world(home).p;
            const error=Math.hypot(p.x-spawn.x,p.y-spawn.y,p.z-spawn.z);
            requireState(home===c.m_CurrentCheckpoint?.$node&&error<3,'respawn');
            report('respawn '+frame+' error '+error.toFixed(3));
        }
        if(!fell){steer(s,0,-1);return result}
        if(!respawned)return result;
        result.frameDelta=1/10;
        if(!armed&&c.canAttack){armed=true;report('staff '+frame)}
        if(!attackSeen&&armed&&c.m_InCombo){attackSeen=true;report('combo '+frame)}
        if(!airborne&&jump&&!c.m_IsGrounded&&c.m_VerticalSpeed>0)airborne=true;
        if(airborne&&c.m_IsGrounded){airborne=false;jumps++}
        let node=route[index];
        if(node){
            const [x,z,r=1,,,t=0]=node;
            if(t?elapsed>=t:dist(p,x,z)<=r){
                if(index%5===0||index>=74)report('point '+index+' at '+frame);
                index++;elapsed=0;node=route[index];anchor=null;hold=0;
            }
        }
        requireState(node&&elapsed<510,'stalled at point '+index);
        const [x,z,r,air=0,power=1,t,cadence=0,combo=0]=node;
        const clear=combo>0&&elapsed%180>=6&&elapsed%180<6+combo;
        const attack=!combo||clear?cadence:0;
        const speed=clear?0:power;
        const theta=(c.cameraSettings?.m_KeyboardOrbitalFollow?.HorizontalAxis?.Value||0)*Math.PI/180;
        const a=Math.atan2(x-p.x,z-p.z)-theta;
        if(speed>0)steer(s,Math.sin(a)*speed,Math.cos(a)*speed);
        else if(s.panel.steering(1))steer(s,0,0);
        if(!anchor||dist(p,anchor.x,anchor.z)>.54||!c.m_IsGrounded||!speed||attack)anchor={x:p.x,z:p.z,at:frame};
        if(frame-anchor.at>=8&&!jump&&c.m_ReadyToJump&&c.m_ForwardSpeed>0){
            hold=frame+7;
            anchor=null;
        }
        const wants=air>elapsed||hold>frame;
        if(wants||jump)key(s,'space',wants);
        jump=wants;
        const hit=attack&&(elapsed-(clear?6:0))%attack<3&&!jump;
        if(hit||fire)pointer(s,.51,.53,!!hit);
        fire=hit;
        elapsed+=3;
        return result;
    };
})();
