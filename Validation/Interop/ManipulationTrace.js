function polyExtension(){}
polyExtension.events=[];
polyExtension.haptic=function(side,strength,duration,frequency){
    polyExtension.events.push([side,strength,duration,frequency]);
    return true;
};
polyExtension.beforeTick=function(world,submit){
    const i=world.time.frameCount;
    if(i<8||i>23)return;
    const ray=world.find('Right ray').pointer;
    world.actions.setController(2,{trigger:i>=10&&i<19?1:0});
    submit({slot:2,x:.5,y:.5,held:i>=10&&i<19,ray:[0,0,0,0,0,1]});
    if(i===14){
        const f=polyMath().rotate(ray.pose.rotation,{x:0,y:0,z:1});
        if(!ray.selected||f.x<.999)throw Error('Unexpected attach transform');
    }
    if(i===22){
        const events=polyExtension.events;
        if(events.length!==2||events[0][0]!==2||Math.abs(events[0][1]-.4)>.0001||events[1][3]!==80||ray.selected)
            throw Error('Unexpected haptics '+JSON.stringify(events));
        print('[PolySpecs] XRI manipulation PASS');
    }
};
