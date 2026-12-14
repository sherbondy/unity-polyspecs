// Run before the Field Notes hand trace. Inspect both cameras while the
// C# component from the guide drives the material shared by their passes.
const handTrace=polyExtension.beforeTick;
polyExtension.beforeTick=(function(){
    let count=0,low=1,high=0;
    return function(s,send){
        if(++count>3&&count<=63){
            const panel=s.map[s.doc.camera];
            const monitor=s.find('Viewfinder');
            const a=s.features.output(panel,panel.projection).grade;
            const b=s.features.output(monitor,monitor.projection).grade;
            const fade=s.find('Harbor fade').scripts[0];
            const strength=s.call('Material','GetFloat',fade.grade,['_Strength']);
            if(!a||!b||Math.abs(a[0]-(1-strength))>1e-4||Math.abs(a[1]-.81*strength)>1e-4||
                a.some((value,i)=>Math.abs(value-b[i])>1e-5))
                throw Error('Harbor Grade camera transform at frame '+count);
            low=Math.min(low,strength);high=Math.max(high,strength);
            if(count===63){
                if(high-low<.02)throw Error('Harbor Grade did not animate');
                print('[PolySpecs] Harbor Grade | 60 frames on the viewfinder and game screen PASS');
            }
        }
        handTrace(s,send);
    };
})();
