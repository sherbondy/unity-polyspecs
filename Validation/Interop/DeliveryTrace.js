function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frames=0,start=null,closed=null,done=false;
    return function(s){
        if(done)return;
        frames++;
        const obj=s.find('Quay · 東京 🌕');
        if(obj&&!obj.dead){
            if(start===null)start=s.time.time;
            if(closed!==null||obj.parent!==s.find('Quay').id)throw Error('Unexpected delivery');
        }else if(start!==null&&closed===null){
            closed=s.time.time;
            if(Math.abs(closed-start-3)>Math.max(.12,3*s.time.deltaTime))
                throw Error('Incorrect crate lifetime '+(closed-start));
        }
        if(closed!==null&&frames>=66&&!s.addresses.count()){
            done=true;
            print('[PolySpecs] Guide | file label, Addressables crate, three seconds and release PASS');
        }
        if(frames>1200&&!done)throw Error('Incomplete delivery');
    };
})();
