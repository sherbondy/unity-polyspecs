function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return (s,submit)=>{
        if(++frame>25)return;
        if(frame>=4&&frame<=14)submit({slot:2,x:.5,y:.5,ray:[0,0,-2,0,0,1],held:frame===5||frame===6||frame===11});
        if(frame===25){
            const x=s.find("Keyboard").scripts.find(p=>p.$type.endsWith("KeyProbe"));
            if(x.received!==2||x.key.pressed!==2||x.priorClicks!==2||!x.changed||!x.colors||
                x.created!==1||x.recycled!==2||!x.icon||x.eye||x.field.m_Text!=="U!!X"||x.time>=1)
                throw Error("FAIL keycap "+[x.received,x.key.pressed,x.priorClicks,x.changed,x.colors,x.created,x.recycled,x.icon,x.eye,x.field.m_Text,x.time]);
            reportEntries('TMP_InputField.set_text','TMP_InputField.get_stringPosition','TMP_InputField.set_stringPosition');
            print("[PolySpecs] Derived buttons, text selection, icon and pooled events PASS");
        }
    };
})();
