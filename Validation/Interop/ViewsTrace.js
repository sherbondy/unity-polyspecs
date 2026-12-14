// Read the generated widgets after the preceding UI tick. Expected values
// come from an independent panel built by the same C# in the Unity Editor.
function polyExtension(){}
polyExtension.beforeTick=(function(){
    let cursor=0;
    return function(s){
        if(cursor>=viewsReference.length)return;
        const d=s.find('Panel').scripts[0];
        if(!d.phase)return;
        const ref=viewsReference[cursor++];
        const state={phase:d.phase,path:d.path,successful:d.successful,changes:d.changes,dial:d.dial.value,
            first:d.model.channels[0].level,last:d.model.channels[1].level,
            armed:!!d.model.armed,arm:!!d.arm.value,meter:d.meter.text,title:d.title.text,once:d.once.text,
            manual:d.manual.text,always:d.always.text,bound:!!d.dial.bindings?.has('value')};
        for(const k of Object.keys(ref)){
            if(state[k]!==ref[k])throw Error('Bindings frame '+cursor+' '+k+' got '+state[k]+' expected '+ref[k]);
        }
        if(cursor===viewsReference.length)
            print('[PolySpecs] UI Toolkit | '+cursor+' updates, '+(cursor*Object.keys(ref).length)+' binding comparisons PASS');
    };
})();
