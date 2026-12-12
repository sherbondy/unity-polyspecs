// Automated Orbit Foundry acceptance only. Never included in a sample Lens.
// Exercise the exported program and read the resulting Lens SceneObjects.
function polyExtension(){}
(function(){
    let frame=0,time=0,done=false;
    function find(name,parent){
        for(let i=1;i<=512;i++){
            const obj=global.PolySpecs.object(i);
            if(obj&&obj.name===name&&(!parent||obj.getParent()===parent))return obj;
        }
        throw Error("Missing "+name);
    }
    function check(value,label){
        if(!value){done=true;throw Error("[PolySpecs] FAIL "+label)}
    }
    function sample(x,y,z,held,folded){
        const joints=[];
        for(let i=0;i<26;i++)joints.push(x,y,z-.11,0,0,0,1);
        for(let f=0;f<5;f++)for(let i=0;i<4;i++){
            const j=(f*5+i+2)*7,fold=folded&&f>=3;
            // A straight digit bent only at the knuckle. The old chord-length
            // detector classifies this pose as an open hand.
            joints[j]=x+(f===0?.055:0);
            joints[j+1]=y+(fold?-.02*i:0);
            joints[j+2]=z-.06+(fold?0:.02*i);
        }
        global.PolySpecs.submit({slot:2,mode:1,x:.45,y:.31,held,id:0,strength:+held,
            ray:[-.285,-.513,-2,0,0,1],rotation:[0,0,0,1],joints,mask:67108863});
    }
    function far(held=false,folded=false){sample(.47,-.36,-.68,held,folded)}
    function near(z){sample(-.276,-.519,z,false,false)}
    script.createEvent("UpdateEvent").bind(function(){
        if(done||!global.PolySpecs)return;
        frame++;
        if(frame===2)far();
        if(frame===7){
            const button=find("Show paths");
            check(find("Hover frame",button).enabled&&!find("Contact frame",button).enabled,"hover");
            check(find("Aim",find("Tracked",find("Right feedback"))).enabled,"ray");
            far(true);
        }
        if(frame===11){
            check(find("Contact frame",find("Show paths")).enabled&&find("Orbit guides").enabled,"pinch");
            far();
        }
        if(frame===15)near(-.092);
        if(frame===19){
            check(!find("Aim",find("Tracked",find("Right feedback"))).enabled,"direct hides ray");
            check(find("Orbit guides").enabled,"approach");
            near(-.026);
        }
        if(frame===23){
            check(!find("Orbit guides").enabled&&find("Contact frame",find("Show paths")).enabled,"poke");
            near(-.1);
        }
        if(frame===25)global.PolySpecs.submit({slot:2,cancel:true});
        if(frame===28){
            check(!find("Tracked",find("Right feedback")).enabled,"tracking loss");
            far(false,true);
        }
        if(frame>28)time+=getDeltaTime();
        if(frame>36&&time>.29){
            check(find("Orbit guides").enabled,"folded V");
            done=true;far();
            print("[PolySpecs] Hand ray + hover + pinch + approach + poke + loss + V PASS");
        }
    });
})();
