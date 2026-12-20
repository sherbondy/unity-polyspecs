const machine=find('BarnMachine').scripts.find(v=>v.$type.endsWith('.ClawMachine'));
const control=name=>s.nodes.find(n=>n.name===name&&n.target&&s.map[n.parent]?.parent===machine.$node.id);
const lever=control('Joystick'),button=control('PushButton');
let prize,pay,first;
const press=y=>pose(2,pt(button,0,y,0));
const both=(x,z,hold=true,y=.08)=>{
    press(y);
    pose(1,pt(lever,x,.136,z),hold);
};
frame(13,i=>press(.2-i*.01));
frame(96,i=>{
    press(.08);
    if(i===8)check('physical button',machine.m_ButtonPressed&&machine.m_ClawSocket.config.active,button.target.m_Value);
    return !!machine.m_ClawSocket.selected;
});
frame(5,i=>{
    if(!i){
        prize=machine.m_ClawSocket.selected?.$node;
        check('lifted prize',prize?.name==='CowPrize'&&loc(prize)[1]>1.5,prize?.name);
        first=loc(prize);
    }
    both(0,0,false);
});
frame(6,()=>both(0,0));
frame(165,i=>{
    if(!i)check('left grip',selected(lever,1)&&machine.m_ButtonPressed,lever.name);
    both(.141,machine.m_ClawTransform.$node.p.z<.18?.112:0);
});
frame(5,i=>{
    if(!i){
        const p=loc(prize);
        check('over chute',machine.m_ClawSocket.selected===prize.target&&p[2]<.03&&p[2]<first[2]-.65&&
            p[0]>first[0]+.12,p);
    }
    both(0,0,false);
});
frame(6,i=>both(0,0,false,.08+i*.035));
frame(48,()=>both(0,0,false,.26));
frame(8,i=>{
    if(!i){
        pay=loc(prize);
        check('released',!machine.m_ButtonPressed&&!machine.m_ClawSocket.selected&&!selected(lever,1),+machine.m_ButtonPressed);
        check('tray',pay[1]>.64&&pay[1]<.97&&pay[2]<.05,pay);
    }
    pose(2,pay);
});
frame(9,()=>pose(2,pay,true));
frame(26,i=>{
    if(!i)check('retrieve',selected(prize),prize.name);
    pose(2,plus(pay,[.025*(i+1),.03*Math.sin((i+1)*Math.PI/26),0]),true);
});
frame(1,()=>check('outside cabinet',selected(prize)&&loc(prize)[0]>pay[0]+.50,loc(prize)));
