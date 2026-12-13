// The signed fixture includes measurements from Unity in Play Mode.
function polyExtension(topic,data){
    if(topic==='scroll.result'&&data!=='48')throw Error('Scroll references '+data);
}
function scrollState(s){
    const values=[];
    function rect(n){values.push(n.p.x,n.p.y,n.rect[2],n.rect[3])}
    function bar(n){
        values.push(+n.active,n.control.size,n.control.value);
        rect(n);
        if(n.active)rect(s.map[n.control.handle]);else values.push(0,0,0,0);
    }
    rect(s.find('Viewport'));rect(s.find('Content'));
    const lane=name=>s.nodes.find(n=>n.name===name);
    bar(lane('Across'));bar(lane('Down'));bar(lane('Free'));
    rect(s.find('Fill'));rect(s.find('Knob'));
    return values;
}
polyExtension.beforeTick=(function(){
    let last=0,worst=0;
    return s=>{
        const trial=s.find("Controls").scripts[0];
        if(!trial.step||trial.step===last)return;
        const at=trial.step-1,expected=scrollSamples[at];
        if(last!==at)throw Error("Skipped scroll case "+at);
        last=trial.step;
        const actual=scrollState(s);
        for(let i=0;i<expected.length;i++){
            const delta=Math.abs(actual[i]-expected[i]);
            if(!(delta<.002))throw Error("Scroll "+at+" field "+i+" got "+actual[i]+" expected "+expected[i]);
            worst=Math.max(worst,delta);
        }
        if(last===scrollSamples.length){
            if(trial.checks!==48)throw Error('Scroll assets');
            print('[PolySpecs] Scroll maximum absolute difference '+worst.toFixed(6));
            print('[PolySpecs] ScrollRect, slider and scrollbar 2352 fields PASS');
        }
    };
})();
