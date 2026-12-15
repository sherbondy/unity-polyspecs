// Compare the two walkers with Unity data while driving only hand input.
// strideReference contains the first cycle at 60 Hz, plus the loop boundary.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const steps=[];
    let id=0,frames=0,done=false,peak=0,count=0;
    function check(pass,step){if(!pass)throw Error("Stride Sync "+id+": "+step);}
    function measure(s,actor,index){
        if(!actor.speed)return;
        const t=actor.layers[0].current.t;
        const loops=Math.floor(t),time=(t-loops)*60;
        const a=Math.min(59,Math.floor(time)),f=time-a;
        const values=strideReference[index],stride=values[60*12]-values[0];
        const observed=[actor.$node];
        for(const bone of [0,5,6])observed.push(s.animation.call("Animator","GetBoneTransform",actor,[bone]).$node);
        for(let j=0;j<observed.length;j++){
            const p=s.world(observed[j]).p,k=a*12+j*3;
            const target=i=>values[k+i]+f*(values[k+i+12]-values[k+i]);
            const error=Math.hypot(p.x-target(0)-stride*loops,p.y-target(1),p.z-target(2));
            peak=Math.max(peak,error);
            check(error<.001,"walker "+index+" pose "+j+" at "+time+" error "+error);
            count++;
        }
    }
    function sendKey(s,send,g,lane,down,poke){
        const slot=lane===0?1:2;
        const c=s.world(g.keys[lane].$node).p;
        const sy=-.275637356,cz=.961261696;
        const x=c.x,y=c.y-sy*.052,z=c.z-cz*.052;
        const d=Math.hypot(x,y-.51,z+2.84),gap=down?0:.055;
        const tip=poke?[x,y-sy*gap,z-cz*gap]:[-.36,.09,-1.69],joints=[];
        for(let i=0;i<26;i++){
            const dz=i<2?-.11:(i-2)%5<4?.02*((i-2)%5-3):-.11;
            joints.push(tip[0],tip[1]+sy*dz,tip[2]+cz*dz,0,0,0,1);
        }
        const held=down&&!poke;
        send({slot,x:.5,y:.5,held,mode:1,ray:[0,.51,-2.84,x/d,(y-.51)/d,(z+2.84)/d],
            point:tip,rotation:[0,0,0,1],strength:+held,joints,mask:67108863,estimated:2});
    }
    function lost(s,send){send({slot:1,cancel:true});send({slot:2,cancel:true});}
    function key(lane,poke,cancel){
        steps.push((s,send,g)=>sendKey(s,send,g,lane,false,poke));
        steps.push((s,send,g)=>{
            check(g.keys[lane].lift>0,"hover "+lane);
            sendKey(s,send,g,lane,true,poke);
        });
        steps.push((s,send,g)=>{
            check(g.keys[lane].depth>0,"press "+lane);
            if(cancel)lost(s,send);else sendKey(s,send,g,lane,false,poke);
        });
        steps.push(lost);
    }
    function start(s,send,g){
        check(!g.mintMoving&&!g.amberMoving&&!g.complete&&!g.won,"ready");
        check(Math.abs(g.mint.$node.p.x+.866)<.0001&&Math.abs(g.amber.$node.p.x+.866)<.0001,"start lines");
        check(g.lead>1&&g.lead<1.7,"distinct Avatar scales");
    }
    steps.push(start);key(0,false,true);steps.push(start);key(0,false,false);
    steps.push((s,send,g)=>{
        check(g.mintMoving&&!g.amberMoving,"first launch");
        if(g.elapsed<g.lead-3*s.time.deltaTime)return false;
    });
    key(1,true,false);
    steps.push((s,send,g)=>{
        check(g.amberMoving&&g.mintMoving,"second launch");
        if(!g.complete)return false;
        const mover=g.mint.$node.scripts.find(r=>r.$type.endsWith(".StrideDriver"));
        check(mover&&mover.frames>80&&mover.distance>1.7,"OnAnimatorMove");
        check(g.won&&g.gap<=.2&&g.finish.$node.active,"finish window "+g.gap);
        check(count>=800,"motion coverage "+count);
    });
    key(2,true,false);steps.push(start);
    return function(s,send){
        if(done||++frames<8)return;
        if(frames>3200)throw Error("Stride Sync timeout "+id);
        const game=s.find("Stride Sync").scripts.find(r=>r.$type.endsWith(".StrideSync"));
        measure(s,game.mint,0);measure(s,game.amber,1);
        if(steps[id](s,send,game)===false)return;
        if(++id===steps.length){
            done=true;
            print("[PolySpecs] Stride Sync | "+count+" root, hip and foot positions vs Unity, peak "+peak+" m PASS");
            print("[PolySpecs] Stride Sync | two Avatars, one clip, cancel, pinch, poke, finish and reset PASS");
        }
    };
})();
