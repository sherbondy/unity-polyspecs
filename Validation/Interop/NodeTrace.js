// Send generated tracker samples, including one-sided loss and reentry.
// Observe the compiled C# client. All acceptance checks run outside the Lens.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const say=t=>print('[PolySpecs] '+t);
    const interval={frameDelta:1/32};
    let frame=0,finished=false,base=0;
    function feed(s,side,tracked,down){
        if(!tracked){s.spatial.update({slot:side,cancel:true});return}
        const x=(side===1?-1:1)*(.125+frame/512),y=.1,z=.52;
        const positions=[],turn=(side===1?1:-1)*frame*.003;
        for(let j=0;j<26;j++){
            const k=j<2?0:j<6?1:2+Math.floor((j-6)/5);
            const row=j<2?j:(j<6?j-2:(j-6)%5)+2;
            positions.push(x+.018*k,y+row*.022,z-.003*row,0,Math.sin(turn),0,Math.cos(turn));
        }
        s.spatial.update({slot:side,mode:1,x:.5,y:.5,ray:[x,y,z,0,0,1],mask:67108863,
            joints:positions,held:down,strength:down ? .94 : .05});
    }
    return function(s){
        if(finished)return interval;
        const client=s.find('Client').scripts[0];
        if(client.errors||client.failure||s.exceptionCount)
            throw Error('Tracked device frame '+frame+' '+client.failure);
        if(frame===0)base=client.count;
        else{
            const row=[frame,client.count-base,client.checks,client.sides,client.pressed,client.poses,
                client.bones,client.left.x,client.right.x,client.moving,client.magnitude,
                client.connected,client.disconnected,client.added,client.removed,client.found,client.lost];
            say('Device '+row.join(' '));
        }
        if(frame===48){
            s.apiUsage.emit(say);
            say('Tracked devices | 48 frames, '+client.checks+' checks PASS');
            finished=true;
        }else{
            frame++;
            feed(s,1,frame>=3&&frame<=14||frame>=22&&frame<=40,frame%7<3);
            feed(s,2,frame>=9&&frame<=32||frame>=36&&frame<=45,frame%5<2);
        }
        return interval;
    };
})();
