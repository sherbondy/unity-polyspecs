// Poke left and ray right through the normal physical screen mapping.
// No direct gameplay calls. Wait for an actual settled portrait before capture.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const actions=[
        [1,2,1,0],[-1,1,-1,0],
        [0,1,0,0],[-2,2,-1,1],
        [2,2,2,1],[-2,1,-1,2],
        [1,1,1,2],[-2,2,-1,3],[-3,1,-1,0]
    ];
    let leg=0,step=0,frame=0,done=false,hold=0;
    const saved=[];
    function check(value,what){
        if(!value)throw Error("Field Notes step "+leg+"/"+step+" "+what);
    }
    function signature(t){
        let h=0;
        for(let i=0;i<t.cpu.length;i+=37)h=(h*31+t.cpu[i])|0;
        return h;
    }
    return function(s,send){
        if(done||++frame<6)return;
        if(frame>1100)throw Error('Field Notes timed out at '+leg);
        const g=s.find('Field Notes').scripts[0];
        const [target,slot,focus,count]=actions[leg];
        const key=target===-1?g.wide:target===-2?g.shutter:target===-3?g.reset:g.subjects[target].key;
        if(step===3){
            send({slot,cancel:true});step++;return;
        }
        if(step===4){
            check(g.focus===focus&&g.count===count,"focus "+g.focus+" count "+g.count);
            check(g.score.$node.label.text===count+" / 3","display "+g.score.$node.label.text);
            if(target===-2){
                const id=actions[leg-1][0],t=g.album[id];
                check(t&&t.created&&t.cpu&&t.cpu.length===256*144*4,"missing print "+id);
                check(g.prints[id].$node.parts[0].texture===t.id&&g.prints[id].$node.visible,"invisible print");
                saved.push([t,signature(t)]);
            }
            if(target===-3){
                check(!g.complete&&g.album.every(x=>!x)&&g.prints.every(p=>!p.$node.visible),"reset");
                check(saved.every(([t])=>!t.created),"released textures");
                done=true;
                print("[PolySpecs] Field Notes | ray, poke, zoom out, three distinct captures and reset PASS");
                return;
            }
            leg++;step=0;
            return;
        }
        if(step===0){
            if(target>=0&&!s.active(key.$node))return;
            if(target===-2&&(!g.ready||++hold<5))return;
            if(target===-3){
                if(++hold<32)return;
                check(g.complete&&g.resetLabel.$node.label.text==='Again',"completion");
                check(saved.length===3&&saved.every(([t,h])=>signature(t)===h),"frozen album");
                check(new Set(saved.map(a=>a[1])).size===3,"duplicate pictures");
            }
            hold=0;
        }
        if(step===1){
            check(key.colorState===1||key.colorState===4,"hover "+key.colorState);
            if(target>=0)check(g.hover===target,"bracket preview "+g.hover);
        }
        if(step===2)check(key.colorState===2,"press "+key.colorState);
        const p=s.world(key.$node).p,held=step===1;
        const z=s.doc.screenDistance||112,width=s.doc.screenWidth||52*Math.min(1,z/112);
        const x=p.x*width/12.8,y=p.y*width/12.8;
        if(slot===1){
            const joints=[];
            for(let j=0;j<26;j++)joints.push(x,y,z-(held?.2:2.6),0,0,0,1);
            send({slot,mode:1,held:false,ray:[0,0,0,0,1,0],mask:67108863,estimated:2,joints});
        }else send({slot,held,strength:+held,ray:[0,0,0,x,y,z]});
        step++;
    };
})();
