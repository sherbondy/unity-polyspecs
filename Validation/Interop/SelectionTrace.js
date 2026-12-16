function polyExtension(){}
polyExtension.beforeTick=(function(){
    let frame=0;
    return function(s){
        if(++frame!==5)return;
        const x=s.nodes.flatMap(n=>n.scripts).find(p=>p.$type.endsWith('SelectionProbe'));
        const flags=['focused','clear','first','unchanged','automatic','explicitLink','wrap','restored','filtered'];
        for(const name of flags)if(!x[name])throw Error('Selection failed '+name);
        const selected=s.call('EventSystems.EventSystem','get_currentSelectedGameObject',x.system,[]);
        if(selected||x.entered!==1||x.exited!==1||x.changed!==1||x.entry.m_Text!=='Ready')
            throw Error('Selection events or silent text update');
        reportEntries('TMP_InputField.set_text','TMP_InputField.SetTextWithoutNotify','TMP_InputField.get_text');
        print('[PolySpecs] Navigation, selection events and silent field updates PASS');
    };
})();
