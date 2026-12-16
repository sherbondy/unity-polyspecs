function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,checked=false,done=false,paused,peak=0,overlap=0;
    const seen=new Set();
    function check(value,label){if(!value)throw Error('Samples '+frame+' '+label)}
    function test(channel,pan,level){
        check(!!channel?.stream&&channel.audio.volume===0,'output');
        const v=channel.stream,n=v.shape.x;
        if(n===0||!v.queued)return false;
        let max=0;
        for(let i=0;i<n;i++){
            const l=v.samples[2*i],r=v.samples[2*i+1];
            if(!Number.isFinite(l)||!Number.isFinite(r))throw Error('PCM invalid');
            if(pan===-1&&r!==0||pan===1&&l!==0)throw Error('PCM pan '+pan);
            if(level&&(Math.abs(l-level)>1e-5||Math.abs(r+level)>1e-5))return false;
            max=Math.max(max,Math.abs(l),Math.abs(r));
        }
        peak=Math.max(peak,max);
        return max>0;
    }
    return function(s,submit,entries){
        if(done||++frame<4)return;
        const trial=s.find('Client').scripts[0],node=s.find('Voices'),m=node.scripts[0];
        if(!checked&&trial.complete){
            check(trial.count===record.samples.length&&trial.checks===record.checks,'reference count');
            for(let i=0;i<trial.count;i++)check(Object.is(trial.samples[i],Math.fround(record.samples[i])),'value '+i);
            checked=true;
        }
        const slots=entries[node.id]?.channels;
        if(frame>240)throw Error('Samples timeout');
        const phase=m.step;
        if(phase===5){
            if(m.blocks<154)return;
            check(checked&&seen.size===4,'missed phases '+Array.from(seen));
            check(slots.size===0&&node.speakers?.length!==3,'queue release');
            check(overlap>=3&&m.callbacks>2&&m.seeks>0&&peak>=.375,'overlap or callbacks');
            print('[PolySpecs] Sample data | '+record.checks+' checks, '+record.samples.length+' float values, '+overlap+' simultaneous voices, stream, pan, pause, edit, reverse and release PASS');
            done=true;return;
        }
        if(!slots?.size)return;
        const get=c=>slots.get(c.sound.main);
        if(phase===3){overlap=Math.max(overlap,slots.size);return}
        if(phase===4){
            if(slots.size===1&&test(get(m.buffered),0,.375))seen.add(phase);
            return;
        }
        const a=get(m.original),b=get(m.synthesized),c=get(m.buffered);
        if(phase===1){
            check(a.paused,'pause');
            if(paused!==undefined)check(paused===a.stream.queued,'paused queue advanced');
            paused=a.stream.queued;
        }else if(!test(a,phase===0?-1:1))return;
        if(!test(b,1)||!test(c,0,phase===0?.25:.375))return;
        if(phase!==0&&b.stream.settings[4]!==.5)return;
        if(phase===2&&a.stream.settings[4]!==-1)return;
        seen.add(phase);
    };
})();
