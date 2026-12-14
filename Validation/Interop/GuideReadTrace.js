function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0,done=false;
    return function(s){
        if(done||++frame<70)return;
        const p=s.find('Check').scripts[0];
        if(!p.played||!p.moved)throw Error('Check the guide cubes and one-shot activation');
        if(!p.request.received){
            if(frame>2000)throw Error('Guide timed out');
            return;
        }
        done=true;
        print('[PolySpecs] Guides | two shifted transforms, one shot and public icon PASS');
    };
})();
