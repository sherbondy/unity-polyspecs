function polyExtension(){}
polyExtension.beforeTick=(function(){
    let reported=false,separatedAt=null;
    return s=>{
        if(reported||s.time.frameCount===0)return;
        const script=s.find('Loader').scripts[0],body=script.body;
        if(!body||!body.$node.body?.d2)throw Error('Missing required Rigidbody2D');
        // Contacts are sampled at the start of a fixed step. The first frame
        // showing a separated body can precede the exit callback by one step.
        if(body.$node.p.y<-1.45&&separatedAt===null)separatedAt=s.time.fixedTime;
        if(!body.exited&&s.time.time<3&&
            (separatedAt===null||s.time.fixedTime<separatedAt+2*s.time.fixedDeltaTime))return;
        const values=[script.before,script.after,script.checks,body.entered||0,body.exited||0,body.updates||0];
        for(let i=0;i<values.length;i++)
            if(values[i]!==factoryReference.values[i])throw Error('Factory value '+i+' got '+values[i]+' expected '+factoryReference.values[i]);
        if(body.$node.p.y>=-1.45)throw Error('Required body did not fall through the trigger');
        reported=true;
        print('[PolySpecs] Required Box2D body, disabled receiver and repeated script references PASS');
    };
})();
