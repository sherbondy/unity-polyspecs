function control(name,values,expected){
    const n=find(name),x=n.target;
    const lever=name==='Lever',button=name==='PushButton';
    const move=(t,held=true)=>pose(2,pt(n,0,lever?.107:button?t:.012,button?0:t),held&&!button);
    frame(5,()=>move(values[0],false));
    frame(6,()=>move(values[0]));
    for(let index=1;index<3;index++){
        frame(12,(i,count)=>{
            if(!i&&index===1)
                check(name+' input',button?x.hovers.length>0&&!selected(n):selected(n),x.hovers.length);
            move(values[index-1]+(i+1)*(values[index]-values[index-1])/count);
        });
        frame(4,()=>move(values[index]));
        frame(1,()=>{
            const value=+x.m_Value;
            check(name+' value '+index,Math.abs(value-expected[index-1])<.01,value);
            move(values[index]);
        });
    }
    frame(4,()=>move(values[2],false));
    frame(1,()=>check(name+' release',!selected(n)&&(!button||!x.m_Toggled),+!!x.m_Toggled));
}
control('Lever',[.12,-.14,.14],[0,1]);
control('Slider',[-.003,.046,-.046],[1,0]);
control('PushButton',[.11,-.036,.15],[1,0]);
