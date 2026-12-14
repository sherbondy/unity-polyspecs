// Drives the exported UI through its public input extension. No direct game calls.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,frame=0,leg=0,step=0,checks=0,prior=-1;
    const shots=[['sun',0,2],['moon',.235,1],['sun',.515,2],['moon',.659,1],['reset',.78,0]];
    function check(ok,detail){
        if(!ok)throw Error("Pocket Rail "+frame+" "+detail);
        checks++;
    }
    return function(s,send){
        if(done||++frame<4)return;
        if(frame>2800)throw Error("Route did not finish");
        const g=s.find("Pocket Rail").scripts[0];
        const progress=g.progress;
        if(leg===4&&step===3){
            check(!g.running&&!g.won&&!g.delivered&&g.cargo.every(c=>c.$node.active),"reset");
            check(g.score.$node.label.text==="0 / 5"&&g.resetLabel.$node.label.text==="Reset","reset signs");
            print("[PolySpecs] Pocket Rail | pinch, poke, five parcels, win and reset PASS");
            done=true;return;
        }
        const carriage=g.train.$node;
        check(Math.abs(carriage.p.x-(1.096*progress-.548))<.0001,"animation distance");
        check(progress>=prior&&g.loops===0,"continuous journey");
        prior=progress;
        if(progress>.21&&progress<.8)
            check(Math.abs(carriage.p.y-(.017+.145*(2*g.blend-1)))<.0001,"switch weight");
        const [button,threshold,slot]=shots[leg];
        if(leg===4){
            if(!g.won&&progress<.8)return;
            check(g.won&&g.delivered===5&&!g.running,"delivery");
            check(g.cargo.every(c=>!c.$node.active)&&g.score.$node.label.text==="5 / 5"&&g.resetLabel.$node.label.text==="Again","signs");
        }else if(progress<threshold)return;
        const key=g[button],p=s.world(key.$node).p;
        if(step===3){
            if(slot)send({slot,cancel:true});
            if(leg<4)check(g.running&&!!g.high===(button==="sun"),"route "+leg);
            leg++;step=0;return;
        }
        if(step===1&&slot)check(key.colorState===1||key.colorState===4,"hover "+leg);
        if(step===2&&slot)check(key.colorState===2,"contact "+leg);
        const held=step===1;
        if(slot===1){
            const z=p.z-(held?0:.055),joints=[];
            for(let i=0;i<26;i++)joints.push(p.x,p.y,z-.11,0,0,0,1);
            for(let digit=0;digit<5;digit++)for(let j=0;j<4;j++)
                joints[7*(5*digit+j+2)+2]=z+.02*(j-3);
            send({slot,mode:1,x:.5,y:.5,held:false,ray:[0,0,-2,0,1,0],point:[p.x,p.y,z],
                strength:0,rotation:[0,0,0,1],mask:67108863,estimated:2,joints});
        }else send({slot,x:.5,y:.5,held,strength:+held,ray:[0,0,-2.15,p.x,p.y,2.15+p.z]});
        step++;
    };
})();
