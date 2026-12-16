// Private acceptance input. No trace is included in Wind Chimes releases.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const path=[.23,.165,.11,.075,.05,.027,.014,.004,-.006,.002,.056,.12,.2,.26];
    let stage=0,frame=0,hover=false,down=false,end=false;
    const pos=(s,c)=>s.world(c.$node).p;
    function tip(p,offset){
        const x=p.x,y=p.y,z=p.z-offset,joints=[];
        for(let j=0;j<26;j++)joints.push(x,y,z-.11,0,0,0,1);
        for(let i=0;i<5;i++)for(let k=0;k<4;k++)joints[7*(5*i+k+2)+2]=z+.02*(k-3);
        return {slot:2,x:.5,y:.5,point:[x,y,z],ray:[0,0,-2,0,1,0],rotation:[0,0,0,1],
            held:false,mode:1,strength:0,joints,mask:67108863,estimated:2};
    }
    return function(s,submit){
        if(end||s.time.frameCount<3)return;
        const g=s.find('Wind Chimes').scripts.find(a=>a.$type.endsWith('.WindChimes'));
        if(!g||!s.fabric||!g.silk.$fabric||s.exceptionCount)throw Error('FAIL Wind Chimes cloth setup');
        if(s.time.time>22)throw Error('FAIL Wind Chimes timeout '+stage+' at '+frame+' score '+g.count);
        if(stage<3&&g.count>stage){
            const index=[0,2,1][stage],p=pos(s,g.bead),ring=pos(s,g.rings[index]);
            if(g.count!==stage+1||Math.hypot(p.x-ring.x,p.y-ring.y)>.076||!g.notes[index].$node.active)
                throw Error('FAIL Wind Chimes scored outside a ring');
            print('[PolySpecs] Wind Chimes bell '+g.count+'/3');
            stage++;frame=0;submit({slot:1,cancel:true});submit({slot:2,cancel:true});return;
        }
        const target=[g.left,g.right,g.calm,g.reset][stage];
        const p=pos(s,target);
        if(stage<2){
            if(frame<10)submit({slot:1,x:.5,y:.5,held:frame>=3&&frame<8,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
            if(frame===10)submit({slot:1,cancel:true});
            if(frame>10&&g.direction!==(stage===0?-1:1))throw Error('FAIL Wind Chimes ray');
        }else{
            const focus=target.$node.scripts.find(a=>a.$type.endsWith('.SpecsFocus'));
            if(frame===0){
                hover=false;down=false;
                if(stage===3&&!g.complete)throw Error('FAIL Wind Chimes completion');
            }
            hover=hover||focus.entry>0;
            down=down||focus.compression>0;
            if(frame<path.length)submit(tip(p,path[frame]));
            if(frame===path.length)submit({slot:2,cancel:true});
            if(frame>=path.length+5&&(!hover||!down||g.direction!==0))throw Error('FAIL Wind Chimes poke '+stage);
            if(stage===3&&frame>path.length+14){
                if(g.count||g.complete||g.notes.some(n=>n.$node.active)||!g.indicators[1].$node.active)
                    throw Error('FAIL Wind Chimes reset');
                end=true;
                print('[PolySpecs] Wind Chimes 3 cloth contacts, ray, calm and poke reset PASS');
            }
        }
        frame++;
    };
})();
