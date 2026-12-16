function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,done=false;
    const played=new Set();
    return function(world,submit,entries){
        if(done)return;
        if(++tick>520)throw Error('Downloaded audio timeout');
        const node=world.find('Client');
        const m=node?.scripts[0];
        if(!m?.phase)return;
        if(m.phase===17){
            if(played.size!==16||m.checks!==200)throw Error('Audio download '+played.size+' '+m.checks);
            print('[PolySpecs] Audio download | 16 local requests, 4 rates, 200 checks, stereo, wrap, pan and streaming PASS');
            done=true;return;
        }
        const voice=m.speaker?.sound.main;
        const slot=entries[node.id]?.channels?.get(voice);
        const s=slot?.stream;
        if(!s?.queued||!s.shape.x)return;
        if(slot.audio.volume!==0||s.source.clip!==voice.clip)throw Error('Playback assignment');
        let peak=0;
        for(let j=0;j<s.shape.x;j++){
            if(s.samples[j*2+1]!==0)throw Error('Wrong stereo output');
            peak=Math.max(peak,Math.abs(s.samples[j*2]));
        }
        if(peak>.05)played.add(m.phase);
    };
})();
