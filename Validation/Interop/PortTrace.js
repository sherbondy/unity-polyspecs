// Private Simulator fixture. The production Lens has no synthetic input.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let miss=false,deliveries=0,reset=-1,done=false,hover=false,press=false,ran=false;
    function tip(point,offset){
        const x=point.x,y=point.y,z=point.z-offset,joints=[];
        for(let i=0;i<26;i++)joints.push(x,y,z-.11,0,0,0,1);
        for(let i=0;i<5;i++)for(let k=0;k<4;k++)joints[7*(5*i+k+2)+2]=z+.02*(k-3);
        return {slot:2,x:.5,y:.5,point:[x,y,z],ray:[0,0,-2,0,1,0],rotation:[0,0,0,1],
            held:false,mode:1,strength:0,joints,mask:67108863,estimated:2};
    }
    return function(s,submit){
        if(done||s.time.frameCount<3)return;
        const g=s.find('Port Shift').scripts.find(c=>c.$type.endsWith('.PortShift'));
        if(!s.physics.world3D||!g)throw Error('FAIL Port Shift needs the native world');
        if(s.time.time>24)throw Error('FAIL Port Shift timeout at '+g.count+' attempts='+g.attempts+' reset='+reset);
        const pos=c=>s.world(c.$node).p;
        const focus=c=>c.$node.scripts.find(a=>a.$type.endsWith('.SpecsFocus'));
        if(reset>=0){
            const path=[.23,.165,.11,.075,.05,.027,.014,.004,-.006,.002,.056,.12,.2,.26];
            const f=focus(g.reset);
            hover=hover||f.entry>0;
            press=press||f.compression>0;
            if(reset<path.length)submit(tip(pos(g.reset),path[reset]));
            else submit({slot:2,cancel:true});
            if(++reset>path.length+14){
                if(!hover||!press||g.complete||g.count!==0||g.attempts!==0||!g.cargo.$node.active||!g.latch)
                    throw Error('FAIL Port Shift reset hover='+hover+' press='+press+' count='+g.count);
                done=true;
                print('[PolySpecs] Port Shift ray miss, 3 dock contacts, poke reset PASS');
            }
            return;
        }
        if(g.count>deliveries){
            deliveries=g.count;
            print('[PolySpecs] Port Shift delivered '+deliveries+'/3');
        }
        if(g.complete){
            if(!miss||!ran||deliveries!==3)throw Error('FAIL Port Shift missed a stage');
            submit({slot:0,cancel:true});
            reset=0;return;
        }
        if(g.loading&&g.count===0)miss=true;
        const p=pos(g.release);
        const dx=pos(g.guide).x-pos(g.docks[g.count===0?0:g.count===1?2:1]).x;
        const first=!ran&&s.time.time>.285;
        const held=first||miss&&!g.falling&&!g.loading&&g.aligned&&Math.abs(dx)<.051;
        ran=ran||first;
        submit({slot:0,x:.5,y:.5,held:!!held,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
    };
})();
