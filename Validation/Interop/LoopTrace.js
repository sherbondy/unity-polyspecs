// Use only the clock and public state of the six validation actors.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    const readings=[];
    let finished=false;
    return s=>{
        const frame=s.time.frameCount;
        if(frame>0&&frame<=5){
            for(let i=0;i<6;i++){
                const actor=s.find('Actor '+i);
                const probe=actor.scripts.find(c=>c.$type.endsWith('.LoopProbe'));
                const idle=actor.animator.layers[0].current.state.name==='Idle';
                readings.push(probe.begins,probe.ends,+!!probe.busy,+idle);
            }
        }
        if(!finished&&frame>=60){
            if(readings.length!==120||readings.some(v=>!Number.isInteger(v)||v<0||v>9))throw Error('Invalid animator observations');
            print('[PolySpecs] Loop | '+readings.join('')+' sampled');
            finished=true;
        }
        return {frameDelta:frame<5?1/6:1/60};
    };
})();
