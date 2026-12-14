// Only input poses and button state cross into the sample. Inspect the game,
// terrain and mesh results without writing a gameplay field.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let at=0,frames=0,wait=0,done=false;
    const steps=[];
    const step=f=>steps.push(f);
    function check(ok,why){if(!ok)throw Error("Breakwater step "+at+" "+why);}
    function aim(s,send,g,id,down,poke,slot){
        const c=s.world(g.keys[id].$node).p;
        const n=[0,-.573576436,.819152044];
        const x=c.x,y=c.y-n[1]*.056,z=c.z-n[2]*.056;
        const d=Math.hypot(x,y-1.34,z+2.28);
        const gap=down?0:.055;
        const tip=poke?[x,y-n[1]*gap,z-n[2]*gap]:[slot===1?-.29:.29,.13,-1.64];
        const joints=[];
        for(let j=0;j<26;j++){
            const dz=j<2?-.11:(j-2)%5<4?.02*((j-2)%5-3):-.11;
            joints.push(tip[0],tip[1]+dz*n[1],tip[2]+dz*n[2],0,0,0,1);
        }
        const held=down&&!poke;
        send({slot,x:.5,y:.5,held,mode:1,ray:[0,1.34,-2.28,x/d,(y-1.34)/d,(z+2.28)/d],
            point:tip,rotation:[0,0,0,1],strength:+held,joints,mask:67108863,estimated:2});
    }
    function off(s,send){send({slot:1,cancel:true});send({slot:2,cancel:true});}
    function key(id,poke=false,both=false){
        const press=(s,send,g,down)=>{
            aim(s,send,g,id,down,poke,2);
            if(both)aim(s,send,g,2,down,!poke,1);
        };
        step((s,send,g)=>press(s,send,g,false));
        step((s,send,g)=>{
            check(g.keys[id].hover>0,id+" hover");
            press(s,send,g,true);
        });
        step((s,send,g)=>{
            const c=g.keys[id];
            check(c.pressure>0&&c.focusing.length===1&&c.focusBar.$node.active,id+" press and focus");
            if(both)check(g.keys[2].pressure>0&&g.keys[2].focusing.length===1,"left press");
            press(s,send,g,false);
        });
        step((s,send,g)=>{
            check(g.keys[id].focusing.length===1,id+" focus after release");
            off(s,send);
        });
    }
    function fresh(s,send,g){
        check(!g.sailing&&!g.won&&g.crossings===0&&g.turns===0&&g.selected===3,"reset");
        check(!g.open&&g.seabed.shape.data===g.shore.data,"authored channel");
    }
    function navigable(s,send,g){
        if(g.moving)return false;
        check(g.open&&g.keys[4].ready.$node.active,"open channel");
        for(let i=0;i<3;i++){
            const x=.36*(i-1)+.006;
            const hit=s.physics.castCollider(g.seabed,{origin:{x,y:.8,z:.003},direction:{x:0,y:-1,z:0}},2);
            check(hit&&hit.point.y<-.12&&!g.raised[i].$node.active,"draft at "+i);
        }
    }
    step(fresh);
    key(3,true);
    step((s,send,g)=>check(g.hint===0&&g.keys[0].outline.$node.active,"hint"));
    // Losing the hand while pinching must not toggle the bank.
    step((s,send,g)=>aim(s,send,g,0,true,false,2));
    step((s,send,g)=>{check(g.keys[0].pressure>0,"cancel setup");off(s,send);});
    step(fresh);
    key(0);step(navigable);key(4);
    step((s,send,g)=>check(g.sailing&&g.progress<1,"depart"));
    key(5,true);step(fresh);
    for(let i=0;i<3;i++){
        key(0,i===1,i>0);
        if(i===2)key(1,true);
        step(navigable);
        key(4,i!==1);
        step((s,send,g)=>{
            if(g.sailing)return false;
            check(g.crossings===i+1&&g.markers[i].$node.active,"delivery "+i);
        });
    }
    step((s,send,g)=>check(g.won&&g.turns===6&&g.sail.$node.label.text==="Again","arrival"));
    key(4);step(fresh);
    return function(s,send){
        if(done||++frames<6)return;
        if(++wait>640)throw Error("Breakwater timeout "+at);
        if(steps[at](s,send,s.find("Breakwater").scripts[0])===false)return;
        wait=0;
        if(++at===steps.length){
            done=true;
            print("[PolySpecs] Breakwater | focus, hint, cancelled pinch, two hands, poke, reset and three crossings PASS");
        }
    };
})();
