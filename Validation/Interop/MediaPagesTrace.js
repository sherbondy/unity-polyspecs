function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0;
    return function(s){
        const trial=s.find('MediaPages').scripts[0];
        if(++frames!==65)return;
        if(trial.checks!==13||trial.summary!=='MediaPages PASS')throw Error('MediaPages step '+trial.checks);
        if(!s.doc.voices||s.doc.voices.sampleAccess||s.doc.voices.clips.some(row=>row.raw))
            throw Error('Generated clip pulled unrelated source PCM into the Lens');
        print('[PolySpecs] MediaPages | 13 C# checks PASS');
    };
})();
