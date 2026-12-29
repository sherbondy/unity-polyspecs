function control(name,values,expected){
    const n=find(name),x=n.target;
    const lever=name==='Lever',button=name==='PushButton';
    const move=(t,held=true)=>pose(2,pt(n,0,lever?.107:button?t:.012,button?0:t),held&&!button);
    frame(5,()=>move(values[0],false));
    const hands=items=>items.map(p=>p.config.source);
    let approach;
    frame(6,i=>{
        if(!i)approach=[hands(x.hovers),hands(x.selectors)];
        move(values[0]);
    });
    for(let index=1;index<3;index++){
        frame(12,(i,count)=>{
            if(!i&&index===1){
                // NearFarInteractor stops near casts while selecting. Sample
                // acquisition and sustained ownership at different frames.
                const active=[hands(x.hovers),hands(x.selectors)];
                check(name+' input',approach[0].includes(2)&&!approach[1].length&&
                    (button?active[0].includes(2)&&!active[1].length:selected(n)),[...approach,...active]);
            }
            if(!button&&!selected(n))throw Error(name+' lost its selector during motion');
            move(values[index-1]+(i+1)*(values[index]-values[index-1])/count);
        });
        frame(4,()=>{
            if(!button&&!selected(n))throw Error(name+' lost its selector while held');
            move(values[index]);
        });
        frame(1,()=>{
            const value=+x.m_Value;
            check(name+' value '+index,Math.abs(value-expected[index-1])<.01,value);
            move(values[index]);
        });
    }
    frame(4,()=>move(values[2],false));
    frame(1,()=>check(name+' release',!x.selectors.length&&(!button||!x.m_Toggled),
        [hands(x.hovers),hands(x.selectors),+!!x.m_Toggled]));
}
control('Lever',[.12,-.14,.14],[0,1]);
control('Slider',[-.003,.046,-.046],[1,0]);
control('PushButton',[.11,-.036,.15],[1,0]);
