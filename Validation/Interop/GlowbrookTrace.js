// Use the regular input extension for a complete round. No game methods are
// called by the test. Each sequence hovers, presses, releases and withdraws.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const actions=[
        [3,2,0,0,1],[1,2,1,1,1],[2,1,2,2,1],[3,2,2,2,2],
        [-1,1,2,2,2],[3,2,3,3,2],[2,1,2,3,2],[-1,2,2,3,2],[0,2,0,3,2],[-2,1,0,0,0]
    ];
    let leg=0,step=0,frame=0,links=0,prior=false,done=false,seen=0;
    function check(value,what){
        if(!value)throw Error("Glowbrook step "+leg+"/"+step+" "+what);
    }
    return function(s,send){
        if(done||++frame<4)return;
        if(frame>4000)throw Error('Glowbrook timed out');
        const g=s.find('Glowbrook').scripts[0];
        const [target,slot,at,lights,blocked]=actions[leg];
        const key=target===-1?g.swap:target===-2?g.reset:g.keys[target].key;
        let p=s.world(key.$node).p;
        // The first successful ray lands on the actual light. The first
        // poke lands above its numbered tag, inside uGUI raycastPadding.
        if(leg===1)p=s.world(g.insects[0].$node).p;
        if(leg===2)p={x:p.x,y:p.y+1.3,z:p.z};
        if(g.frog.arc&&!prior)links++;
        prior=!!g.frog.arc;
        if(step===3){
            send({slot,cancel:true});step++;return;
        }
        if(step>3){
            if(g.travelling)return;
            check(g.at===at&&g.gathered===lights&&g.blocked===blocked,
                "at "+g.at+" gathered "+g.gathered+" blocked "+g.blocked);
            check(g.score.$node.label.text===lights+" / 3","score");
            if(target===-1)check(!!g.east===(leg===4),"switch");
            if(leg===8){
                check(g.won&&g.moves===5&&links===4,"completion and crossings "+links);
                check(g.resetLabel.$node.label.text==="Again","replay");
            }
            if(++leg===actions.length){
                check(!g.won&&!g.east&&!g.moves&&g.insects.every(n=>n.$node.active)&&seen>=5,"reset");
                done=true;
                print("[PolySpecs] Glowbrook | ray, poke, four crossings, three fireflies, home and reset PASS");
                return;
            }
            step=0;return;
        }
        if(step===1){
            check(key.colorState===1||key.colorState===4,"hover "+key.colorState);
            if(target>=0){
                check(g.preview===target,"destination preview");
                const route=g.trail.$node.line;
                if(route&&route.points&&route.points.length>=2)seen++;
            }
        }
        if(step===2)check(key.colorState===2,"press "+key.colorState);
        const held=step===1;
        if(slot===1){
            const z=p.z-(held?0:.65),joints=[];
            for(let i=0;i<26;i++)joints.push(p.x,p.y,z-1.1,0,0,0,1);
            for(let digit=0;digit<5;digit++)for(let j=0;j<4;j++)
                joints[7*(5*digit+j+2)+2]=z+.2*(j-3);
            send({slot,mode:1,x:.5,y:.5,held:false,ray:[0,0,-29,0,1,0],point:[p.x,p.y,z],
                strength:0,rotation:[0,0,0,1],mask:67108863,estimated:2,joints});
        }else send({slot,x:.5,y:.5,held,strength:+held,ray:[0,0,-29,p.x,p.y,29+p.z]});
        step++;
    };
})();
