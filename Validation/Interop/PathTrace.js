function polyExtension(){}
polyExtension.beforeTick=(function(){
    let count=0,max=0,finished=false,checks=0,moving=0;
    return s=>{
        if(!s.time.frameCount||finished)return;
        const runner=s.find('Path').scripts[0],curve=runner.controller,reference=pathReference.path;
        const close=(a,b)=>{
            const diff=Math.abs(a-b);
            if(!Number.isFinite(diff)||diff>.00015)throw Error('Path sample '+count+' expected '+b+' got '+a);
            max=Math.max(diff,max);count++;
        };
        if(!count){
            const entries=s.buffers.toArray(curve.m_FollowerPaths);
            if(entries.length!==reference.length)throw Error('Path count '+entries.length);
            for(let i=0;i<entries.length;i++){
                const p=entries[i],row=reference[i];
                close(p.x,row[0]);close(p.y,row[1]);close(p.z,row[2]);close(p.w,row[3]);
            }
        }
        // The fixed-speed, zero-noise case lets us check the exact interpolation
        // at the Preview's current time, independently of its frame rate.
        const time=Math.min(1,runner.elapsed/2);
        const index=time*(reference.length-1),i=Math.floor(index),k=index-i;
        const a=reference[i],b=reference[Math.min(i+1,reference.length-1)];
        const position=runner.follower.$node.p;
        for(const [lane,axis] of ['x','y','z'].entries())close(position[axis],a[lane]+(b[lane]-a[lane])*k);
        const emitter=s.find('Path particles'),particles=emitter.fx.items;
        if(time<1){
            if(particles.length!==3||!emitter.scripts.some(r=>r.$type.endsWith('.VfxFollowPathRelay')))
                throw Error('Missing particles or job relay');
            for(const particle of particles){
                const u=Math.min(1,particle.age/particle.life)*(reference.length-1);
                const j=Math.floor(u),alpha=u-j,m=reference[j],n=reference[Math.min(j+1,reference.length-1)];
                const delta=(particle.seed-16)*.12;
                close(particle.p.x,m[0]+(n[0]-m[0])*alpha);
                close(particle.p.y,m[1]+(n[1]-m[1])*alpha+delta*(m[3]+(n[3]-m[3])*alpha));
                close(particle.p.z,m[2]+(n[2]-m[2])*alpha);
                // A Simulator can deliver one or more zero-duration startup
                // ticks. Positions are valid, but the first particle job is
                // scheduled only after simulation time starts advancing.
                if(time>0)close(particle.customData1?.w,1);
            }
        }
        if(time>0&&time<1)moving++;
        checks++;
        if(time>=1&&s.time.frameCount>=60){
            if(moving<5)throw Error('Insufficient follower samples');
            finished=true;
            print('[PolySpecs] Atrio path 1024 baked values, '+checks+' follower positions, 3 job-driven particles, max '+max.toPrecision(4)+' destination PASS');
        }
        if(s.time.time>6&&!finished)throw Error('Follower stalled');
    };
})();
