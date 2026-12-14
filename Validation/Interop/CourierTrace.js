function polyExtension(){}
polyExtension.beforeTick=(function(){
    let checked=0,last=-1,error=0,route=0,highest=-1,done=false;
    return s=>{
        if(done||!s.time.frameCount)return;
        const {vertices,physics}=motionReference;
        const bot=s.find('Motion input').scripts[0],player=s.find('Runner'),courier=s.find('Courier');
        // Sample Unity's recorded polyline by distance. Interpolating
        // neighboring 60 Hz frames cuts across corners on slower previews.
        const d=(s.time.time*.93)%vertices.length;
        const lengths=vertices.cumulativeLengthAtEachVertex;
        let j=0;
        while(j+2<lengths.length&&lengths[j+1]<d)j++;
        const fraction=(d-lengths[j])/(lengths[j+1]-lengths[j]);
        const a=vertices.points[j],b=vertices.points[j+1],p=courier.p;
        const component=k=>a[k]+(b[k]-a[k])*fraction;
        route=Math.max(route,Math.hypot(p.x-component(0),p.y-component(1),p.z-component(2)));
        if(bot.step<=last||bot.step<1)return;
        const sample=physics[bot.step];
        if(!sample)throw Error('Unexpected controller step '+bot.step);
        last=bot.step;
        highest=Math.max(highest,player.p.y);
        error=Math.max(error,Math.hypot(player.p.x-sample[1],player.p.y-sample[2]));
        if(player.s.x!==sample[3]||bot.landings!==sample[4]||bot.crouches!==sample[5]||bot.releases!==sample[6])
            throw Error('Facing or event at step '+last);
        checked++;
        if(last<180)return;
        if(!(error<.00005)||!(route<.00005)||checked<20||highest<-.17)
            throw Error('Motion check '+[error,route,checked,highest,bot.landings,bot.crouches,bot.releases]);
        print('[PolySpecs] Path Creator and 2D controller | '+checked+' poses | path '+route.toPrecision(4)+
            ' m | body '+error.toPrecision(4)+' m | crouch, release, jumps and reversal PASS');
        done=true;
    };
})();
