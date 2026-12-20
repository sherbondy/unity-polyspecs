// Press all four of CameraMagnets' dynamically created controls through
// the game screen. Walk and jump with separate pointers. Keep game time live.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,checks=0,s,send,board,cam,player,targets,buttons,start,initial,done=false,peak=0;
    const samples=[],switches=[],maxima=[0,0,0],intervals=[];
    const crossings=[-7,-2,3,5.6,8.9,11.5,13.5];
    let prev=null;
    function check(test,name){
        if(!test)throw Error('Magnets '+frame+' '+name);
        checks++;
    }
    function aim(slot,x,y,held){
        send({slot,held,strength:+held,ray:[0,0,0,(x-.5)*board.width,(y-.5)*board.height,board.distance]});
    }
    function read(i,on){
        const p=s.world(player).p;
        const flags=[+cam.projection.ortho,...targets.slice(1).map(t=>+!!s.active(t.Object.$node))];
        check(flags.every((v,j)=>v===(j===i?+on:1)),'projection or magnets '+i);
        check(Math.abs(p.x-start.x)<.05&&Math.abs(p.y-start.y)<.05,'UI press also moved player');
        switches.push(...flags);
    }
    return function(state,submit){
        if(done)return;
        s=state;send=submit;
        if(s.exceptionCount||++frame>1500)throw Error('Magnets did not finish');
        if(frame<12)return;
        if(frame===12){
            board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth,s.doc.screenPoke);
            cam=s.find('Main Camera');player=s.find('Player');
            targets=s.find('TargetGroup').scripts.find(x=>x.$type.endsWith('.CinemachineTargetGroup')).Targets;
            buttons=s.find('HelpUI').scripts.find(x=>x.$type.endsWith('.SamplesDynamicUI')).m_DynamicElements;
            check(buttons.length===4&&targets.length===4,'dynamic interface');
            start=s.world(player).p;initial=s.world(cam).p;
            read(0,true);
        }
        if(frame<76){
            const t=(frame-12)%8,index=Math.floor((frame-12)/16);
            if(t<=4){
                const p=s.call('Camera','WorldToViewportPoint',cam.components.Camera,[s.world(buttons[index].node).p]);
                aim(2,p.x,p.y,t===2||t===3);
            }else if(t===7)read(index,(frame-12)%16>=8);
            return;
        }
        if(typeof getRealTimeNanos==='function'){
            const now=Number(getRealTimeNanos());
            if(prev!==null)intervals.push(Math.round((now-prev)/1000));
            prev=now;
        }
        const p=s.world(player).p,eye=s.world(cam).p;
        const weights=targets.slice(1).map(t=>t.Weight);
        if(![p.x,p.y,eye.x,eye.y,...weights].every(Number.isFinite))throw Error('Non-finite magnet target');
        for(let i=0;i<3;i++)maxima[i]=Math.max(maxima[i],weights[i]);
        peak=Math.max(peak,p.y-start.y);
        const remaining=samples.length<crossings.length;
        if(remaining&&p.x>=crossings[samples.length]){
            samples.push([p.x,p.y,eye.x,eye.y,...weights]);
        }
        if(samples.length<crossings.length){
            aim(1,frame===76 ? .26 : .4,.36,true);
            aim(2,.77,.28,p.x>=4.52&&p.x<5.5);
            return;
        }
        aim(1,.4,.36,false);aim(2,.77,.28,false);
        check(peak>1.4&&Math.abs(p.y-start.y)<.1,'jump and landing');
        check(p.x-start.x>26&&eye.x-initial.x>21,'player and camera distance');
        check(maxima[0]>1&&maxima[1]>15&&maxima[2]>3,'three target weights');
        check(eye.x<p.x-1&&cam.projection.ortho,'confined orthographic camera');
        s.apiUsage.emit(value=>print('[PolySpecs] '+value));
        print('[PolySpecs] Magnets switches '+JSON.stringify(switches));
        for(const row of samples)print('[PolySpecs] Magnets row '+JSON.stringify(row));
        for(let i=0;i<intervals.length;i+=90)
            print('[PolySpecs] Magnets pace '+i+' '+JSON.stringify(intervals.slice(i,i+90)));
        print('[PolySpecs] Magnets | '+checks+' checks, '+switches.length+' states, '+samples.length+' crossings, camera targets PASS');
        done=true;
    };
})();
