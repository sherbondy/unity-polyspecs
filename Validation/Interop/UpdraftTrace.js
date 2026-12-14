// Feed normalized world-space hand samples through the same input path as
// the Lens. No writes to game fields, commands, or direct event invocation.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const stops=[[0,3],[4,1],[2,4]],steps=[];
    let at=0,frames=0,wait=0,done=false;
    const step=fn=>steps.push(fn);
    function check(ok,why){
        if(!ok)throw Error("Updraft "+at+" "+why);
    }
    function aim(s,send,name,slot,stop,down,touch=false){
        const node=s.find(name),p=s.world(node).p;
        const a=(stop-2)*31*Math.PI/180;
        const x=p.x+(name==='Heading'?.112*Math.sin(a):name==='Lift'?.09*(stop-2):0);
        const y=p.y+(name==='Heading'?.112*Math.cos(a):0);
        const z=p.z-.052,r=z+2.15,m=Math.hypot(x,y,r),held=down&&!touch;
        const tip=touch?[x,y,z-(down?0:.055)]:[slot===1?-.25:.25,-.65,-1.5];
        const joints=[];
        for(let j=0;j<26;j++){
            const dz=j<2?-.11:(j-2)%5<4?.02*((j-2)%5-3):-.11;
            joints.push(tip[0],tip[1],tip[2]+dz,0,0,0,1);
        }
        send({slot,x:.5,y:.5,held,mode:1,ray:[0,0,-2.15,x/m,y/m,r/m],
            point:tip,rotation:[0,0,0,1],strength:+held,joints,mask:67108863,estimated:2});
    }
    function off(s,send){
        send({slot:1,cancel:true});send({slot:2,cancel:true});
    }
    const key=(name,poke,blocked=false)=>{
        const target=s=>s.find(name).target;
        const post=down=>(s,send)=>aim(s,send,name,2,0,down,poke);
        step(post(false));
        step((s,send)=>{
            check(target(s).hover>0,name+" hover");
            post(true)(s,send);
        });
        step((s,send)=>{
            check(blocked?target(s).pressure===0:target(s).pressure>0,name+" press");
            post(false)(s,send);
        });
        step(off);
    };
    const fresh=(s,send,g)=>{
        check(!g.complete&&!g.flying&&g.delivered===0&&g.heading.value===2&&g.lift.value===0,"restart");
        check(!g.readyKey.$node.active&&!g.flare.$node.active,"switches");
        check(!g.lights.some(x=>x.$node.active)&&!g.progress.some(x=>x.$node.active),"lamps");
    };
    key('Launch',false,true);step(fresh);
    step((s,send)=>aim(s,send,'Heading',1,2,true));
    step((s,send)=>aim(s,send,'Heading',1,4,true));
    step((s,send,g)=>{
        check(g.heading.value===4&&g.heading.halo.$node.active,"drag");
        off(s,send);
    });
    step(fresh);
    function route(index,restart){
        const [wind,lift]=stops[index];
        function pair(active,h,w){
            return (s,send)=>{
                aim(s,send,"Heading",1,h,active,index===1);
                aim(s,send,"Lift",2,w,active,index!==1);
            };
        }
        step((s,send,g)=>{
            check(g.heading.target===wind&&g.lift.target===lift,"stops "+index);
            pair(false,2,2)(s,send);
        });
        step(pair(true,2,2));
        step(pair(true,wind,lift));
        step((s,send,g)=>{
            check(g.heading.pressure>0&&g.lift.pressure>0,"two hands");
            check(g.heading.value===wind&&g.lift.value===lift,"match "+g.heading.value+" "+g.lift.value);
            check(g.heading.matched.$node.active&&g.lift.matched.$node.active&&g.readyKey.$node.active,"mint");
            pair(false,wind,lift)(s,send);
        });
        step(off);
        key('Launch',index!==1);
        step((s,send,g)=>{
            check(g.flying&&g.flare.$node.active&&!g.readyKey.$node.active,"launch");
            if(g.elapsed<.3)return false;
            check(g.balloon.$node.p.y>.16,"ascent");
        });
        if(restart){
            key("Reset",false);step(fresh);
            return;
        }
        step((s,send,g)=>{
            if(g.flying)return false;
            check(g.delivered===index+1&&!!g.complete===(index===2),"delivery");
            check(g.lights[index].$node.active&&g.progress[index].$node.active,"beacon");
            check(!g.flare.$node.active&&g.heading.hover===0&&g.lift.hover===0,"exit");
        });
    }
    route(0,true);
    for(let i=0;i<3;i++)route(i,false);
    step((s,send,g)=>check(g.action.$node.label.text==="Done"&&g.counter.$node.label.text==="3 / 3","win"));
    key("Reset",true);
    step(fresh);
    return function(s,send){
        if(done||++frames<6)return;
        if(++wait>660)throw Error("Updraft timeout "+at);
        if(steps[at](s,send,s.find("Updraft").scripts[0])===false)return;
        wait=0;
        if(++at===steps.length){
            done=true;
            print("[PolySpecs] Updraft | hover, cancelled drag, two hands, ray, poke, midair reset and 3 deliveries PASS");
        }
    };
})();
