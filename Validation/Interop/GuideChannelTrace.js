function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==80)return;
        const p=s.find('Gauge').scripts[0];
        if(p.phase!==4)throw Error('Channel height, collider or cleanup at stage '+p.phase);
        print('[PolySpecs] Channel guide | two brush strokes, raycasts and restored asset PASS');
    };
})();
