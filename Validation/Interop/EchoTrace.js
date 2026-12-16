// Observe the lights on the keyboard and play back the same notes.
// No mutation of game fields, audio data, random state or clock.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let start=false,free=false,mistake=false,replay=false,finished=false,done=false;
    let gesture=null,heard=[],accepted=0,played=0,meter=0,pokes=0,rays=0,beats=0;
    const path=[.23,.165,.11,.075,.05,.027,.014,.004,-.006,.002,.056,.12,.2,.26];
    function check(ok,why){if(!ok)throw Error('FAIL Echo Keys '+why)}
    function select(key,poke){
        gesture={key,poke,frame:0,hover:false,down:false};
    }
    function press(s,submit){
        const a=gesture,node=a.key.$node,p=s.world(node).p,frame=a.frame++;
        const focus=node.scripts.find(o=>o.$type.endsWith('.SpecsFocus'));
        a.hover=a.hover||focus.entry>0;
        a.down=a.down||focus.compression>0;
        if(a.poke&&frame<path.length){
            const x=p.x,y=p.y,z=p.z-path[frame],joints=[];
            for(let j=0;j<26;j++)joints.push(x,y,z-.11,0,0,0,1);
            for(let i=0;i<5;i++)for(let k=0;k<4;k++)joints[7*(5*i+k+2)+2]=z+.02*(k-3);
            submit({slot:2,x:.5,y:.5,point:[x,y,z],ray:[0,0,-2,0,1,0],rotation:[0,0,0,1],
                held:false,mode:1,strength:0,joints,mask:67108863,estimated:2});
        }else if(!a.poke&&frame<10){
            submit({slot:1,x:.5,y:.5,held:frame>=3&&frame<8,ray:[0,0,-2.15,p.x,p.y,p.z+2.15]});
        }else{
            submit({slot:a.poke?2:1,cancel:true});
            if(frame>=(a.poke?16:12)){
                check(a.hover&&a.down,'focus on '+node.name);
                if(a.poke)pokes++;else rays++;
                gesture=null;
            }
        }
    }
    return function(s,submit){
        if(done)return;
        const g=s.find('Echo Keys').scripts.find(t=>t.$type.endsWith('.EchoKeys'));
        check(g&&!s.exceptionCount&&s.time.time<95,'startup or timeout');
        if(!g.ready)return;
        meter=Math.max(meter,g.peak);
        if(g.played!==played){
            if(g.played&&g.listening&&g.beat>0){
                const key=g.halos.findIndex(h=>h.$node.active);
                check(key>=0&&g.halos.filter(h=>h.$node.active).length===1,'ambiguous note');
                heard.push(key);
                beats++;
            }
            played=g.played;
        }
        if(gesture){press(s,submit);return;}
        if(!free){
            check(g.voices.every(v=>v.sound.clip.samples===9600&&v.sound.clip.frequency===24000),'generated clips');
            select(g.keys[1],false);free=true;
        }else if(!start){
            check(g.played===1&&!g.round,'free play');
            select(g.play,true);start=true;
        }else if(finished){
            check(!g.complete&&g.played===0&&g.round===0&&g.mistakes===0,'reset');
            check(accepted===12&&meter>0&&pokes>5&&rays>5&&beats===19,'results '+[accepted,meter,pokes,rays,beats]);
            print('[PolySpecs] Echo Keys | 3 rounds, 12 answers, retry, replay, spectrum, ray and poke reset PASS');
            done=true;
        }else if(g.complete){
            check(g.mistakes===1&&g.replays===1&&g.cursor===5,'victory');
            select(g.reset,true);finished=true;
        }else if(g.answering){
            check(heard.length===g.length,'phrase '+g.round+' '+heard.length+'/'+g.length);
            if(!mistake){
                select(g.keys[(heard[0]+1)%4],false);mistake=true;heard=[];
            }else if(!replay&&g.round===2){
                select(g.play,false);replay=true;heard=[];
            }else{
                select(g.keys[heard[g.cursor]],accepted%2===0);
                accepted++;
                if(g.cursor+1===g.length)heard=[];
            }
        }
    };
})();
