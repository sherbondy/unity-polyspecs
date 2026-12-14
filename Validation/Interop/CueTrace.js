// The original C# behaviour operates the sources throughout. Compare source
// properties with Unity, and time and cleanup in both resource configurations.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0,done=false,seen=false;
    return function(s){
        if(done||++frames<3)return;
        const ok=(test,label)=>{if(!test)throw Error('Cues '+frames+' '+label)};
        const m=s.find('Cues').scripts[0],ref=cueReference.readings;
        if(!seen){
            ok(m.readings?.length===ref.length,'count');
            for(let i=0;i<ref.length;i++)ok(m.readings[i]===ref[i],i+' got '+m.readings[i]+' expected '+ref[i]);
            ok(s.sounds.clips.length===2&&s.sounds.clips.every(c=>!!c.track===cueReference.media),'media');
            ok(m.first!==m.second&&m.first.sound.clip!==m.second.sound.clip,'distinct components');
            seen=true;
        }
        if(m.failure)throw Error('Cue state '+m.failure);
        if(frames>550)throw Error('Cue timeout');
        if(!m.complete||frames<64)return;
        ok(m.checks===20,'phase count '+m.checks);
        ok(s.find('Cues').speakers.length===2,'remaining components');
        done=true;
        print('[PolySpecs] Cues | '+ref.length+' source values, '+m.checks+' playback checks, four original scripts, '+
            (cueReference.media?'two silent tracks':'metadata only')+' PASS');
    };
})();
