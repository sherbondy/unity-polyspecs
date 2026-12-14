function polyExtension(){}
polyExtension.beforeTick=(function(){
    let done=false;
    return function(s){
        if(done)return;
        const d=s.find('Playback').scripts[0];
        if(d.phase!==16)return;
        const stream=d.result;
        if(stream.length!==graphReference.length)throw Error('Playback callback count '+stream.length+' / '+graphReference.length);
        for(let i=0;i<stream.length;i++){
            if(stream[i]!==graphReference[i])throw Error('Playback value '+i+' got '+stream[i]+' expected '+graphReference[i]);
        }
        done=true;
        print('[PolySpecs] Playables | '+stream.length+' clock and callback comparisons PASS');
    };
})();
