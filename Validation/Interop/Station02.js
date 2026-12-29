function lift(name,mode){
    const n=find(name),x=n.target;
    let start,a,b,held;
    frame(5,i=>{
        if(!i){
            start=loc(n);
            a=x.attach?loc(s.map[x.attach]):start;
            b=plus(a,[.06,.25,.04]);
            const kind=x.config.managedGrab?x.m_MovementType:x.motion.movementType;
            check(name+' mode',kind===mode,kind);
        }
        pose(2,a);
    });
    frame(6,()=>pose(2,a,true));
    frame(15,(i,count)=>{
        if(!i)check(name+' hold',selected(n),loc(n));
        pose(2,mix(a,b,(i+1)/count),true);
    });
    frame(7,()=>pose(2,b,true));
    frame(16,i=>{
        if(!i){
            held=loc(n);
            check(name+' lift',selected(n)&&distance(plus(start,[.06,.25,.04]),held)<.035,held);
        }
        pose(2,b);
    });
    frame(1,()=>{
        const end=loc(n);
        check(name+' gravity',!selected(n)&&end[1]<held[1]-.15&&Math.abs(end[1]-start[1])<.15,end);
        pose(2,b);
    });
}
lift('InstantTracking',2);
lift('KinematicCube',1);
lift('VelocityTrackedCube',0);
lift('RibbonStick',1);
