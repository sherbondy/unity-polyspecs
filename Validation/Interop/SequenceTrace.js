// Each level starts with fresh input. Only the launch clock, load frames,
// and original game controls are supplied by the Unity player harness.
function polyExtension(){}
polyExtension.initialFrame=polySessions.initial;
polyExtension.beforeTick=(function(){
    const {frames,games,rate,seed}=polySessions;
    const frameStep={frameDelta:1/rate};
    let last;
    const intervals=[];
    let current=0,step=0,frame=0,at=0,board,stage,scene,route,done=false,live=false,clock=frames[0];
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
        return {scene:s.scenes?.loaded[s.scenes.loaded.length-1]?.name||route.scene,frame,step,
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
        if(done)return frameStep;
        const now=Number(getRealTimeNanos());
        if(last!=null)intervals.push(Math.round((now-last)/1000));
        last=now;
        const call=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
        if(!stage){
            stage=call('GetActiveScene');
            if(stage.name!=='Stage'||s.doc.scenes.length!==8||frames.length!==6||games.length!==6)
                throw Error('Sequence startup');
        }else if(s.time.frameCount!==clock-1||s.exceptionCount)throw Error('Sequence frame '+clock);
        if(live){
            if(frame===1){
                scene=call('GetSceneByName',route.scene);
                if(!scene.loaded||s.scenes.loaded.length!==2||!call('SetActiveScene',scene))
                    throw Error('Sequence load '+route.scene);
            }
            const state=route.steps[step];
            if(at===state.frames||state.until>0&&points(s)?.[0]>=state.until){
                print('[PolySpecs] Sequence data '+JSON.stringify({label:route.label,...sample(s)}));
                at=0;
                if(++step===route.steps.length){
                    press(s,send,'');board=null;
                    if(++current===games.length){
                        if(s.scenes.loaded.length!==1||call('GetActiveScene').name!=='MazeLevel1')
                            throw Error('Sequence destination');
                        done=true;
                        for(let start=0;start<intervals.length;start+=75)
                            print('[PolySpecs] Sequence intervals '+start+' '+JSON.stringify(intervals.slice(start,start+75)));
                        s.apiUsage?.emit(value=>print('[PolySpecs] '+value));
                        print('[PolySpecs] Sequence | six routes, seven levels complete');
                        return frameStep;
                    }
                    if(!call('SetActiveScene',stage)||!call('UnloadSceneAsync',scene))throw Error('Sequence unload '+route.label);
                    live=false;
                }
            }
        }
        if(!live){
            if(clock>frames[current])throw Error('Missed launch '+current);
            if(clock===frames[current]){
                route=games[current];at=frame=step=0;
                if(s.scenes.loaded.length!==1||call('GetActiveScene')!==stage)throw Error('Sequence residency '+current);
                if(typeof polySceneRandom==='function')s.call('Random','InitState',null,[seed]);
                call('LoadScene',route.scene,1);
                live=true;
            }
        }
        if(live){
            // Opening neutral frame can precede the first panel mount.
            const keys=route.steps[step].keys;
            if(frame||s.panel)press(s,send,keys);
            else if(keys!=='.')throw Error('Expected a neutral first frame');
            at++;frame++;
        }
        clock++;
        return frameStep;
    };
})();
