// Replay only through the physical hand controls below the game screen.
// The host and Lens run this same observer against the original C# scripts.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const route=polyRoute;
    let part=0,at=0,frame=0,last=null,finished=false,board;
    const periods=[];
    function active(s,name){
        return s.nodes.find(n=>n.name===name&&n.on&&!n.prefab);
    }
    function points(s){
        return active(s,'UserInterface')?.scripts.find(t=>t.$type.endsWith('.UIScript'))?.scores;
    }
    function sample(s){
        const count=type=>s.nodes.reduce((total,n)=>total+(n.on&&!n.prefab&&n.scripts.some(t=>t.$type.endsWith(type))?1:0),0);
        const scores=points(s);
        if(!scores)throw Error('No scoreboard at frame '+frame);
        const poses=[];
        for(const name of route.watch){
            const n=active(s,name),w=n&&s.viewWorld(n);
            if(!n){poses.push(0,0,0,0);continue}
            const {x,y,z,w:a}=w.q;
            poses.push(1,w.p.x,w.p.y,Math.atan2(2*(a*z+x*y),1-2*(x*x+z*z))*180/Math.PI);
        }
        return {scene:s.scenes?.loaded[s.scenes.loaded.length-1]?.name||route.scene,frame,step:part,
            score:scores[0],other:scores[1],win:+!!active(s,'WinPanel'),loss:+!!active(s,'GameOverPanel'),
            coins:count('.CollectableAttribute'),items:count('.ResourceAttribute'),bullets:count('.BulletAttribute'),poses};
    }
    function press(s,send,keys){
        if(!board)board=polyScreenMapping(s.doc.aspect,s.doc.screenDistance,s.doc.screenWidth);
        function point(slot,x,y,held){
            send({slot,strength:+held,held,ray:[0,0,0,x,y-board.height*.5,board.distance]});
        }
        for(let i=0;i<2;i++){
            const token=i===1&&keys.includes('!')?'space':null;
            const slot=i+1;
            const b=s.panel.buttons.find(x=>token?x.key===token:x.stick&&x.index===i);
            if(!b||!keys||i===1&&!token&&!/[WASD]/.test(keys)&&!keys.endsWith('.')){point(slot,0,0,false);continue}
            if(token){point(slot,b.x,b.y,true);continue}
            const pad=s.panel.sticks[i];
            const key=c=>keys.includes(i?c.toUpperCase():c);
            const dx=key('d')-key('a'),dy=key('w')-key('s');
            if(!pad.anchor&&(dx||dy))throw Error('Movement has no grip '+frame+' / '+i);
            point(slot,b.x+6*dx,b.y+6*dy,true);
        }
    }
    return function(s,send){
        if(finished)return;
        const now=Number(getRealTimeNanos());
        if(last!=null&&frame>5)periods.push(Math.round((now-last)/1000));
        last=now;
        if(!frame){
            // Unity starts these additive scenes on the existing game clock.
            // Time.time can determine a shot cooldown at the next float boundary.
            s.time.time=s.time.unscaledTime=route.clock[0];
            s.time.fixedTime=s.time.fixedUnscaledTime=route.clock[1];
            if(typeof polySceneRandom==='function')s.call('Random','InitState',null,[route.seed]);
        }
        const stage=route.steps[part];
        if(frame&&(at===stage.frames||stage.until>0&&points(s)?.[0]>=stage.until)){
            print('[PolySpecs] Route data '+JSON.stringify(sample(s)));
            at=0;
            if(++part===route.steps.length){
                finished=true;
                for(let j=0;j<periods.length;j+=75)print('[PolySpecs] Route intervals '+j+' '+JSON.stringify(periods.slice(j,j+75)));
                s.apiUsage?.emit(value=>print('[PolySpecs] '+value));
                print('[PolySpecs] Route | '+route.label+' controls complete');
                return;
            }
        }
        press(s,send,route.steps[part].keys);
        at++;frame++;
        return {frameDelta:1/route.rate};
    };
})();
