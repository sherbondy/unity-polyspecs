function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    const names=['Root Auto','Root Signal','Motion Auto','Motion Signal'];
    return function(s){
        if(frame>150)return;
        if(frame){
            const values=[],actors=names.map(name=>s.find(name));
            function record(v){values.push(v.x,v.y,v.z);if(v.w!==undefined)values.push(v.w)}
            for(const actor of actors){
                const a=actor.animator,t=s.world(actor);
                if(!a||a.human)throw Error('Expected a Generic Animator');
                record(t.p);record(t.q);record(a.deltaPosition);record(a.deltaRotation);
            }
            for(const k of [1,3]){
                const signal=actors[k].scripts[0];
                if(signal.count!==frame)throw Error('OnAnimatorMove count '+signal.count+' at '+frame);
                values.push(signal.count,signal.distance);
            }
            if(values.length!==60||!values.every(Number.isFinite))throw Error('Invalid root sample');
            print('[PolySpecs] Motion row '+frame+' '+values.map(n=>n.toFixed(6)).join(','));
            if(frame===150)print('[PolySpecs] RootStep | 150 frames sampled');
        }
        frame++;
        return {frameDelta:1/(frame<=30?30:frame<=90?60:50)};
    };
})();
