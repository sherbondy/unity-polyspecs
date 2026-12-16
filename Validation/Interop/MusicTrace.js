// Silence all outputs. Check the Lens audio components independently of
// script time. Any channel with duration zero or a stalled decoder fails.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let tick=0,done=false;
    const initial=new Map();
    return function(s,submit,entries){
        if(done||++tick<5)return;
        const nodes=s.nodes.filter(n=>n.speakers?.length);
        const ok=(b,m)=>{if(!b)throw Error("Audio check "+m+" at "+tick)};
        ok(nodes.length===musicCount,"track count");
        let moving=0;
        for(const n of nodes){
            const c=n.speakers[0],v=c.sound.main,channel=entries[n.id]?.channels?.get(v);
            ok(channel&&channel.audio&&v&&v.clip,"missing voice");
            const a=channel.audio;
            ok(a.volume===0,"mute");
            const stream=channel.stream;
            if(!stream){ok(tick<170,'no decoder');continue}
            const {frames,frequency,channels}=stream.source;
            const delta=Math.abs(frames/frequency-v.clip.samples/v.clip.frequency);
            ok(frames>0&&delta*frequency<2,'duration or frame mismatch');
            if(tick===10)print("[PolySpecs] Decoder "+n.id+" | "+frames+"x"+channels+" at "+frequency+", expected "+v.clip.length+"s, queued "+stream.queued+", playing "+a.isPlaying());
            const peak=stream.samples.reduce((level,x)=>Math.max(level,Math.abs(x)),0);
            ok(Number.isFinite(peak)&&peak<=1,"non finite output");
            if(!initial.has(n.id))initial.set(n.id,{played:stream.queued,peak:0});
            const memo=initial.get(n.id);
            memo.peak=Math.max(peak,memo.peak);
            if(stream.queued>memo.played+9600&&memo.peak>0&&a.isPlaying())moving++;
        }
        if(moving===musicCount&&tick>60){
            print("[PolySpecs] Tracks | validated "+moving+" muted channels, durations and advancing queues PASS");
            done=true;
        }
        if(tick>210)throw Error("Playback stuck, "+moving+" of "+musicCount+" advance");
    };
})();
