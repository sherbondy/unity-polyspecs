function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false,step;
    return s=>{
        if(done||!s.time.frameCount)return;
        const scripts=s.find('Work').scripts;
        const array=scripts.find(p=>p.$type.endsWith('.JobProbe')),particles=scripts.find(p=>p.$type.endsWith('.ParticleJobProbe'));
        // Zero-time preview frames can run Start without scheduling particles.
        // Stage 2 is set by the first OnParticleUpdateJobScheduled callback.
        if(particles.stage===2&&step===undefined)step=s.time.deltaTime;
        if(particles.stage!==3){
            if(s.time.frameCount>20)throw Error('Particle job did not finish, stage '+particles.stage);
            return;
        }
        if(!(step>0))throw Error('Missing particle simulation clock');
        let checked=0;
        for(const [probe,values] of [[array,jobsReference.array],[particles,jobsReference.particles]]){
            if(probe.used!==values.length)throw Error('Incomplete '+probe.$type+' output '+probe.used);
            for(let i=0;i<values.length;i++){
                // The Unity recording uses 60 Hz. At other rates only the
                // percent-alive channel depends on the first simulated step.
                const time=probe===particles&&i<51&&i%10===3;
                const expected=values[i]+(time?(step-1/60)*25:0);
                const got=probe.facts[i];
                if(!Number.isFinite(got)||Math.abs(got-expected)>.00005)
                    throw Error(probe.$type+' '+i+' expected '+expected+' got '+got);
                checked++;
            }
        }
        print('[PolySpecs] '+checked+' job observations (5 time-adjusted), dependency and particle batches PASS');
        done=true;
    };
})();
