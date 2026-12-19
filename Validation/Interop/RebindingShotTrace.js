// Drive the installed Rebinding UI mini-game exclusively through its
// gamepad bindings. The sample owns spawning, collisions and cleanup.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let complete=false,turn=-10,last=-20,target=null,hit=null,cleanup=0;
    const log={spawn:0,shot:0,bullet:0,hit:0,pooled:0,burst:0,trails:0,peak:0,source:0,draws:0,cleanup:0};
    function mark(event,frame){
        if(log[event])return;
        log[event]=frame;
        print('[PolySpecs] Shot event '+event+' '+frame);
    }
    function first(s,name){
        for(const n of s.nodes)if(!n.prefab&&!n.dead&&s.active(n))
            for(const script of n.scripts)if(script.$type===name)return n;
        return null;
    }
    const prefix='InputSystem.Samples.RebindUI.';
    return function(s){
        if(complete)return;
        const i=s.time.frameCount;
        if(i>750||s.exceptionCount)throw Error('Shot replay could not finish');
        if(!i)return;
        if(!target){
            target=first(s,prefix+'Enemy');
            if(!target)return;
            mark('spawn',i);
        }
        if(!hit){
            if(!log.bullet&&first(s,prefix+'Bullet'))mark('bullet',i);
            hit=first(s,'Explosion');
            if(hit){
                mark('hit',i);
                s.actions.setGamepad(null);
            }
        }
        if(!hit){
            const player=first(s,prefix+'Player');
            if(!player)throw Error('Player lost before the shot');
            const pad={};
            if(i-turn>=3&&s.time.deltaTime>0){
                const {p,q}=s.world(player),destination=s.world(target).p;
                const angle=Math.atan2(destination.x-p.x,destination.y-p.y)+2*Math.atan2(q.z,q.w);
                const delta=(angle*180/Math.PI+540)%360-180;
                if(Math.abs(delta)>1.1){
                    pad.rightStick=[Math.max(-1,Math.min(1,delta/(300*s.time.deltaTime))),0];
                    turn=i;
                }else if(i-last>11){
                    pad.rightTrigger=1;
                    mark('shot',i);
                    last=i;
                }
            }
            s.actions.setGamepad(pad);
            return;
        }
        if(!target.dead&&!s.active(target))mark('pooled',i);
        if(!hit.dead){
            const count=hit.fx.items.length;
            log.burst=Math.max(log.burst,count);
            const batch=hit.fx.submitted;
            if(batch&&batch.triangles>0){
                mark('trails',i);
                log.source=Math.max(log.source,batch.source);
                log.peak=Math.max(log.peak,batch.triangles);
                log.draws++;
            }
            return;
        }
        mark('cleanup',i);
        if(++cleanup<9)return;
        complete=true;
        s.host.flushIntervals();
        print('[PolySpecs] Shot report '+JSON.stringify(log));
        print('[PolySpecs] Shot finished');
    };
})();
