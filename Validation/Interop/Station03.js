const gun=find('Launcher2H');
const animator=gun.scripts.find(x=>x.$type==='XR.Content.Interaction.InteractionAnimator');
function reader(side){
    const p=gun.target.selectors.find(p=>p.config.source===side);
    return animator.m_Animating&&animator.m_ActivateInputReader&&
        animator.m_ActivateInputReader===p?.activateInput?side:0;
}
let a,b,off;
frame(5,i=>{
    if(!i)a=loc(s.map[gun.target.attach]);
    pose(2,a);
});
frame(9,()=>pose(2,a,true));
frame(8,(i,n)=>{
    if(!i){
        check('first grip',selected(gun)&&gun.target.selectors.length===1,loc(gun));
        check('first activation reader',reader(2)===2,reader(2));
        b=plus(a,[0,.24,.02]);
    }
    pose(2,mix(a,b,(i+1)/n),true);
});
frame(8,()=>pose(2,b,true));
function both(left,held){pose(2,b,true);pose(1,left,held)}
frame(3,i=>{
    if(!i){
        off=pt(gun,0,0,.19);
        check('lift',loc(gun)[1]>a[1]+.18,loc(gun));
    }
    both(off,false);
});
frame(4,()=>both(off,true));
frame(12,i=>{
    if(!i)check('two grips',selected(gun,1)&&selected(gun,2),gun.target.selectors.length);
    if(!i)check('second activation reader',reader(1)===1,reader(1));
    off=plus(b,[.02*(i+1),.04,.3]);both(off,true);
});
frame(4,()=>both(off,true));
frame(5,i=>{
    if(!i){
        const direction=vector(M.rotate(s.world(gun).q,M.v(0,0,1)));
        const axis=M.unit(M.v(.24,.04,.30));
        check('aim',distance(direction,vector(axis))<.03,direction);
    }
    both(off,false);
});
frame(4,i=>{
    if(!i)check('single grip restored',selected(gun)&&gun.target.selectors.length===1,loc(gun));
    pose(2,b);pose(1,off);
});
frame(1,()=>{
    check('release',gun.target.selectors.length===0,loc(gun));
    const busy=+!!(animator.m_Animating||animator.m_ActivateInputReader);
    check('activation released',!busy,busy);
});
