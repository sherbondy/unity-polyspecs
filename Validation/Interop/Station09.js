const key=find('DoorKey'),socket=find('Lock Socket').pointer,handle=find('DoorHandle Interactable');
const door=s.nodes.flatMap(n=>n.scripts).find(v=>v.$type.endsWith('.Door'));
let a,b,keyGrip,closed,grip;
const turn=(point,degrees,active=true)=>pose(2,point,active,true,degrees*Math.PI/180);
frame(5,i=>{
    if(!i){
        closed=loc(handle);
        a=loc(s.map[key.target.attach]);b=loc(socket.$node);
        check('locked',door.m_Closed&&door.m_Locked&&s.active(key),closed);
    }
    pose(2,a);
});
frame(6,()=>pose(2,a,true));
frame(25,(i,n)=>{
    if(!i)check('key grasp',selected(key),key.name);
    const u=(i+1)/n,p=mix(a,b,u);
    p[0]+=.12*Math.sin(u*Math.PI);
    pose(2,p,true);
});
frame(8,()=>pose(2,b,true));
frame(8,()=>pose(2,b));
frame(4,i=>{
    if(!i){
        const knob=door.m_KeyKnob.$node;
        check('key seated',!s.active(key)&&s.active(knob)&&door.m_Locked,loc(knob));
        check('held hinge',distance(closed,loc(handle))<.01,distance(closed,loc(handle)));
        keyGrip=plus(loc(knob),[.055,0,0]);
    }
    turn(keyGrip,0,false);
});
frame(5,()=>turn(keyGrip,0));
frame(21,i=>{
    if(!i)check('turnable key',selected(door.m_KeyKnob.$node),door.m_KeyKnob.m_Value);
    turn(keyGrip,-9*i);
});
frame(1,()=>{
    check('unlocked',!door.m_Locked&&door.m_Closed&&door.m_KeyKnob.m_Value<.1,door.m_KeyKnob.m_Value);
    turn(keyGrip,-180,false);
});
frame(5,()=>pose(2,b));
frame(6,i=>{
    if(!i){
        const n=s.map[handle.target.colliderIds[0]];
        grip=pt(n,...vector(n.shapes[0].center));
    }
    turn(grip,0,false);
});
frame(4,()=>turn(grip,0));
frame(24,i=>{
    if(!i)check('latch grasp',selected(handle),loc(handle));
    turn(grip,-(i+1)*5.85);
});
frame(28,i=>{
    if(!i)check('unlatched',!door.m_Locked&&!door.m_Closed,handle.target.m_Value);
    turn(plus(grip,[.017*(i+1),0,-.006*(i+1)]),-140.4);
});
frame(1,()=>{
    check('pull',selected(handle)&&door.m_DoorPuller.$enabled&&distance(loc(handle),closed)>.3,loc(handle));
    turn(plus(grip,[.48,0,-.168]),-140.4,false);
});
frame(3,()=>pose(2,b));
frame(1,()=>check('released handle',!selected(handle)&&!door.m_DoorPuller.$enabled,+door.m_DoorPuller.$enabled));
