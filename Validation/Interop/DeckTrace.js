function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s,submit,entries){
        if(++frame!==12)return;
        const p=s.find('Pointer deck').scripts[0],target=p.ribbon.$node;
        if(!p.done||p.streams!==5||p.queries!==10||p.ribbon.corners!==4)
            throw Error('Pointer deck '+[p.done,p.streams,p.queries,p.ribbon.corners]);
        if(target.parts[0].picture.vertices[1]!==-31)throw Error('Stale rect');
        if(entries){
            const part=entries[target.id].visuals[0];
            if(!part.visual.enabled||!part.clip?.builder?.isValid())throw Error('Ribbon upload');
        }
        print('[PolySpecs] Indexed gradient, five stream checks and ten UI and physics queries PASS');
    };
})();
